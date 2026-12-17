-- ============================================================================
-- Relatório público da implantação: somente leitura e sem dados internos.
-- O token dá acesso apenas aos campos que o cliente precisa para acompanhar
-- módulos, fases, tarefas, status e datas. Notas, responsáveis, equipe, e-mail,
-- IP de aceite e motivos internos não são entregues pela RPC.
-- ============================================================================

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
                'status', i.status::text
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

-- A página compartilhada deixou de aceitar cronogramas ou solicitar/remarcar
-- visitas. Retiramos essas ações do papel público; usuários autenticados ainda
-- podem usar as funções em fluxos internos que precisem delas.
REVOKE EXECUTE ON FUNCTION public.accept_schedule_by_token(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_schedule_by_token(text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.request_schedule_visit(text, uuid, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_schedule_visit(text, uuid, date, text, text) TO authenticated;
