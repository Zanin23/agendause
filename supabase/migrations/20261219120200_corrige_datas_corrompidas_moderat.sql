-- ============================================================================
-- Corrige as 27 datas previstas corrompidas do cronograma "Moderat"
-- (8dc431a5-e5ec-4f95-b91c-79f1539b51d7).
--
-- Sintoma: ao abrir a fase "Treinamento Final " o sistema travava. O item
-- "Acompanhamento " tem `planned_date = '20262-01-16'` (ano digitado errado).
-- O editor monta `new Date(planned_date + "T00:00")` → Invalid Date → o
-- `format()` do date-fns lança RangeError e derruba a página inteira.
--
-- O mesmo erro de digitação gerou as demais datas fora da realidade no
-- cronograma (anos 3850, 3851 e 20262):
--   • 3850-*        → 2026-*   (ano real da implantação)
--   • 3851-*        → 2027-*   (ex.: 16/01/2027)
--   • 20262-01-16   → 2027-01-16
--   • "Finalização" em 2026-01-16 → 2027-01-16 (já havia passado)
--
-- Nenhuma data de conclusão (`done_date`) está corrompida. A cópia
-- "Moderat (cópia)" já nasceu com essas datas certas.
--
-- Idempotente: só toca linhas que ainda estão fora da faixa válida.
-- ============================================================================

UPDATE public.schedule_items i
SET planned_date = CASE
      WHEN extract(year FROM i.planned_date) = 3850
        THEN make_date(2026, extract(month FROM i.planned_date)::int, extract(day FROM i.planned_date)::int)
      WHEN extract(year FROM i.planned_date) = 3851
        THEN make_date(2027, extract(month FROM i.planned_date)::int, extract(day FROM i.planned_date)::int)
      WHEN extract(year FROM i.planned_date) = 20262
        THEN DATE '2027-01-16'
      WHEN btrim(i.title) = 'Finalização' AND i.planned_date = DATE '2026-01-16'
        THEN DATE '2027-01-16'
      ELSE i.planned_date
    END
FROM public.schedule_phases p
WHERE p.id = i.phase_id
  AND p.schedule_id = '8dc431a5-e5ec-4f95-b91c-79f1539b51d7'
  AND (
    extract(year FROM i.planned_date) >= 3850
    OR (btrim(i.title) = 'Finalização' AND i.planned_date = DATE '2026-01-16')
  );
