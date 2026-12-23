/* ---------------------------------------------------------------------------
   Relatório público do cliente (/c/:token) — regras puras.

   Ficam aqui (fora do componente) os tipos, os estados visuais fixos, a regra
   de prazo e o agrupamento em módulos/fases/veredito, para serem testados em
   scripts/testes/relatorio-publico.mjs e reaproveitados sem duplicação.

   Regra de status:
     · "Em andamento" NUNCA vira "Atrasado": quando passa da data prevista
       continua em andamento (azul) e ganha só um aviso âmbar.
     · "Atrasado" (vermelho) fica com etapas em aberto que não estão em andamento.
--------------------------------------------------------------------------- */

import {
  atrasadaCritica,
  emAndamentoForaDoPrazo,
  estaFinalizada,
  semDataPrevista,
} from "./prazos.ts";

export type PublicItem = {
  id: string;
  position: number;
  title: string;
  planned_date: string | null;
  done_date: string | null;
  status: string;
  delay_reason?: string | null;
  description?: string | null;
  notes?: string | null;
  assignee?: string | null;
  scheduled_date?: string | null;
  approval_status?: string | null;
  validated_at?: string | null;
  validated_by?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  /** Pendência de assinatura anterior dispensada pela equipe (não exige assinatura). */
  signature_dismissed_at?: string | null;
};

export type PublicPhase = {
  id: string;
  position: number;
  title: string;
  items: PublicItem[];
};

export type PublicModule = {
  id: string;
  position: number;
  title: string;
  planned_start_date: string | null;
  planned_end_date: string | null;
  actual_end_date: string | null;
  phase_ids: string[];
  description?: string | null;
  delay_reason?: string | null;
  validated_at?: string | null;
  validated_by?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  /** Pendência de assinatura anterior dispensada pela equipe (não exige assinatura). */
  signature_dismissed_at?: string | null;
};

export type ScheduleSignature = {
  id: string;
  kind: "receipt" | "item" | "module" | "cancellation";
  ref_id: string | null;
  ref_label: string | null;
  signer_name: string | null;
  signer_email: string | null;
  signed_at: string | null;
  signature: string | null;
};

export type PublicScheduleData = {
  schedule: {
    client_name: string | null;
    client_observation?: string | null;
    kind?: string | null;
    title?: string | null;
    subject?: string | null;
    status?: string | null;
    start_date?: string | null;
    updated_at?: string | null;
    accepted_at?: string | null;
    accepted_by?: string | null;
  };
  last_updated?: string | null;
  receipt_signatures?: ScheduleSignature[];
  signatures?: ScheduleSignature[];
  phases?: PublicPhase[];
  modules?: PublicModule[];
};

export type ProgressState = "completed" | "in_progress" | "not_started" | "overdue" | "attention" | "validated";
export type Filter = "all" | "overdue" | "in_progress" | "completed";

export type PhaseView = PublicPhase & {
  items: PublicItem[];
  total: number;
  done: number;
  percent: number;
  startDate: string | null;
  endDate: string | null;
  overdueItems: number;
  /** Etapas "Em andamento" que passaram da data prevista (aviso âmbar, não atraso). */
  warningItems: number;
  attentionItems: number;
  state: ProgressState;
};

export type ModuleView = {
  id: string;
  title: string;
  position: number;
  phases: PhaseView[];
  total: number;
  done: number;
  percent: number;
  startDate: string | null;
  endDate: string | null;
  actualEndDate: string | null;
  overdueItems: number;
  /** Etapas "Em andamento" que passaram da data prevista (aviso âmbar, não atraso). */
  warningItems: number;
  attentionItems: number;
  deadlineOverdue: boolean;
  state: ProgressState;
  /** Motivo do atraso do módulo, preenchido no cronograma (vai para o relatório). */
  delay_reason?: string | null;
  validated_at?: string | null;
  validated_by?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  signature_dismissed_at?: string | null;
};


// Cores semânticas fixas (independentes do tema), conforme definição do produto.
export const FIXED_STATUS: Record<ProgressState, { label: string; color: string; foreground: string }> = {
  // Regras visuais: azul = Em andamento / Concluído. O selo verde de
  // "Validado / Assinado" usa VALIDATED_COLOR (mais abaixo).
  completed: { label: "Concluído", color: "#2563EB", foreground: "#FFFFFF" },
  in_progress: { label: "Em andamento", color: "#2563EB", foreground: "#FFFFFF" },
  not_started: { label: "Não iniciado", color: "#64748B", foreground: "#FFFFFF" },
  overdue: { label: "Atrasado", color: "#DC2626", foreground: "#FFFFFF" },
  attention: { label: "Atenção", color: "#D97706", foreground: "#1C1917" },
  validated: { label: "Validado", color: "#16A34A", foreground: "#022C15" },
};

