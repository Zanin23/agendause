import assert from "node:assert/strict";
import { remapearDatasPosteriores } from "../../src/lib/schedule.ts";

// Estado ORIGINAL das etapas (a nova data entra só como 3º argumento).
// Datas numa semana útil para os casos "normais" (sem colisão de fim de semana).
const base = [
  { id: "A", planned_date: "2026-01-05", phase_position: 0, item_position: 0 }, // seg
  { id: "B", planned_date: "2026-01-06", phase_position: 1, item_position: 0 }, // ter
  { id: "C", planned_date: "2026-01-07", phase_position: 2, item_position: 0 }, // qua
  { id: "D", planned_date: "2026-01-08", phase_position: 3, item_position: 0 }, // qui
];

const ids = (res) => res.map((r) => r.id).sort();
const paraDe = (res, id) => res.find((r) => r.id === id)?.para;

let passou = 0;
const teste = (nome, fn) => {
  fn();
  passou++;
  console.log(`✓ ${nome}`);
};

// 1) POSTERGAR a etapa A: só B, C, D (à frente) são empurradas; nada recua.
teste("postergar etapa inicial move só as posteriores para a frente", () => {
  const res = remapearDatasPosteriores(base, "A", "2026-01-13"); // +8 dias
  assert.deepEqual(ids(res), ["B", "C", "D"]);
  assert.equal(paraDe(res, "B"), "2026-01-14");
  assert.equal(paraDe(res, "C"), "2026-01-15");
  assert.equal(paraDe(res, "D"), "2026-01-16");
});

// 2) POSTERGAR etapa do MEIO (C): só D muda; A e B (para trás) ficam intactos.
teste("postergar etapa do meio não mexe nas anteriores", () => {
  const res = remapearDatasPosteriores(base, "C", "2026-01-20"); // C de 07 -> 20 (+13)
  assert.deepEqual(ids(res), ["D"]);
  assert.equal(paraDe(res, "D"), "2026-01-21");
});

// 3) ANTECIPAR (data mais cedo) NÃO remarca nada.
teste("antecipar etapa não remarca nenhuma outra", () => {
  const res = remapearDatasPosteriores(base, "A", "2025-12-30"); // -6 dias
  assert.deepEqual(res, []);
});

// 4) Nenhuma etapa pode terminar com data anterior à sua original.
teste("nenhuma etapa recua para antes da data original", () => {
  const res = remapearDatasPosteriores(base, "A", "2026-01-13");
  assert.ok(res.every((r) => r.para > r.de));
});

// 5) Fim de semana vira segunda-feira nas etapas remapeadas.
teste("data calculada em sábado/domingo vira segunda", () => {
  // A de 01-05 (seg) para 01-10 (sáb) é +5 dias.
  // B original 01-06 (ter) +5 = 01-11 (dom) -> vira 01-12 (seg).
  const res = remapearDatasPosteriores(base, "A", "2026-01-10");
  assert.equal(paraDe(res, "B"), "2026-01-12");
});

// 6) Data inválida ou item ausente -> sem alterações.
teste("data inválida ou item ausente não gera alterações", () => {
  assert.deepEqual(remapearDatasPosteriores(base, "A", "2026-13-40"), []);
  assert.deepEqual(remapearDatasPosteriores(base, "Z", "2026-01-13"), []);
  assert.deepEqual(remapearDatasPosteriores(base, "A", ""), []);
});

// 7) Trava de segurança: data absurda (ano digitado errado) não arrasta o cronograma.
teste("data com ano absurdo (0202-01-06) não gera nenhuma alteração", () => {
  assert.deepEqual(remapearDatasPosteriores(base, "A", "0202-01-06"), []);
});
teste("data com delta absurdo (mais de 2 anos) não cascateia", () => {
  // A de 2026-01-05 para 2029-01-05: +1096 dias — data suspeita, não mexe no resto.
  assert.deepEqual(remapearDatasPosteriores(base, "A", "2029-01-05"), []);
});
teste("delta grande mas dentro do limite ainda cascateia (ex.: +200 dias)", () => {
  const res = remapearDatasPosteriores(base, "A", "2026-07-24"); // +200 dias
  assert.ok(res.length > 0);
});

console.log(`\nCascata de datas: ${passou} cenário(s) passaram.`);
