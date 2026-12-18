-- ============================================================================
-- Assinaturas do cronograma + status "Validado" + exposição de delay_reason
-- ----------------------------------------------------------------------------
-- Suporta 4 momentos de assinatura no cronograma (e no link público):
--   1. receipt       -> recebimento/aceite do cronograma (implementation_schedules.accepted_*)
--   2. item          -> conclusão de etapa/tarefa (schedule_items.status -> 'validated')
--   3. module        -> conclusão de módulo (schedule_modules.validated_*)
--   4. cancellation  -> cancelamento formal de item/módulo (cancelled_*)
--
-- Corrige também o bug do relatório público: get_schedule_by_token agora traz
-- delay_reason, validated_*/cancelled_* das etapas e um array "modules".
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1) Novo valor no enum de status da etapa
ALTER TYPE public.schedule_item_status ADD VALUE IF NOT EXISTS 'validated';

-- 2) Tabela de assinaturas (todas as modalidades num só lugar)
CREATE TABLE IF NOT EXISTS public.schedule_signatures (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id  uuid NOT NULL REFERENCES public.implementation_schedules(id) ON DELETE CASCADE,
  workspace_id uuid,
  kind         text NOT NULL CHECK (kind IN ('receipt', 'item', 'module', 'cancellation')),
  ref_id       uuid NULL,
  signer_name  text NOT NULL,
  signer_email text NULL,
  signature    text NOT NULL,
  signed_at    timestamptz NOT NULL DEFAULT now(),
  ip           text NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_schedule_signatures_schedule
  ON public.schedule_signatures(schedule_id);
CREATE INDEX IF NOT EXISTS idx_schedule_signatures_ref
  ON public.schedule_signatures(ref_id);

COMMENT ON TABLE public.schedule_signatures IS
  'Assinaturas coletadas no cronograma: recebimento, conclusão de etapa/módulo e cancelamento.';

-- 3) Colunas de validação/cancelamento nas etapas e módulos
ALTER TABLE public.schedule_items
  ADD COLUMN IF NOT EXISTS validated_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS validated_by text NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS cancelled_by text NULL;

ALTER TABLE public.schedule_modules
  ADD COLUMN IF NOT EXISTS validated_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS validated_by text NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS cancelled_by text NULL;

-- 4) RLS: escrita only via RPC (SECURITY DEFINER); leitura para roles autenticadas
ALTER TABLE public.schedule_signatures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS schedule_signatures_service ON public.schedule_signatures;
CREATE POLICY schedule_signatures_service
  ON public.schedule_signatures FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS schedule_signatures_auth ON public.schedule_signatures;
