import assert from "node:assert/strict";
import {
  atrasadaCritica,
  emAndamentoForaDoPrazo,
  estaConcluida,
  passouDaDataPrevista,
  COR_TUDO_EM_DIA,
  COR_ANDAMENTO,
  COR_AVISO,
  COR_ATRASADO,
} from "../../src/lib/prazos.ts";

const HOJE = "2026-12-19";
const item = (status, planned_date, extra = {}) => ({ status, planned_date, ...extra });

let passou = 0;
const teste = (nome, fn) => {
  fn();
  passou++;
  console.log(`✓ ${nome}`);
};

teste("etapa 'Em andamento' com data vencida continua em andamento (aviso), não vira atraso", () => {
  const it = item("in_progress", "2026-12-10");
  assert.equal(emAndamentoForaDoPrazo(it, HOJE), true);
  assert.equal(atrasadaCritica(it, HOJE), false);
});

teste("etapa 'Em andamento' com data futura não tem aviso nem atraso", () => {
  const it = item("in_progress", "2026-12-30");
  assert.equal(emAndamentoForaDoPrazo(it, HOJE), false);
  assert.equal(atrasadaCritica(it, HOJE), false);
});

teste("pendente após a data prevista é atraso crítico (vermelho)", () => {
  const it = item("pending", "2026-12-01");
  assert.equal(atrasadaCritica(it, HOJE), true);
  assert.equal(emAndamentoForaDoPrazo(it, HOJE), false);
});

teste("status 'atrasado' manual com data continua sendo atraso crítico", () => {
  assert.equal(atrasadaCritica(item("overdue", "2026-12-30"), HOJE), true);
});

teste("sem data prevista nunca conta como atraso ('A definir data')", () => {
  assert.equal(atrasadaCritica(item("overdue", null), HOJE), false);
  assert.equal(atrasadaCritica(item("pending", null), HOJE), false);
  assert.equal(emAndamentoForaDoPrazo(item("in_progress", null), HOJE), false);
});

teste("concluída, validada, não aplicável e cancelada nunca contam atraso", () => {
  for (const status of ["done", "validated", "not_applicable"]) {
    const it = item(status, "2026-12-01");
    assert.equal(atrasadaCritica(it, HOJE), false, status);
    assert.equal(emAndamentoForaDoPrazo(it, HOJE), false, status);
  }
  assert.equal(atrasadaCritica(item("in_progress", "2026-12-01", { cancelled_at: "2026-12-02" }), HOJE), false);
  assert.equal(atrasadaCritica(item("pending", "2026-12-01", { cancelled_at: "2026-12-02" }), HOJE), false);
});

teste("data de hoje não é atraso (só depois do dia previsto)", () => {
  assert.equal(passouDaDataPrevista("2026-12-19", HOJE), false);
  assert.equal(atrasadaCritica(item("pending", "2026-12-19"), HOJE), false);
});

teste("data inválida (ano digitado errado) não gera atraso nem aviso", () => {
  assert.equal(passouDaDataPrevista("20262-01-16", HOJE), false);
  assert.equal(atrasadaCritica(item("pending", "20262-01-16"), HOJE), false);
  assert.equal(emAndamentoForaDoPrazo(item("in_progress", "lixo"), HOJE), false);
  assert.equal(passouDaDataPrevista(null, HOJE), false);
});

teste("concluída = done ou validated", () => {
  assert.equal(estaConcluida("done"), true);
  assert.equal(estaConcluida("validated"), true);
  assert.equal(estaConcluida("in_progress"), false);
  assert.equal(estaConcluida(null), false);
});

teste("cores fixas seguem as regras visuais", () => {
  assert.equal(COR_TUDO_EM_DIA, "#16A34A");
  assert.equal(COR_ANDAMENTO, "#2563EB");
  assert.equal(COR_AVISO, "#D97706");
  assert.equal(COR_ATRASADO, "#DC2626");
});

console.log(`\nStatus "Em andamento" x "Atrasado": ${passou} cenário(s) passaram.`);