// Âmbar fixo para "Pendente de assinatura" (selo e banner impeditivo) e para o
// aviso discreto de etapa em andamento fora do prazo previsto.

const minDate = (values: Array<string | null | undefined>) => {
  const dates = values.filter((value): value is string => Boolean(value)).sort();
  return dates[0] ?? null;
};

const maxDate = (values: Array<string | null | undefined>) => {
  const dates = values.filter((value): value is string => Boolean(value)).sort();
  return dates[dates.length - 1] ?? null;
};

export const isApplicable = (item: PublicItem) => item.status !== "not_applicable";
/**
 * Atraso crítico (vermelho). Etapa "Em andamento" NUNCA entra aqui, mesmo com
 * a data prevista vencida — nesse caso ela vira só um aviso (see isLateWarning).
 */
export const isLate = (item: PublicItem, today: string) => atrasadaCritica(item, today);
/** Etapa "Em andamento" que passou da data prevista: continua em andamento, com aviso âmbar. */
export const isLateWarning = (item: PublicItem, today: string) => emAndamentoForaDoPrazo(item, today);

/**
 * Pendência de assinatura já dispensada pela equipe ("Dispensar pendências
 * anteriores"): a etapa concluída não exige mais assinatura e deixa de
 * aparecer no alerta impeditivo do overview. Não inventa assinatura nenhuma.
 */
export const isSignatureDismissed = (item: PublicItem) =>
  item.status === "done" && !item.validated_at && !item.cancelled_at && Boolean(item.signature_dismissed_at);

/** Etapa concluída pela equipe, mas ainda aguardando a assinatura do cliente. */
export const isPendingSignature = (item: PublicItem) =>
  item.status === "done" &&
  !item.validated_at &&
  !item.cancelled_at &&
  !item.signature_dismissed_at;

export const fixedStatusForTask = (item: PublicItem, today: string): ProgressState => {
  if (item.status === "validated") return "validated";
  if (item.status === "done") return "completed";
  // "Em andamento" tem prioridade sobre "Atrasado": mesmo fora do prazo, segue em andamento.
  if (item.status === "in_progress") return "in_progress";
  if (isLate(item, today)) return "overdue";
  if (item.status === "blocked") return "attention";
  return "not_started";
};

export function phaseView(phase: PublicPhase, today: string): PhaseView {
  const items = (phase.items ?? []).filter(isApplicable).sort((a, b) => a.position - b.position);
  const done = items.filter((item) => item.status === "done" || item.status === "validated").length;
  const total = items.length;
  const overdueItems = items.filter((item) => isLate(item, today)).length;
  const warningItems = items.filter((item) => isLateWarning(item, today)).length;
  const attentionItems = items.filter((item) => item.status === "blocked" && !isLate(item, today) && !isLateWarning(item, today)).length;
  const startDate = minDate(items.map((item) => item.planned_date));
  const endDate = maxDate(items.map((item) => item.planned_date));
  const allDone = total > 0 && done === total;
  // O prazo da fase só "estoura" quando existem etapas que de fato estão em
  // atraso (pendentes vencidas). Se as vencidas estão "Em andamento", a fase
  // segue em andamento com o aviso discreto — não vira fase atrasada.
  const itensEmAberto = items.filter((item) => !estaFinalizada(item));
  // Etapa sem data prevista ("A definir data") não coloca a fase em atraso.
  const pastPlannedEnd = Boolean(
    endDate && endDate < today && done < total &&
    itensEmAberto.some((item) => !semDataPrevista(item) && !isLateWarning(item, today)),
  );
  const state: ProgressState = allDone
    ? "completed"
    : overdueItems > 0 || pastPlannedEnd
      ? "overdue"
      : attentionItems > 0
        ? "attention"
        : done > 0 || items.some((item) => item.status === "in_progress")
          ? "in_progress"
          : "not_started";

  return {
    ...phase,
    items,
    total,
    done,
    percent: total ? Math.round((done / total) * 100) : 0,
    startDate,
    endDate,
    overdueItems,
    warningItems,
    attentionItems,
    state,
  };
}

