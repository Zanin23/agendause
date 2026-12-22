# TreinaCheck (agendause)

Plataforma operacional de agenda de treinamentos e cronogramas de implantação:
agendamento, etapas/módulos, assinatura e validação pelo cliente via links
públicos por token, levantamento comercial, clientes, cobrança e relatórios.

Produção: https://agendause.vercel.app

## Stack

- React 18 + TypeScript + Vite + Tailwind/shadcn (Radix)
- React Query
- Supabase (Postgres + Auth + Edge Functions), com RLS
- Deploy na Vercel

## Rodando localmente

Pré-requisitos: Node 22+ e npm (o gerenciador oficial do projeto é o npm;
o lockfile é o `package-lock.json`).

```bash
npm ci
cp .env.example .env   # preencha com os valores do seu projeto Supabase
npm run dev
```

## Comandos

| Comando             | O que faz                                              |
| ------------------- | ------------------------------------------------------ |
| `npm run dev`       | Sobe o ambiente de desenvolvimento                     |
| `npm run build`     | Build de produção                                      |
| `npm run typecheck` | Checagem de tipos (`tsc -b --noEmit`)                  |
| `npm test`          | Roda todos os testes `test:*` do `package.json`        |
| `npm run lint`      | ESLint                                                 |

Os testes em `scripts/testes/` cobrem regras de negócio (prazos, cascata de
datas, dispensa de pendências, ordenação) e cenários SQL. Nem todos estão
ligados no `package.json` — os que estão rodam no CI a cada push/PR.

## Estrutura

- `src/` — aplicação (páginas, componentes e regras em `src/lib/`)
- `supabase/` — migrations e Edge Functions
- `docs/` — documentação operacional (login, permissões, bases de dados…)
- `roadmap.md` — próximos passos do produto

## CI

O workflow `.github/workflows/ci.yml` roda typecheck, testes e build a cada
push na `main` e em todo pull request.
