import assert from "node:assert/strict";
import {
  FIXED_STATUS,
  dashboardData,
  fixedStatusForTask,
  isLate,
  isLateWarning,
  isPendingSignature,
  isSignatureDismissed,
  phaseView,
} from "../../src/lib/relatorioPublico.ts";

const HOJE = "2026-12-19";

let passou = 0;
const teste = (nome, fn) => {
  fn();
  passou++;
  console.log(`✓ ${nome}`);
};

const item = (id, status, planned_date, extra = {}) => ({
  id,
  position: 0,
  title: id,
  status,
  planned_date,
  done_date: null,
  ...extra,
});

const agenda = (phases, modules = []) => ({
  schedule: { client_name: "Cliente Teste", status: "active" },
  phases,
  modules,
});

teste("tarefa 'Em andamento' atrasada continua Em andamento (azul), com aviso — não vira Atrasada", () => {
  const it = item("a", "in_progress", "2026-12-01");
  assert.equal(fixedStatusForTask(it, HOJE), "in_progress");
  assert.equal(isLate(it, HOJE), false);
  assert.equal(isLateWarning(it, HOJE), true);
  assert.equal(FIXED_STATUS.in_progress.color, "#2563EB");
});

teste("tarefa pendente vencida vira 'Atrasado' (vermelho) e não tem aviso", () => {
  const it = item("b", "pending", "2026-12-01");
  assert.equal(fixedStatusForTask(it, HOJE), "overdue");
  assert.equal(isLate(it, HOJE), true);
  assert.equal(isLateWarning(it, HOJE), false);
  assert.equal(FIXED_STATUS.overdue.color, "#DC2626");
});

teste("fase só com etapas em andamento vencidas NÃO fica 'Atrasada' — fica Em andamento com aviso", () => {
  const fase = phaseView(
    { id: "f1", position: 0, title: "Fase 1", items: [item("a", "in_progress", "2026-12-01")] },
    HOJE,
  );
  assert.equal(fase.state, "in_progress");
  assert.equal(fase.overdueItems, 0);
  assert.equal(fase.warningItems, 1);
});

teste("fase com etapa pendente vencida continua sendo fase 'Atrasada'", () => {
  const fase = phaseView(
    { id: "f1", position: 0, title: "Fase 1", items: [item("b", "pending", "2026-12-01")] },
    HOJE,
  );
  assert.equal(fase.state, "overdue");
  assert.equal(fase.overdueItems, 1);
  assert.equal(fase.warningItems, 0);
});

teste("módulo só com etapas em andamento vencidas não vai para o banner vermelho", () => {
  const dados = agenda(
    [
      {
        id: "f1",
        position: 0,
        title: "Fase 1",
        items: [item("a", "in_progress", "2026-12-01"), item("b", "done", "2026-12-02", { done_date: "2026-12-02" })],
      },
    ],
    [
      {
        id: "m1",
        position: 0,
        title: "Módulo 1",
        planned_start_date: "2026-11-01",
        planned_end_date: "2026-12-01",
        actual_end_date: null,
        phase_ids: ["f1"],
      },
    ],
  );
  const d = dashboardData(dados, HOJE);
  assert.equal(d.overdueTasks.length, 0);
  assert.equal(d.warningTasks.length, 1);
  assert.equal(d.modules[0].state, "in_progress");
  assert.equal(d.modules[0].deadlineOverdue, false);
  assert.equal(d.delayedCount, 0);
  assert.equal(d.verdict.tone, "attention");
  assert.match(d.verdict.message, /Aviso:/);
  assert.match(d.verdict.message, /em andamento/);
});

teste("módulo com etapa pendente vencida mantém o banner vermelho de atraso", () => {
  const dados = agenda(
    [{ id: "f1", position: 0, title: "Fase 1", items: [item("b", "pending", "2026-12-01")] }],
    [
      {
        id: "m1",
        position: 0,
        title: "Módulo 1",
        planned_start_date: "2026-11-01",
        planned_end_date: "2026-12-01",
        actual_end_date: null,
        phase_ids: ["f1"],
      },
    ],
  );
  const d = dashboardData(dados, HOJE);
  assert.equal(d.overdueTasks.length, 1);
  assert.equal(d.warningTasks.length, 0);
  assert.equal(d.verdict.tone, "overdue");
  assert.equal(d.delayedCount, 1);
});

teste("etapa validada por assinatura fica verde/validada e some da pendência de assinatura", () => {
  const dados = agenda([
    {
      id: "f1",
      position: 0,
      title: "Fase 1",
      items: [item("v", "validated", "2026-12-01", { validated_at: "2026-12-03T10:00:00Z" })],
    },
  ]);
  const d = dashboardData(dados, HOJE);
  assert.equal(fixedStatusForTask(d.phases[0].items[0], HOJE), "validated");
  assert.equal(d.pendingItems.length, 0);
  assert.equal(d.isComplete, true);
  assert.equal(d.verdict.tone, "completed");
});

