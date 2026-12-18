-- ============================================================================
-- Adição do valor 'overdue' ao enum schedule_item_status
-- ----------------------------------------------------------------------------
-- O app marca etapas como atrasadas e integrações externas gravam status =
-- 'overdue'. Sem esse valor no enum, o INSERT/UPDATE falha com:
--   invalid input value for enum schedule_item_status: "overdue"
-- ============================================================================

ALTER TYPE public.schedule_item_status ADD VALUE IF NOT EXISTS 'overdue';

-- Atualiza o schema cache do PostgREST para reconhecer o novo valor.
SELECT pg_notify('pgrst', 'reload schema');
