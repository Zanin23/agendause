-- ============================================================================
-- Dispensa de pendências antigas de assinatura
-- ----------------------------------------------------------------------------
-- "Dispensar pendências anteriores" (tela de gestão do cronograma):
--   · marca como dispensada (signature_dismissed_at) a pendência de assinatura
--     que JÁ EXISTE no momento do clique — etapas concluídas aguardando
--     assinatura e módulos finalizados aguardando assinatura;
--   · não exige/inventa assinatura do cliente: apenas deixa de contar como
--     pendência no relatório público (o alerta impeditivo do overview some);
--   · NÃO desliga o fluxo de assinatura: etapas concluídas ou módulos
--     finalizados DEPOIS da dispensa voltam a gerar pendência normalmente.
--   · um trigger limpa a dispensa quando a etapa reabre ou volta a ser
--     concluída (o ciclo novo volta a exigir assinatura).
--
-- Também atualiza get_schedule_by_token para expor 'signature_dismissed_at'
-- de etapas e módulos. O campo 'notes' (observação da tarefa) já era exposto
-- aqui e passa a ser exibido no relatório público.
-- ============================================================================

ALTER TABLE public.schedule_items
  ADD COLUMN IF NOT EXISTS signature_dismissed_at timestamptz NULL;

ALTER TABLE public.schedule_modules
  ADD COLUMN IF NOT EXISTS signature_dismissed_at timestamptz NULL;

COMMENT ON COLUMN public.schedule_items.signature_dismissed_at IS
  'Quando preenchido, a pendência de assinatura existente até esse momento foi dispensada pela equipe (não exige assinatura do cliente).';
COMMENT ON COLUMN public.schedule_modules.signature_dismissed_at IS
  'Quando preenchido, a pendência de assinatura do módulo existente até esse momento foi dispensada pela equipe.';

-- ----------------------------------------------------------------------------
-- 1) Trigger: dispensa anterior deixa de valer quando a etapa muda de
--    "concluída" para "não concluída" (reaberta) ou vice-versa (nova conclusão)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.schedule_items_clear_signature_dismissal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_era_concluida   boolean;
  v_ficou_concluida boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_era_concluida := OLD.status IN ('done', 'validated');
    v_ficou_concluida := NEW.status IN ('done', 'validated');
    -- concluída -> validada (assinatura) ou qualquer edição sem mudar a
    -- conclusão não reabre pendência
    IF v_era_concluida = v_ficou_concluida THEN
      RETURN NEW;
    END IF;
  ELSE
    -- INSERT: só interessa a etapa que já nasce concluída
    IF NEW.status NOT IN ('done', 'validated') THEN
      RETURN NEW;
    END IF;
  END IF;

  UPDATE public.schedule_items
     SET signature_dismissed_at = NULL
   WHERE id = NEW.id
     AND signature_dismissed_at IS NOT NULL;

  UPDATE public.schedule_modules m
     SET signature_dismissed_at = NULL
    FROM public.schedule_module_phases mp
   WHERE mp.module_id = m.id
     AND mp.phase_id = NEW.phase_id
     AND m.signature_dismissed_at IS NOT NULL;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_schedule_items_clear_signature_dismissal ON public.schedule_items;
CREATE TRIGGER trg_schedule_items_clear_signature_dismissal
AFTER INSERT OR UPDATE OF status ON public.schedule_items
FOR EACH ROW
EXECUTE FUNCTION public.schedule_items_clear_signature_dismissal();

