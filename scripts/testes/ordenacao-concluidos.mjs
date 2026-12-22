/* ============================================================================
   Testes da ordenação da lista de cronogramas (src/lib/schedulesOrdenacao.ts):
   cronogramas concluídos vão para o fim da lista, abaixo dos ativos.

   Rodar na raiz do repositório, com Node 22.6+:
     node scripts/testes/ordenacao-concluidos.mjs
   ============================================================================ */

const aqui = new URL(".", import.meta.url);
const lib = await import(new URL("../../src/lib/schedulesOrdenacao.ts", aqui).href);

let falhas = 0;
const ok = (t, c, e = "") => {
  console.log(`${c ? "  ok  " : "  FALHA"} ${t}${e ? ` — ${e}` : ""}`);
  if (!c) falhas++;
};

const r = (id, status, start_date = "2026-01-01") => ({ id, status, start_date, client_name: id });

/* 1) só 'completed' é concluído */
ok("completed é concluído", lib.cronogramaConcluido(r("a", "completed")) === true);
ok("archived NÃO entra em concluídos", lib.cronogramaConcluido(r("b", "archived")) === false);
ok("active não é concluído", lib.cronogramaConcluido(r("c", "active")) === false);
ok("draft não é concluído", lib.cronogramaConcluido(r("d", "draft")) === false);
ok("status nulo/ausente não quebra", lib.cronogramaConcluido({}) === false && lib.cronogramaConcluido(null) === false);

/* 2) separação mantém a ordem original dentro de cada bloco */
const rows = [
  r("ativo-1", "active"),
  r("concluido-1", "completed"),
  r("pausado", "paused"),
  r("concluido-2", "completed"),
  r("rascunho", "draft"),
  r("concluido-3", "completed"),
];
const { ativos, concluidos } = lib.separarConcluidos(rows);
ok("ativos ficam em cima na ordem original", ativos.map((x) => x.id).join(",") === "ativo-1,pausado,rascunho", ativos.map((x) => x.id).join(","));
ok("concluídos ficam embaixo na ordem original", concluidos.map((x) => x.id).join(",") === "concluido-1,concluido-2,concluido-3", concluidos.map((x) => x.id).join(","));

/* 3) lista só com ativos → bloco de concluídos vazio */
const soAtivos = lib.separarConcluidos([r("x", "active"), r("y", "draft")]);
ok("sem concluídos: bloco vazio", soAtivos.concluidos.length === 0 && soAtivos.ativos.length === 2);

/* 4) lista só com concluídos → ativos vazios */
const soConcluidos = lib.separarConcluidos([r("x", "completed")]);
ok("só concluídos: ativos vazios", soConcluidos.ativos.length === 0 && soConcluidos.concluidos.length === 1);

/* 5) não muta a lista original */
const original = [r("a", "completed"), r("b", "active")];
const copia = [...original];
lib.separarConcluidos(original);
ok("não altera a ordem da lista original", original.map((x) => x.id).join(",") === copia.map((x) => x.id).join(","));

/* 6) rótulo */
ok("rótulo do bloco é 'Concluídos'", lib.ROTULO_CONCLUIDOS === "Concluídos", lib.ROTULO_CONCLUIDOS);

/* 7) separação genérica (usada nas Implantações, pelo status do relatório) */
const emp = [
  { id: "a", status_relatorio: "andamento" },
  { id: "b", status_relatorio: "concluido" },
  { id: "c", status_relatorio: "risco" },
  { id: "d", status_relatorio: "concluido" },
];
const sep = lib.separarPorConclusao(emp, (l) => l.status_relatorio === "concluido");
ok("genérica: ativos em cima na ordem original", sep.ativos.map((x) => x.id).join(",") === "a,c", sep.ativos.map((x) => x.id).join(","));
ok("genérica: concluídos embaixo na ordem original", sep.concluidos.map((x) => x.id).join(",") === "b,d", sep.concluidos.map((x) => x.id).join(","));
ok("genérica: não perde nem duplica itens", sep.ativos.length + sep.concluidos.length === emp.length);

console.log(falhas === 0 ? "\nOrdenação de concluídos: tudo ok." : `\nOrdenação de concluídos: ${falhas} falha(s).`);
process.exit(falhas === 0 ? 0 : 1);
