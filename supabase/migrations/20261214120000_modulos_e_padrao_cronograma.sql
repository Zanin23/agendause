-- ============================================================================
--  Módulos acima das fases + motivo de atraso (cronograma e por módulo)
--  e cronograma padrão de origem para novos cronogramas.
--
--  Um cronograma pode ser marcado como padrão (is_default). Todo novo
--  cronograma de implantação copia fases, etapas, módulos e vínculos dele.
--
--  Módulos agrupam fases (relacionamento muitos-para-muitos: uma fase pode
--  estar em mais de um módulo, ex.: "Configuração de Faturamento" está em
--  Faturamento e em Financeiro).
-- ============================================================================

ALTER TABLE public.implementation_schedules
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS delay_reason text;

-- garante no máximo um cronograma padrão por vez
CREATE UNIQUE INDEX IF NOT EXISTS implementation_schedules_default_idx
  ON public.implementation_schedules (is_default) WHERE is_default = true;

-- ---------------- MÓDULOS ----------------
CREATE TABLE IF NOT EXISTS public.schedule_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES public.implementation_schedules(id) ON DELETE CASCADE,
  position int NOT NULL DEFAULT 0,
  title text NOT NULL,
  description text,
  planned_start_date date,
  planned_end_date date,          -- data de finalização prevista do módulo
  actual_end_date date,           -- quando o módulo de fato terminou
  delay_reason text,              -- motivo de atraso do módulo
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedule_modules TO authenticated;
GRANT ALL ON public.schedule_modules TO service_role;
ALTER TABLE public.schedule_modules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages modules" ON public.schedule_modules
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.implementation_schedules s WHERE s.id = schedule_id AND s.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.implementation_schedules s WHERE s.id = schedule_id AND s.owner_id = auth.uid()));
CREATE INDEX IF NOT EXISTS schedule_modules_schedule_idx ON public.schedule_modules(schedule_id, position);
CREATE TRIGGER schedule_modules_updated_at BEFORE UPDATE ON public.schedule_modules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------- FASE ↔ MÓDULO (muitos-para-muitos) ----------------
CREATE TABLE IF NOT EXISTS public.schedule_module_phases (
  module_id uuid NOT NULL REFERENCES public.schedule_modules(id) ON DELETE CASCADE,
  phase_id uuid NOT NULL REFERENCES public.schedule_phases(id) ON DELETE CASCADE,
  position int NOT NULL DEFAULT 0,
  PRIMARY KEY (module_id, phase_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedule_module_phases TO authenticated;
GRANT ALL ON public.schedule_module_phases TO service_role;
ALTER TABLE public.schedule_module_phases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages module phases" ON public.schedule_module_phases
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.schedule_modules m
    JOIN public.implementation_schedules s ON s.id = m.schedule_id
    WHERE m.id = module_id AND s.owner_id = auth.uid()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.schedule_modules m
    JOIN public.implementation_schedules s ON s.id = m.schedule_id
    WHERE m.id = module_id AND s.owner_id = auth.uid()));
CREATE INDEX IF NOT EXISTS schedule_module_phases_module_idx ON public.schedule_module_phases(module_id);
CREATE INDEX IF NOT EXISTS schedule_module_phases_phase_idx ON public.schedule_module_phases(phase_id);

-- ============================================================================
--  SEED: o cronograma "teste" (início 14/12) vira o padrão, com os 5 módulos
--  já agrupando suas fases conforme o mapa definido.
-- ============================================================================
DO $$
DECLARE
  sid uuid := '7cce9d55-961e-4509-a588-0682fee40840';
  m_ec uuid; m_fat uuid; m_fin uuid; m_prod uuid; m_rel uuid;
BEGIN
  -- limpa qualquer padrão anterior e marca este como padrão
  UPDATE public.implementation_schedules SET is_default = false WHERE is_default = true;
  UPDATE public.implementation_schedules SET is_default = true WHERE id = sid;

  -- módulos (position = ordem de exibição)
  INSERT INTO public.schedule_modules (schedule_id, position, title)
    VALUES (sid, 0, 'Estoque e comercial') RETURNING id INTO m_ec;
  INSERT INTO public.schedule_modules (schedule_id, position, title)
    VALUES (sid, 1, 'Faturamento') RETURNING id INTO m_fat;
  INSERT INTO public.schedule_modules (schedule_id, position, title)
    VALUES (sid, 2, 'Financeiro') RETURNING id INTO m_fin;
  INSERT INTO public.schedule_modules (schedule_id, position, title)
    VALUES (sid, 3, 'Produção') RETURNING id INTO m_prod;
  INSERT INTO public.schedule_modules (schedule_id, position, title)
    VALUES (sid, 4, 'Relatórios e finalização') RETURNING id INTO m_rel;

  -- Estoque e comercial: fases nas posições 0,2,3,4,5
  INSERT INTO public.schedule_module_phases (module_id, phase_id, position)
    SELECT m_ec, p.id, p.position FROM public.schedule_phases p
    WHERE p.schedule_id = sid AND p.position IN (0,2,3,4,5);
  -- Faturamento: fases 6,7,8
  INSERT INTO public.schedule_module_phases (module_id, phase_id, position)
    SELECT m_fat, p.id, p.position FROM public.schedule_phases p
    WHERE p.schedule_id = sid AND p.position IN (6,7,8);
  -- Financeiro: fases 6,9,10,11 (a 6 é compartilhada com Faturamento)
  INSERT INTO public.schedule_module_phases (module_id, phase_id, position)
    SELECT m_fin, p.id, p.position FROM public.schedule_phases p
    WHERE p.schedule_id = sid AND p.position IN (6,9,10,11);
  -- Produção: fase 12
  INSERT INTO public.schedule_module_phases (module_id, phase_id, position)
    SELECT m_prod, p.id, p.position FROM public.schedule_phases p
    WHERE p.schedule_id = sid AND p.position = 12;
  -- Relatórios e finalização: fases 13,14,15,16
  INSERT INTO public.schedule_module_phases (module_id, phase_id, position)
    SELECT m_rel, p.id, p.position FROM public.schedule_phases p
    WHERE p.schedule_id = sid AND p.position IN (13,14,15,16);
END $$;
