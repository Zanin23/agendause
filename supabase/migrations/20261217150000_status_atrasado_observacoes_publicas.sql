-- ============================================================================
-- Status "Atrasado", motivo obrigatório e observação geral para o cliente.
-- A observação do cliente tem coluna própria porque `observations` já guarda
-- notas internas copiadas de templates e não pode ser exposta no link público.
-- ============================================================================

ALTER TYPE public.schedule_item_status ADD VALUE IF NOT EXISTS 'overdue';

ALTER TABLE public.schedule_items
  ADD COLUMN IF NOT EXISTS delay_reason text;

ALTER TABLE public.implementation_schedules
  ADD COLUMN IF NOT EXISTS client_observation text;

COMMENT ON COLUMN public.schedule_items.delay_reason IS
  'Motivo específico da tarefa atrasada; obrigatório quando o status é overdue.';

COMMENT ON COLUMN public.implementation_schedules.client_observation IS
  'Observação geral da implantação, escrita pela equipe e exibida ao cliente.';

-- A regra é garantida também no banco para impedir gravação por qualquer tela/API
-- sem um motivo legível quando a etapa estiver marcada como atrasada.
CREATE OR REPLACE FUNCTION public.schedule_items_require_overdue_reason()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.status::text = 'overdue'
     AND NULLIF(btrim(COALESCE(NEW.delay_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o motivo do atraso antes de marcar a tarefa como atrasada.'
      USING ERRCODE = '23514', CONSTRAINT = 'schedule_items_overdue_requires_delay_reason';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schedule_items_require_overdue_note ON public.schedule_items;
DROP TRIGGER IF EXISTS schedule_items_require_overdue_reason ON public.schedule_items;
CREATE TRIGGER schedule_items_require_overdue_reason
  BEFORE INSERT OR UPDATE ON public.schedule_items
  FOR EACH ROW EXECUTE FUNCTION public.schedule_items_require_overdue_reason();

-- A RPC do link público continua expondo somente dados de acompanhamento.
-- Motivos de tarefas só são entregues enquanto a tarefa permanece atrasada;
-- ao concluir a tarefa, o motivo deixa automaticamente de aparecer ao cliente.
CREATE OR REPLACE FUNCTION public.get_schedule_by_token(_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'schedule', jsonb_build_object(
      'client_name', s.client_name,
      'client_observation', s.client_observation,
      'kind', s.kind,
      'title', s.title,
      'subject', s.subject,
      'status', s.status,
      'start_date', s.start_date
    ),
    'last_updated', GREATEST(
      s.updated_at,
      COALESCE((
        SELECT max(m.updated_at)
        FROM public.schedule_modules m
        WHERE m.schedule_id = s.id
      ), s.updated_at),
      COALESCE((
        SELECT max(p.updated_at)
        FROM public.schedule_phases p
        WHERE p.schedule_id = s.id
      ), s.updated_at),
      COALESCE((
        SELECT max(i.updated_at)
        FROM public.schedule_items i
        JOIN public.schedule_phases p ON p.id = i.phase_id
        WHERE p.schedule_id = s.id
      ), s.updated_at)
    ),
    'phases', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'position', p.position,
          'title', p.title,
          'items', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', i.id,
                'position', i.position,
                'title', i.title,
                'planned_date', i.planned_date,
                'done_date', i.done_date,
                'status', i.status::text,
                'delay_reason', CASE WHEN i.status::text = 'overdue' THEN i.delay_reason ELSE NULL END
              ) ORDER BY i.position, i.id
            )
            FROM public.schedule_items i
            WHERE i.phase_id = p.id
              AND i.status <> 'not_applicable'
          ), '[]'::jsonb)
        ) ORDER BY p.position, p.id
      )
      FROM public.schedule_phases p
      WHERE p.schedule_id = s.id
    ), '[]'::jsonb),
    'modules', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'position', m.position,
          'title', m.title,
          'planned_start_date', m.planned_start_date,
          'planned_end_date', m.planned_end_date,
          'actual_end_date', m.actual_end_date,
          'phase_ids', COALESCE((
            SELECT jsonb_agg(mp.phase_id ORDER BY mp.position, p.position, p.id)
            FROM public.schedule_module_phases mp
            JOIN public.schedule_phases p ON p.id = mp.phase_id
            WHERE mp.module_id = m.id
              AND p.schedule_id = s.id
          ), '[]'::jsonb)
        ) ORDER BY m.position, m.id
      )
      FROM public.schedule_modules m
      WHERE m.schedule_id = s.id
    ), '[]'::jsonb)
  )
  INTO result
  FROM public.implementation_schedules s
  WHERE s.public_token = _token;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_schedule_by_token(text) TO anon, authenticated;
