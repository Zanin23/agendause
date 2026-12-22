-- ============================================================================
-- Corrige o estrago de 2026-12-22 no cronograma "Moderat"
-- (8dc431a5-e5ec-4f95-b91c-79f1539b51d7).
--
-- O que aconteceu: ao lançar uma data prevista errada na etapa
-- "Cadastro das receitas" (fase Produção), a cascata de reprogramação
-- (remapearDatasPosteriores) calculou um delta de 666.568 dias e empurrou as
-- 13 etapas seguintes para os anos 3851/3852 (ex.: 3851-11-27, 3852-01-19).
-- O relatório de implantações (documentos.dados->'cronograma') guardava o
-- retrato ANTERIOR ao erro, com as datas corretas.
--
-- Esta migration:
--   1) devolve as 13 etapas para as datas do retrato do relatório;
--   2) limpa a data errada da etapa "Cadastro das receitas" (volta sem data,
--      como estava antes — a etapa segue em andamento);
--   3) re-sincroniza o cronograma no relatório.
--
-- Idempotente: só mexe em datas fora da faixa válida (ano >= 2100) ou na
-- etapa que recebeu a data errada.
--
-- Obs.: a trava definitiva fica no front (src/lib/schedule.ts):
-- `remapearDatasPosteriores` não cascateia com delta > 730 dias nem com ano
-- fora de 1900–2200, e a tela agora pergunta (desmarcado) se as etapas
-- seguintes devem ser reprogramadas.
-- ============================================================================

BEGIN;

-- 1) Volta as etapas corrompidas (ano 3851/3852) para as datas do retrato.
UPDATE public.schedule_items i
SET planned_date = (snap.item->>'data')::date
FROM public.schedule_phases p,
     public.documentos d,
     jsonb_array_elements(d.dados->'cronograma') AS snap(item)
WHERE p.id = i.phase_id
  AND p.schedule_id = '8dc431a5-e5ec-4f95-b91c-79f1539b51d7'
  AND d.id = 'nmoderat-1mypxip'
  AND snap.item->>'categoria' = 'etapa'
  AND snap.item->>'id' = 'tc-' || replace(i.id::text, '-', '')
  AND i.planned_date IS NOT NULL
  AND extract(year FROM i.planned_date) >= 3000
  AND nullif(snap.item->>'data', '') IS NOT NULL;

-- 2) Limpa a data errada que originou tudo (etapa segue em andamento, sem data).
UPDATE public.schedule_items i
SET planned_date = NULL
FROM public.schedule_phases p
WHERE p.id = i.phase_id
  AND p.schedule_id = '8dc431a5-e5ec-4f95-b91c-79f1539b51d7'
  AND btrim(i.title) = 'Cadastro das receitas'
  AND i.status = 'in_progress'
  AND i.planned_date IS NOT NULL;

-- 3) Re-sincroniza o cronograma no relatório de implantações.
UPDATE public.documentos
SET dados = jsonb_set(dados, '{cronograma}', public.rel_cronograma_agenda('8dc431a5-e5ec-4f95-b91c-79f1539b51d7'::uuid))
WHERE id = 'nmoderat-1mypxip';

COMMIT;

NOTIFY pgrst, 'reload schema';