export function moduleView(
  source: Pick<PublicModule, "id" | "position" | "title" | "planned_start_date" | "planned_end_date" | "actual_end_date" | "delay_reason" | "validated_at" | "validated_by" | "cancelled_at" | "cancelled_by" | "signature_dismissed_at">,
  phases: PhaseView[],
  today: string,
): ModuleView {
  const items = phases.flatMap((phase) => phase.items);
  const total = items.length;
  const done = items.filter((item) => item.status === "done" || item.status === "validated").length;
  const overdueItems = items.filter((item) => isLate(item, today)).length;
  const warningItems = items.filter((item) => isLateWarning(item, today)).length;
  const attentionItems = items.filter((item) => item.status === "blocked" && !isLate(item, today) && !isLateWarning(item, today)).length;
  const startDate = source.planned_start_date ?? minDate(phases.map((phase) => phase.startDate));
  const endDate = source.planned_end_date ?? maxDate(phases.map((phase) => phase.endDate));
  const complete = total > 0 ? done === total : Boolean(source.actual_end_date);
  // Igual à fase: a previsão de término só coloca o módulo em atraso quando há
  // etapa em aberto que NÃO está "Em andamento" (essas têm só o aviso âmbar).
  const abertas = items.filter((item) => !estaFinalizada(item));
  // Etapa sem data prevista ("A definir data") não coloca o módulo em atraso,
  // mesmo se a previsão de término do módulo já passou.
  const deadlineOverdue = Boolean(
    endDate && endDate < today && !complete &&
    abertas.some((item) => !semDataPrevista(item) && !isLateWarning(item, today)),
  );
  const state: ProgressState = complete
    ? "completed"
    : overdueItems > 0 || deadlineOverdue || phases.some((phase) => phase.state === "overdue")
      ? "overdue"
      : attentionItems > 0
        ? "attention"
        : done > 0 || items.some((item) => item.status === "in_progress")
          ? "in_progress"
          : "not_started";

  return {
    ...source,
    phases,
    total,
    done,
    percent: total ? Math.round((done / total) * 100) : complete ? 100 : 0,
    startDate,
    endDate,
    actualEndDate: source.actual_end_date,
    overdueItems,
    warningItems,
    attentionItems,
    deadlineOverdue,
    state,
  };
}