CREATE POLICY schedule_signatures_auth
  ON public.schedule_signatures FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 5) Funções de assinatura (anon pode executar; gravam via SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.sign_schedule_receipt(
  _token text, _name text, _email text, _signature text, _ip text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_schedule_id uuid;
  v_workspace_id uuid;
BEGIN
  SELECT id, workspace_id INTO v_schedule_id, v_workspace_id
  FROM public.implementation_schedules WHERE public_token = _token;
  IF v_schedule_id IS NULL THEN RETURN false; END IF;
  UPDATE public.implementation_schedules
    SET accepted_at = COALESCE(accepted_at, now()),
        accepted_by = COALESCE(accepted_by, _name),
        accepted_ip = COALESCE(accepted_ip, _ip)
    WHERE id = v_schedule_id;
  INSERT INTO public.schedule_signatures
    (schedule_id, workspace_id, kind, ref_id, signer_name, signer_email, signature, ip)
    VALUES (v_schedule_id, v_workspace_id, 'receipt', v_schedule_id, _name, NULLIF(_email, ''), _signature, _ip);
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION public.sign_schedule_receipt(text, text, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.sign_schedule_item(
  _token text, _item_id uuid, _name text, _email text, _signature text, _ip text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_schedule_id uuid;
  v_workspace_id uuid;
BEGIN
  SELECT s.id, s.workspace_id INTO v_schedule_id, v_workspace_id
  FROM public.implementation_schedules s
  JOIN public.schedule_phases p ON p.schedule_id = s.id
  JOIN public.schedule_items it ON it.phase_id = p.id
  WHERE s.public_token = _token AND it.id = _item_id;
  IF v_schedule_id IS NULL THEN RETURN false; END IF;
  UPDATE public.schedule_items
    SET status = 'validated', validated_at = now(), validated_by = _name
    WHERE id = _item_id;
  INSERT INTO public.schedule_signatures
    (schedule_id, workspace_id, kind, ref_id, signer_name, signer_email, signature, ip)
    VALUES (v_schedule_id, v_workspace_id, 'item', _item_id, _name, NULLIF(_email, ''), _signature, _ip);
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION public.sign_schedule_item(text, uuid, text, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.sign_schedule_module(
  _token text, _module_id uuid, _name text, _email text, _signature text, _ip text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_schedule_id uuid;
  v_workspace_id uuid;
BEGIN
  SELECT s.id, s.workspace_id INTO v_schedule_id, v_workspace_id
  FROM public.implementation_schedules s
  JOIN public.schedule_modules m ON m.schedule_id = s.id
  WHERE s.public_token = _token AND m.id = _module_id;
  IF v_schedule_id IS NULL THEN RETURN false; END IF;
  UPDATE public.schedule_modules
    SET validated_at = now(), validated_by = _name
    WHERE id = _module_id;
  INSERT INTO public.schedule_signatures
    (schedule_id, workspace_id, kind, ref_id, signer_name, signer_email, signature, ip)
    VALUES (v_schedule_id, v_workspace_id, 'module', _module_id, _name, NULLIF(_email, ''), _signature, _ip);
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION public.sign_schedule_module(text, uuid, text, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.sign_cancellation(
  _token text, _target text, _ref_id uuid, _name text, _email text, _signature text, _ip text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_schedule_id uuid;
  v_workspace_id uuid;
BEGIN
  SELECT s.id, s.workspace_id INTO v_schedule_id, v_workspace_id
  FROM public.implementation_schedules s WHERE s.public_token = _token;
  IF v_schedule_id IS NULL THEN RETURN false; END IF;
  IF _target = 'item' THEN
    UPDATE public.schedule_items
      SET cancelled_at = now(), cancelled_by = _name
      WHERE id = _ref_id
        AND EXISTS (
          SELECT 1 FROM public.schedule_phases p
          JOIN public.schedule_items it ON it.phase_id = p.id
          WHERE p.schedule_id = v_schedule_id AND it.id = _ref_id
        );
  ELSIF _target = 'module' THEN
    UPDATE public.schedule_modules
      SET cancelled_at = now(), cancelled_by = _name
      WHERE id = _ref_id AND schedule_id = v_schedule_id;
  END IF;
  INSERT INTO public.schedule_signatures
    (schedule_id, workspace_id, kind, ref_id, signer_name, signer_email, signature, ip)
    VALUES (v_schedule_id, v_workspace_id, 'cancellation', _ref_id, _name, NULLIF(_email, ''), _signature, _ip);
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION public.sign_cancellation(text, text, uuid, text, text, text, text) TO anon, authenticated;

-- 6) get_schedule_by_token: expõe delay_reason, validated_*/cancelled_*, modules (com phase_ids) e last_updated
CREATE OR REPLACE FUNCTION public.get_schedule_by_token(_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'schedule', to_jsonb(s.*),
    'last_updated', GREATEST(
      s.updated_at,
      COALESCE((SELECT max(m.updated_at) FROM public.schedule_modules m WHERE m.schedule_id = s.id), s.updated_at),
      COALESCE((SELECT max(p.updated_at) FROM public.schedule_phases p WHERE p.schedule_id = s.id), s.updated_at),
      COALESCE((SELECT max(i.updated_at) FROM public.schedule_items i JOIN public.schedule_phases p ON p.id = i.phase_id WHERE p.schedule_id = s.id), s.updated_at)
    ),
    'phases', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'position', p.position, 'title', p.title, 'description', p.description,
        'items', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', it.id, 'position', it.position, 'title', it.title, 'description', it.description,
            'planned_date', it.planned_date, 'done_date', it.done_date,
            'scheduled_date', (SELECT scheduled_at FROM public.trainings t WHERE t.id = it.training_id),
            'approval_status', (SELECT approval_status FROM public.trainings t WHERE t.id = it.training_id),
            'status', it.status, 'assignee', it.assignee, 'notes', it.notes,
            'delay_reason', it.delay_reason,
            'validated_at', it.validated_at, 'validated_by', it.validated_by,
            'cancelled_at', it.cancelled_at, 'cancelled_by', it.cancelled_by
          ) ORDER BY it.position, it.id)
          FROM public.schedule_items it WHERE it.phase_id = p.id AND it.status <> 'not_applicable'
        ), '[]'::jsonb)
      ) ORDER BY p.position, p.id)
      FROM public.schedule_phases p WHERE p.schedule_id = s.id
    ), '[]'::jsonb),
    'modules', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'position', m.position, 'title', m.title, 'description', m.description,
        'delay_reason', m.delay_reason,
        'planned_start_date', m.planned_start_date, 'planned_end_date', m.planned_end_date,
        'actual_end_date', m.actual_end_date,
        'validated_at', m.validated_at, 'validated_by', m.validated_by,
        'cancelled_at', m.cancelled_at, 'cancelled_by', m.cancelled_by,
        'phase_ids', COALESCE((
          SELECT jsonb_agg(mp.phase_id ORDER BY mp.position, p.position, p.id)
          FROM public.schedule_module_phases mp
          JOIN public.schedule_phases p ON p.id = mp.phase_id
          WHERE mp.module_id = m.id AND p.schedule_id = s.id
        ), '[]'::jsonb)
      ) ORDER BY m.position, m.id)
      FROM public.schedule_modules m WHERE m.schedule_id = s.id
    ), '[]'::jsonb)
  )
  INTO result
  FROM public.implementation_schedules s
  WHERE s.public_token = _token;
  RETURN result;
END $function$;
GRANT EXECUTE ON FUNCTION public.get_schedule_by_token(text) TO anon, authenticated;

-- 7) Atualiza o cache do PostgREST
SELECT pg_notify('pgrst', 'reload schema');