-- ----------------------------------------------------------------------------
-- 2) RPC: dispensar as pendências de assinatura que existem agora
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dismiss_schedule_signature_pending(_schedule_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_now     timestamptz := now();
  v_items   int := 0;
  v_modules int := 0;
  v_nome    text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_schedule_permission(v_uid, _schedule_id, 'write') THEN
    RAISE EXCEPTION 'Sem permissão para dispensar pendências de assinatura neste cronograma';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.implementation_schedules WHERE id = _schedule_id) THEN
    RAISE EXCEPTION 'Cronograma não encontrado';
  END IF;

  -- 1) Etapas concluídas aguardando assinatura ('done' sem validação/cancelamento)
  UPDATE public.schedule_items it
     SET signature_dismissed_at = v_now
    FROM public.schedule_phases p
   WHERE p.id = it.phase_id
     AND p.schedule_id = _schedule_id
     AND it.status = 'done'
     AND it.validated_at IS NULL
     AND it.cancelled_at IS NULL
     AND it.signature_dismissed_at IS NULL;
  GET DIAGNOSTICS v_items = ROW_COUNT;

  -- 2) Módulos finalizados aguardando assinatura (todas as etapas concluídas)
  UPDATE public.schedule_modules m
     SET signature_dismissed_at = v_now
   WHERE m.schedule_id = _schedule_id
     AND m.validated_at IS NULL
     AND m.cancelled_at IS NULL
     AND m.signature_dismissed_at IS NULL
     AND (
       SELECT CASE
         WHEN count(it.id) = 0 THEN m.actual_end_date IS NOT NULL
         ELSE count(it.id) FILTER (WHERE it.status IN ('done', 'validated')) = count(it.id)
       END
       FROM public.schedule_module_phases mp
       JOIN public.schedule_phases p ON p.id = mp.phase_id AND p.schedule_id = _schedule_id
       LEFT JOIN public.schedule_items it ON it.phase_id = p.id AND it.status <> 'not_applicable'
       WHERE mp.module_id = m.id
     );
  GET DIAGNOSTICS v_modules = ROW_COUNT;

  SELECT full_name INTO v_nome FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'items', v_items,
    'modules', v_modules,
    'total', v_items + v_modules,
    'dismissed_at', v_now,
    'dismissed_by', v_nome
  );
END $$;

REVOKE ALL ON FUNCTION public.dismiss_schedule_signature_pending(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dismiss_schedule_signature_pending(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3) get_schedule_by_token: expõe signature_dismissed_at de etapas e módulos
-- ----------------------------------------------------------------------------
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
    'receipt_signatures', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rs.id,
        'signer_name', rs.signer_name,
        'signer_email', rs.signer_email,
        'signed_at', rs.signed_at,
        'signature', rs.signature
      ) ORDER BY rs.signed_at DESC, rs.created_at DESC)
      FROM public.schedule_signatures rs
      WHERE rs.schedule_id = s.id AND rs.kind = 'receipt'
    ), '[]'::jsonb),
    'signatures', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', sg.id,
        'kind', sg.kind,
        'ref_id', sg.ref_id,
        'ref_label', CASE sg.kind
          WHEN 'receipt' THEN 'Recebimento do cronograma'
          WHEN 'item' THEN (SELECT it.title FROM public.schedule_items it WHERE it.id = sg.ref_id LIMIT 1)
          WHEN 'module' THEN (SELECT m.title FROM public.schedule_modules m WHERE m.id = sg.ref_id LIMIT 1)
          WHEN 'cancellation' THEN COALESCE(
            (SELECT it.title FROM public.schedule_items it WHERE it.id = sg.ref_id LIMIT 1),
            (SELECT m.title FROM public.schedule_modules m WHERE m.id = sg.ref_id LIMIT 1)
          )
          ELSE NULL
        END,
        'signer_name', sg.signer_name,
        'signer_email', sg.signer_email,
        'signed_at', sg.signed_at,
        'signature', sg.signature
      ) ORDER BY sg.signed_at DESC, sg.created_at DESC)
      FROM public.schedule_signatures sg
      WHERE sg.schedule_id = s.id
    ), '[]'::jsonb),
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
            'cancelled_at', it.cancelled_at, 'cancelled_by', it.cancelled_by,
            'signature_dismissed_at', it.signature_dismissed_at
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
        'signature_dismissed_at', m.signature_dismissed_at,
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

-- ----------------------------------------------------------------------------
-- 4) Cache do PostgREST
-- ----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