export function dashboardData(data: PublicScheduleData, today: string) {
  const phases = [...(data.phases ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((phase) => phaseView(phase, today));
  const phasesById = new Map(phases.map((phase) => [phase.id, phase]));
  const sourceModules = [...(data.modules ?? [])].sort((a, b) => a.position - b.position);
  const assignedPhaseIds = new Set(sourceModules.flatMap((module) => module.phase_ids ?? []));
  let modules: ModuleView[];

  if (sourceModules.length === 0) {
    const phasesToShow = phases.filter((phase) => phase.total > 0);
    modules = phasesToShow.length > 0
      ? [
          moduleView(
            {
              id: "plano-de-implantacao",
              position: 0,
              title: "Plano de implantação",
              planned_start_date: null,
              planned_end_date: null,
              actual_end_date: null,
            },
            phasesToShow,
            today,
          ),
        ]
      : [];
  } else {
    modules = sourceModules.map((module) => {
      const modulePhases = (module.phase_ids ?? [])
        .map((phaseId) => phasesById.get(phaseId))
        .filter((phase): phase is PhaseView => Boolean(phase && phase.total > 0));
      return moduleView(module, modulePhases, today);
    });

    const unassigned = phases.filter((phase) => phase.total > 0 && !assignedPhaseIds.has(phase.id));
    if (unassigned.length > 0) {
      modules.push(
        moduleView(
          {
            id: "outras-etapas",
            position: Number.MAX_SAFE_INTEGER,
            title: "Outras etapas",
            planned_start_date: null,
            planned_end_date: null,
            actual_end_date: null,
          },
          unassigned,
          today,
        ),
      );
    }
  }

  const allItems = phases.flatMap((phase) => phase.items);
  const totalTasks = allItems.length;
  const completedTasks = allItems.filter((item) => item.status === "done" || item.status === "validated").length;
  const overdueTasks = allItems.filter((item) => isLate(item, today));
  // "Em andamento" fora do prazo: aviso informativo, não entra em atraso.
  const warningTasks = allItems.filter((item) => isLateWarning(item, today));
  const attentionTasks = allItems.filter(
    (item) => item.status === "blocked" && !isLate(item, today) && !isLateWarning(item, today),
  );
  const isComplete = totalTasks > 0
    ? completedTasks === totalTasks
    : data.schedule.status === "completed";
  const completedModules = modules.filter((module) => module.state === "completed").length;
  const overduePhases = phases.filter((phase) => phase.state === "overdue" && phase.overdueItems === 0);
  const expiredModulesWithoutLateTasks = modules.filter(
    (module) => module.deadlineOverdue && module.overdueItems === 0 && !module.phases.some((phase) => phase.state === "overdue"),
  );
  const delayedCount = overdueTasks.length + overduePhases.length + expiredModulesWithoutLateTasks.length;
  const forecast = maxDate([
    ...modules.map((module) => module.endDate),
    ...allItems.map((item) => item.planned_date),
  ]) ?? maxDate(modules.map((module) => module.actualEndDate));
  const hasPlannedDates = Boolean(forecast || allItems.some((item) => item.planned_date));
  const paused = data.schedule.status === "paused" || data.schedule.status === "waiting_client";
  const overallPercent = isComplete ? 100 : totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0;

  // Pendências de assinatura (etapas concluídas em espera + módulos concluídos em espera).
  // Módulos sintéticos ("Plano de implantação" / "Outras etapas") não são
  // módulos de verdade: não têm assinatura nem dispensa possível.
  const MODULOS_SINTETICOS = new Set(["plano-de-implantacao", "outras-etapas"]);
  const pendingItems = allItems.filter(isPendingSignature);
  const pendingModules = modules.filter(
    (module) =>
      module.state === "completed" &&
      !MODULOS_SINTETICOS.has(module.id) &&
      !module.validated_at &&
      !module.cancelled_at &&
      !module.signature_dismissed_at,
  );

  let verdict: { tone: ProgressState; message: string };
  if (isComplete) {
    verdict = { tone: "completed", message: "Parabéns! Sua implantação foi 100% concluída." };
  } else if (overdueTasks.length > 0) {
    const count = overdueTasks.length;
    verdict = {
      tone: "overdue",
      message: count === 1
        ? "Atenção: existe 1 tarefa atrasada que precisa de acompanhamento."
        : `Atenção: existem ${count} tarefas atrasadas que precisam de acompanhamento.`,
    };
  } else if (warningTasks.length > 0) {
    // Etapas "Em andamento" fora do prazo: aviso informativo no topo (âmbar),
    // nunca no banner vermelho de atraso crítico.
    const count = warningTasks.length;
    verdict = {
      tone: "attention",
      message: count === 1
        ? "Aviso: 1 tarefa em andamento passou da data prevista e segue em execução."
        : `Aviso: ${count} tarefas em andamento passaram da data prevista e seguem em execução.`,
    };
  } else if (overduePhases.length > 0) {
    const count = overduePhases.length;
    verdict = {
      tone: "overdue",
      message: count === 1
        ? "Atenção: existe 1 fase atrasada que precisa de acompanhamento."
        : `Atenção: existem ${count} fases atrasadas que precisam de acompanhamento.`,
    };
  } else if (expiredModulesWithoutLateTasks.length > 0) {
    const count = expiredModulesWithoutLateTasks.length;
    verdict = {
      tone: "overdue",
      message: count === 1
        ? "Atenção: 1 módulo passou da previsão e ainda tem etapas em aberto."
        : `Atenção: ${count} módulos passaram da previsão e ainda têm etapas em aberto.`,
    };
  } else if (attentionTasks.length > 0) {
    const count = attentionTasks.length;
    verdict = {
      tone: "attention",
      message: count === 1
        ? "Atenção: existe 1 tarefa que precisa de acompanhamento."
        : `Atenção: existem ${count} tarefas que precisam de acompanhamento.`,
    };
  } else if (paused) {
    verdict = { tone: "attention", message: "A implantação está em pausa no momento." };
  } else if (hasPlannedDates) {
    verdict = { tone: "completed", message: "Sua implantação está correndo bem e dentro do prazo previsto." };
  } else if (data.schedule.status === "active" || data.schedule.status === "in_progress" || data.schedule.status === "accepted") {
    verdict = { tone: "in_progress", message: "Sua implantação está em andamento. Acompanhe as etapas logo abaixo." };
  } else {
    verdict = { tone: "not_started", message: "Seu acompanhamento está pronto. Veja as etapas planejadas abaixo." };
  }

  return {
    phases,
    modules,
    totalTasks,
    completedTasks,
    overdueTasks,
    warningTasks,
    attentionTasks,
    completedModules,
    delayedCount,
    forecast,
    overallPercent,
    isComplete,
    verdict,
    pendingItems,
    pendingModules,
  };
}
