-- ============================================================================
-- Corrige o RLS de `schedule_modules` e `schedule_module_phases`
--
-- Sintoma: "new row violates row-level security policy for table
-- schedule_modules" ao clicar em "Módulo" dentro do cronograma.
--
-- Causa: as tabelas de módulos nasceram só com a política antiga
-- "Owner manages ...", que exige `implementation_schedules.owner_id = auth.uid()`.
-- Os cronogramas mais antigos (ex.: Moderat) têm owner_id de contas que já não
-- existem; mesmo administradores ou quem tem permissão de escrita no cronograma
-- não conseguem inserir/editar/excluir módulos. Fases e etapas já tinham sido
-- migradas para `has_schedule_permission(...)` (migração
-- 20261119120000_acesso_e_exclusao_itens_cronograma.sql); os módulos ficaram
-- para trás.
--
-- Correção: módulos e vínculos módulo↔fase passam a usar a mesma regra do resto
-- do cronograma — administrador, permissão da tela `schedules` (write) ou
-- permissão específica daquele cronograma (`has_schedule_permission`), sempre
-- dentro da base ativa (`current_workspace`). Leitura liberada para quem está
-- autenticado na base ativa, como já acontece com fases e etapas.
--
-- As políticas antigas "Owner manages ..." continuam valendo (OR), então quem
-- já conseguia continua conseguindo. Idempotente: pode ser rodada de novo.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1) Módulos do cronograma
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated read modules" ON public.schedule_modules;
CREATE POLICY "Authenticated read modules" ON public.schedule_modules
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.implementation_schedules s
      WHERE s.id = schedule_modules.schedule_id
        AND s.workspace_id = public.current_workspace()
    )
  );

DROP POLICY IF EXISTS "Authenticated insert modules" ON public.schedule_modules;
CREATE POLICY "Authenticated insert modules" ON public.schedule_modules
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_schedule_permission(auth.uid(), schedule_id, 'write')
    AND EXISTS (
      SELECT 1 FROM public.implementation_schedules s
      WHERE s.id = schedule_modules.schedule_id
        AND s.workspace_id = public.current_workspace()
    )
  );

DROP POLICY IF EXISTS "Authenticated update modules" ON public.schedule_modules;
CREATE POLICY "Authenticated update modules" ON public.schedule_modules
  FOR UPDATE TO authenticated
  USING (
    public.has_schedule_permission(auth.uid(), schedule_id, 'write')
    AND EXISTS (
      SELECT 1 FROM public.implementation_schedules s
      WHERE s.id = schedule_modules.schedule_id
        AND s.workspace_id = public.current_workspace()
    )
  )
  WITH CHECK (
    public.has_schedule_permission(auth.uid(), schedule_id, 'write')
    AND EXISTS (
      SELECT 1 FROM public.implementation_schedules s
      WHERE s.id = schedule_modules.schedule_id
        AND s.workspace_id = public.current_workspace()
    )
  );

DROP POLICY IF EXISTS "Authenticated delete modules" ON public.schedule_modules;
CREATE POLICY "Authenticated delete modules" ON public.schedule_modules
  FOR DELETE TO authenticated
  USING (
    public.has_schedule_permission(auth.uid(), schedule_id, 'write')
    AND EXISTS (
      SELECT 1 FROM public.implementation_schedules s
      WHERE s.id = schedule_modules.schedule_id
        AND s.workspace_id = public.current_workspace()
    )
  );

-- ---------------------------------------------------------------------------
-- 2) Vínculos fase ↔ módulo
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated read module phases" ON public.schedule_module_phases;
CREATE POLICY "Authenticated read module phases" ON public.schedule_module_phases
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.schedule_modules m
      JOIN public.implementation_schedules s ON s.id = m.schedule_id
      WHERE m.id = schedule_module_phases.module_id
        AND s.workspace_id = public.current_workspace()
    )
  );

DROP POLICY IF EXISTS "Authenticated insert module phases" ON public.schedule_module_phases;
CREATE POLICY "Authenticated insert module phases" ON public.schedule_module_phases
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.schedule_modules m
      JOIN public.implementation_schedules s ON s.id = m.schedule_id
      WHERE m.id = schedule_module_phases.module_id
        AND s.workspace_id = public.current_workspace()
        AND public.has_schedule_permission(auth.uid(), m.schedule_id, 'write')
    )
  );

DROP POLICY IF EXISTS "Authenticated update module phases" ON public.schedule_module_phases;
CREATE POLICY "Authenticated update module phases" ON public.schedule_module_phases
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.schedule_modules m
      JOIN public.implementation_schedules s ON s.id = m.schedule_id
      WHERE m.id = schedule_module_phases.module_id
        AND s.workspace_id = public.current_workspace()
        AND public.has_schedule_permission(auth.uid(), m.schedule_id, 'write')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.schedule_modules m
      JOIN public.implementation_schedules s ON s.id = m.schedule_id
      WHERE m.id = schedule_module_phases.module_id
        AND s.workspace_id = public.current_workspace()
        AND public.has_schedule_permission(auth.uid(), m.schedule_id, 'write')
    )
  );

DROP POLICY IF EXISTS "Authenticated delete module phases" ON public.schedule_module_phases;
CREATE POLICY "Authenticated delete module phases" ON public.schedule_module_phases
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.schedule_modules m
      JOIN public.implementation_schedules s ON s.id = m.schedule_id
      WHERE m.id = schedule_module_phases.module_id
        AND s.workspace_id = public.current_workspace()
        AND public.has_schedule_permission(auth.uid(), m.schedule_id, 'write')
    )
  );

COMMIT;

-- Atualiza o cache de schema do PostgREST
SELECT pg_notify('pgrst', 'reload schema');
