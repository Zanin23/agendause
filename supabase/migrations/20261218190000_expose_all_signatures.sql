-- ============================================================================
-- Expõe TODAS as assinaturas do cronograma no get_schedule_by_token
-- ----------------------------------------------------------------------------
-- Além de 'receipt_signatures', o relatório público precisa do histórico
-- completo (receipt, item, module, cancellation) com o rótulo resolvido do
-- item/módulo referenciado, para uma aba de validação e impressão de todas
-- as assinaturas feitas dentro do cronograma.
-- ============================================================================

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

-- Atualiza o cache do PostgREST
SELECT pg_notify('pgrst', 'reload schema');
