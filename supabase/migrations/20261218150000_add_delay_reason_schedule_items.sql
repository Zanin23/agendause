-- ============================================================================
-- Adição da coluna delay_reason em schedule_items
-- ----------------------------------------------------------------------------
-- O relatório de implantações já registra o motivo de atraso no nível do
-- cronograma (implementation_schedules.delay_reason) e no nível do módulo
-- (schedule_modules.delay_reason). Esta migration estende o rastreio para o
-- nível da etapa (schedule_items), permitindo explicar o atraso de uma etapa
-- específica diretamente no relatório.
--
-- Sem esta coluna, qualquer gravação/leitura de delay_reason em schedule_items
-- falha com:
--   "Could not find the 'delay_reason' column of 'schedule_items' in the schema cache"
-- ============================================================================

ALTER TABLE public.schedule_items
  ADD COLUMN IF NOT EXISTS delay_reason text;

COMMENT ON COLUMN public.schedule_items.delay_reason IS
  'Motivo de atraso da etapa (schedule_item), exibido no relatório de implantações.';

-- Expõe a nova coluna para os papéis usados pela API (PostgREST / schema cache),
-- no mesmo padrão das demais colunas delay_reason do projeto.
GRANT SELECT (delay_reason), INSERT (delay_reason), UPDATE (delay_reason)
  ON TABLE public.schedule_items TO anon, authenticated, service_role;

-- Atualiza o schema cache do PostgREST para que a coluna passe a ser reconhecida
-- imediatamente (evita o erro PGRST204 de coluna ausente no cache).
SELECT pg_notify('pgrst', 'reload schema');
