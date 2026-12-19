-- ============================================================================
-- Duplica o cronograma "Moderat" (id 8dc431a5-e5ec-4f95-b91c-79f1539b51d7)
-- e aplica a estrutura padrão (fases na ordem canônica, itens padrão que
-- faltavam, módulos padrão), preservando todo o andamento e os itens próprios
-- da Moderat.
--
-- Decisões combinadas com o usuário:
--   • Nome: "Moderat (cópia)" — NÃO é o cronograma padrão (is_default = false).
--   • Progresso: copiado como está (status, data de conclusão, notas,
--     treinamentos). Nada é resetado para pendente.
--   • Itens: mantém todos os itens da Moderat (inclusive os exclusivos dela:
--     viradas de faturamento Brasília/Goiânia/Recife, "Novo item", "Emissão de
--     vendas pelo PDV", "Acompanhamento inventário", "Extrato financeiro",
--     "Configurações NFE e NFC-e", "Acompanhamento", "Finalização") e ACRESCENTA
--     os itens padrão que faltavam. Onde a Moderat usa redação antiga
--     ("Vendas por período", item da equipe sem o Claudinei, "Extrato
--     financeiro"), a redação antiga é mantida E a redação padrão entra como
--     item novo (pendente, sem data).
--   • Datas planejadas impossíveis da Moderat são corrigidas só na cópia:
--     3850-* → 2026-*, 3851-* → 2027-*, 20262-01-16 → 2027-01-16 e
--     "Finalização" 2026-01-16 → 2027-01-16. A Moderat original fica intacta.
--   • Dono da cópia: matheuszaogg@gmail.com (205d3f1c-…), já que o dono
--     original (445cc441-…) não existe mais.
--   • Ordem das fases: a ordem canônica do template "Padrão ERP USE"
--     (17 fases); módulos padrão: Estoque e comercial, Faturamento,
--     Financeiro, Produção, Relatórios e finalização.
--
-- Idempotente: se já existir um cronograma "Moderat (cópia)" nesta base,
-- nada é inserido.
-- ============================================================================

DO $$
DECLARE
  _src        uuid := '8dc431a5-e5ec-4f95-b91c-79f1539b51d7';
  _ws         uuid := '5fbd7746-c032-42c0-a582-cadce610a257';
  _owner      uuid := '205d3f1c-04cf-48a3-a0d4-8314ec12eac5';
  _tpl        uuid := 'fe92c139-b008-42fd-8a5a-3f20b20c1ba3';
  _new        uuid;
  _titles     text[];
  _title      text;
  _src_title  text;
  _src_phase  uuid;
  _new_phase  uuid;
  _tpl_items  jsonb;
  _t          text;
  _pos        int;
  _i          int;
  _si         record;
  _mod        record;
  _new_mod    uuid;
  _link       record;
  _new_link_phase uuid;
  _lpos       int;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.implementation_schedules
    WHERE client_name = 'Moderat (cópia)' AND workspace_id = _ws
  ) THEN
    RAISE NOTICE 'Cronograma "Moderat (cópia)" já existe; nada a fazer.';
    RETURN;
  END IF;

  -- 1) Cabeçalho do cronograma -------------------------------------------
  INSERT INTO public.implementation_schedules (
    owner_id, kind, client_name, client_email, start_date, cadence, modality,
    use_team, status, observations, delay_reason, is_default, workspace_id
  )
  SELECT
    _owner, s.kind, 'Moderat (cópia)', s.client_email, s.start_date, s.cadence, s.modality,
    s.use_team, s.status, s.observations, s.delay_reason, false, _ws
  FROM public.implementation_schedules s
  WHERE s.id = _src
  RETURNING id INTO _new;

  -- Títulos das fases na ordem canônica (template "Padrão ERP USE")
  _titles := ARRAY(
    SELECT e->>'title'
    FROM public.implementation_templates t,
         jsonb_array_elements(t.content->'phases') WITH ORDINALITY AS x(e, ord)
    WHERE t.id = _tpl
    ORDER BY x.ord
  );

  -- 2) Fases + itens ------------------------------------------------------
  FOR _i IN 1..array_length(_titles, 1) LOOP
    _title := _titles[_i];
    _src_title := CASE WHEN _title = 'Treinamento Final e Go-Live'
                       THEN 'Treinamento Final' ELSE _title END;

    SELECT id INTO _src_phase
    FROM public.schedule_phases
    WHERE schedule_id = _src AND btrim(title) = btrim(_src_title);

    INSERT INTO public.schedule_phases (schedule_id, position, title, description, workspace_id)
    VALUES (
      _new, _i - 1, _title,
      (SELECT description FROM public.schedule_phases WHERE id = _src_phase),
      _ws
    )
    RETURNING id INTO _new_phase;

    -- Itens do template para esta fase
    SELECT x.e->'items' INTO _tpl_items
    FROM public.implementation_templates t,
         jsonb_array_elements(t.content->'phases') WITH ORDINALITY AS x(e, ord)
    WHERE t.id = _tpl AND x.ord = _i;

    _pos := 0;

    -- 2a) Na ordem padrão: usa a etapa da Moderat quando existe; senão cria
    --     a etapa padrão como pendente, sem data.
    FOR _t IN SELECT jsonb_array_elements_text(_tpl_items) LOOP
      SELECT * INTO _si
      FROM public.schedule_items
      WHERE phase_id = _src_phase AND btrim(title) = btrim(_t)
      ORDER BY position
      LIMIT 1;

      IF FOUND THEN
        INSERT INTO public.schedule_items (
          phase_id, position, title, description, planned_date, done_date, status,
          assignee, notes, training_id, delay_reason,
          validated_at, validated_by, cancelled_at, cancelled_by, workspace_id
        ) VALUES (
          _new_phase, _pos, _si.title, _si.description,
          CASE
            WHEN extract(year FROM _si.planned_date) = 3850
              THEN make_date(2026, extract(month FROM _si.planned_date)::int, extract(day FROM _si.planned_date)::int)
            WHEN extract(year FROM _si.planned_date) = 3851
              THEN make_date(2027, extract(month FROM _si.planned_date)::int, extract(day FROM _si.planned_date)::int)
            WHEN extract(year FROM _si.planned_date) = 20262
              THEN DATE '2027-01-16'
            WHEN btrim(_si.title) = 'Finalização' AND _si.planned_date = DATE '2026-01-16'
              THEN DATE '2027-01-16'
            ELSE _si.planned_date
          END,
          _si.done_date, _si.status, _si.assignee, _si.notes, _si.training_id,
          _si.delay_reason, _si.validated_at, _si.validated_by,
          _si.cancelled_at, _si.cancelled_by, _ws
        );
      ELSE
        INSERT INTO public.schedule_items (phase_id, position, title, status, workspace_id)
        VALUES (_new_phase, _pos, _t, 'pending', _ws);
      END IF;

      _pos := _pos + 1;
    END LOOP;

    -- 2b) Itens exclusivos da Moderat (fora do padrão), preservados no fim da fase
    FOR _si IN
      SELECT *
      FROM public.schedule_items s
      WHERE s.phase_id = _src_phase
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(_tpl_items) tt
          WHERE btrim(tt) = btrim(s.title)
        )
      ORDER BY s.position
    LOOP
      INSERT INTO public.schedule_items (
        phase_id, position, title, description, planned_date, done_date, status,
        assignee, notes, training_id, delay_reason,
        validated_at, validated_by, cancelled_at, cancelled_by, workspace_id
      ) VALUES (
        _new_phase, _pos, _si.title, _si.description,
        CASE
          WHEN extract(year FROM _si.planned_date) = 3850
            THEN make_date(2026, extract(month FROM _si.planned_date)::int, extract(day FROM _si.planned_date)::int)
          WHEN extract(year FROM _si.planned_date) = 3851
            THEN make_date(2027, extract(month FROM _si.planned_date)::int, extract(day FROM _si.planned_date)::int)
          WHEN extract(year FROM _si.planned_date) = 20262
            THEN DATE '2027-01-16'
          WHEN btrim(_si.title) = 'Finalização' AND _si.planned_date = DATE '2026-01-16'
            THEN DATE '2027-01-16'
          ELSE _si.planned_date
        END,
        _si.done_date, _si.status, _si.assignee, _si.notes, _si.training_id,
        _si.delay_reason, _si.validated_at, _si.validated_by,
        _si.cancelled_at, _si.cancelled_by, _ws
      );
      _pos := _pos + 1;
    END LOOP;
  END LOOP;

  -- 3) Módulos padrão e vínculos com as fases ----------------------------
  FOR _mod IN
    SELECT * FROM public.schedule_modules WHERE schedule_id = _src ORDER BY position
  LOOP
    INSERT INTO public.schedule_modules (
      schedule_id, position, title, description,
      planned_start_date, planned_end_date, actual_end_date, delay_reason
    ) VALUES (
      _new, _mod.position, _mod.title, _mod.description,
      _mod.planned_start_date, _mod.planned_end_date, _mod.actual_end_date,
      _mod.delay_reason
    )
    RETURNING id INTO _new_mod;

    _lpos := 1;
    FOR _link IN
      SELECT btrim(sp.title) AS phase_title
      FROM public.schedule_module_phases mp
      JOIN public.schedule_phases sp ON sp.id = mp.phase_id
      WHERE mp.module_id = _mod.id
      ORDER BY sp.position
    LOOP
      SELECT id INTO _new_link_phase
      FROM public.schedule_phases
      WHERE schedule_id = _new
        AND btrim(title) = CASE WHEN _link.phase_title = 'Treinamento Final'
                                THEN 'Treinamento Final e Go-Live' ELSE _link.phase_title END;

      IF _new_link_phase IS NOT NULL THEN
        INSERT INTO public.schedule_module_phases (module_id, phase_id, position)
        VALUES (_new_mod, _new_link_phase, _lpos);
        _lpos := _lpos + 1;
        _new_link_phase := NULL;
      END IF;
    END LOOP;
  END LOOP;
END $$;
