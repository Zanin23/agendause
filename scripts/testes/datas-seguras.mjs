import assert from "node:assert/strict";
import { dataSegura, formatarData } from "../../src/lib/schedule.ts";

let passou = 0;
const teste = (nome, fn) => {
  fn();
  passou++;
  console.log(`✓ ${nome}`);
};

// O caso que derrubava a fase "Treinamento Final " da Moderat:
// new Date("20262-01-16T00:00") era Invalid Date e format() lançava RangeError.
teste("data com ano digitado errado não lança erro e mostra o valor cru", () => {
  assert.doesNotThrow(() => formatarData("20262-01-16", "d MMM", "20262-01-16"));
  assert.equal(dataSegura("20262-01-16"), null);
  assert.equal(formatarData("20262-01-16", "d MMM", "20262-01-16"), "20262-01-16");
});

teste("valores vazios ou lixo caem no texto alternativo", () => {
  for (const v of [null, undefined, "", "lixo", "2026-13-40"]) {
    assert.equal(dataSegura(v), null);
    assert.equal(formatarData(v, "d MMM", "SEM DATA"), "SEM DATA");
  }
});

teste("data pura é lida como dia local (sem fuso)", () => {
  const d = dataSegura("2026-12-19");
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 19);
});

teste("timestamp ISO preserva o horário", () => {
  const d = dataSegura("2026-12-19T13:45:00Z");
  assert.equal(d.getTime(), Date.parse("2026-12-19T13:45:00Z"));
});

teste("ano fora da faixa real (3850, 3851) é tratado como inválido", () => {
  assert.equal(dataSegura("3851-01-16"), null);
  assert.equal(dataSegura("3850-10-24"), null);
  assert.equal(formatarData("3851-01-16", "yyyy-MM-dd", "—"), "—");
});

teste("datas reais de 2026/2027 continuam sendo formatadas", () => {
  assert.equal(formatarData("2027-01-16", "yyyy-MM-dd", "—"), "2027-01-16");
  assert.equal(formatarData("2026-11-26", "yyyy-MM-dd", "—"), "2026-11-26");
});

console.log(`\nDatas seguras: ${passou} cenário(s) passaram.`);
