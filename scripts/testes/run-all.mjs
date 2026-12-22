/* Roda, em sequência, todos os testes ligados no package.json (scripts test:*).
   Uso: npm test
   Para de rodar no primeiro que falhar e sai com o código dele. */
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const testes = Object.keys(pkg.scripts).filter((nome) => nome.startsWith("test:"));

if (testes.length === 0) {
  console.error("Nenhum script test:* encontrado no package.json.");
  process.exit(1);
}

for (const nome of testes) {
  console.log(`\n=== ${nome} ===`);
  const resultado = spawnSync("npm", ["run", "--silent", nome], { stdio: "inherit" });
  if (resultado.status !== 0) {
    console.error(`\nFalhou: ${nome}`);
    process.exit(resultado.status ?? 1);
  }
}

console.log(`\nTodos os ${testes.length} testes passaram.`);