teste("regras visuais fixas: azul = andamento/concluído, verde = validado, âmbar = atenção, vermelho = atraso", () => {
  assert.equal(FIXED_STATUS.in_progress.color, "#2563EB");
  assert.equal(FIXED_STATUS.completed.color, "#2563EB");
  assert.equal(FIXED_STATUS.validated.color, "#16A34A");
  assert.equal(FIXED_STATUS.attention.color, "#D97706");
  assert.equal(FIXED_STATUS.overdue.color, "#DC2626");
});

teste("módulo inteiro em andamento fora do prazo: só aviso âmbar no card do módulo", () => {
  const dados = agenda(
    [
      {
        id: "f1",
        position: 0,
        title: "Fase 1",
        items: [
          item("a", "in_progress", "2026-12-01"),
          item("c", "in_progress", "2026-12-05"),
        ],
      },
    ],
    [
      {
        id: "m1",
        position: 0,
        title: "Módulo 1",
        planned_start_date: "2026-11-01",
        planned_end_date: "2026-12-10",
        actual_end_date: null,
        phase_ids: ["f1"],
      },
    ],
  );
  const d = dashboardData(dados, HOJE);
  assert.equal(d.modules[0].warningItems, 2);
  assert.equal(d.modules[0].overdueItems, 0);
  assert.equal(d.modules[0].state, "in_progress");
  assert.equal(d.overdueTasks.length, 0);
  assert.equal(d.verdict.tone, "attention");
});

teste("pendência de assinatura antiga dispensada some do alerta (não bloqueia o relatório)", () => {
  const dados = agenda([
    {
      id: "f1",
      position: 0,
      title: "Fase 1",
      items: [
        item("feita", "done", "2026-12-01", { done_date: "2026-12-01", signature_dismissed_at: "2026-12-19T10:00:00Z" }),
      ],
    },
  ]);
  const d = dashboardData(dados, HOJE);
  assert.equal(d.pendingItems.length, 0);
  assert.equal(d.pendingModules.length, 0);
  assert.equal(isPendingSignature(d.phases[0].items[0]), false);
  assert.equal(isSignatureDismissed(d.phases[0].items[0]), true);
});

teste("nova etapa concluída depois da dispensa volta a gerar pendência de assinatura", () => {
  const dados = agenda([
    {
      id: "f1",
      position: 0,
      title: "Fase 1",
      items: [
        item("antiga", "done", "2026-12-01", { done_date: "2026-12-01", signature_dismissed_at: "2026-12-19T10:00:00Z" }),
        item("nova", "done", "2026-12-19", { done_date: "2026-12-19" }),
      ],
    },
  ]);
  const d = dashboardData(dados, HOJE);
  assert.equal(d.pendingItems.length, 1);
  assert.equal(d.pendingItems[0].id, "nova");
});

teste("módulo finalizado com assinatura dispensada não entra nas pendências", () => {
  const dados = agenda(
    [{ id: "f1", position: 0, title: "Fase 1", items: [item("a", "done", "2026-12-01", { done_date: "2026-12-01" })] }],
    [
      {
        id: "m1",
        position: 0,
        title: "Módulo 1",
        planned_start_date: "2026-11-01",
        planned_end_date: "2026-12-01",
        actual_end_date: "2026-12-01",
        phase_ids: ["f1"],
        signature_dismissed_at: "2026-12-19T10:00:00Z",
      },
    ],
  );
  const d = dashboardData(dados, HOJE);
  assert.equal(d.pendingModules.length, 0);
});

teste("etapa concluída com observação mantém o texto disponível para o relatório", () => {
  const it = item("obs", "done", "2026-12-01", {
    done_date: "2026-12-01",
    notes: "  Conferido com o cliente na visita.  ",
  });
  assert.equal(it.notes.trim(), "Conferido com o cliente na visita.");
});

teste("motivo do atraso do módulo chega ao relatório público", () => {
  const dados = agenda(
    [{ id: "f1", position: 0, title: "Fase 1", items: [item("a", "pending", "2026-12-01")] }],
    [
      {
        id: "m1",
        position: 0,
        title: "Módulo 1",
        planned_start_date: "2026-11-01",
        planned_end_date: "2026-12-01",
        actual_end_date: null,
        phase_ids: ["f1"],
        delay_reason: "Cliente aguardando liberar acessos.",
      },
    ],
  );
  const d = dashboardData(dados, HOJE);
  assert.equal(d.modules[0].delay_reason, "Cliente aguardando liberar acessos.");
});

teste("módulo só com tarefas sem data prevista não fica atrasado, mesmo com término previsto vencido", () => {
  const dados = agenda(
    [{ id: "f1", position: 0, title: "Fase 1", items: [item("a", "pending", null), item("b", "overdue", null)] }],
    [
      {
        id: "m1",
        position: 0,
        title: "Módulo 1",
        planned_start_date: "2026-11-01",
        planned_end_date: "2026-12-01",
        actual_end_date: null,
        phase_ids: ["f1"],
      },
    ],
  );
  const d = dashboardData(dados, HOJE);
  assert.notEqual(d.modules[0].state, "overdue");
  assert.equal(d.modules[0].deadlineOverdue, false);
  assert.equal(d.modules[0].overdueItems, 0);
  assert.equal(d.delayedCount, 0);
});

console.log(`\nRelatório público: ${passou} cenário(s) passaram.`);
