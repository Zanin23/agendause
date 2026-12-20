#!/usr/bin/env node
/* ============================================================================
   Testes da migração 20261220100000_dispensa_pendencias_assinatura.sql num
   PostgreSQL real (PGlite = Postgres em WebAssembly).

   Cenários:
     1. a dispensa marca como dispensadas apenas as etapas concluídas que já
        estavam aguardando assinatura (e não mexe em etapas em aberto);
     2. módulo finalizado aguardando assinatura também é dispensado;
     3. o relatório público (get_schedule_by_token) passa a mostrar
        signature_dismissed_at e o campo notes (observação da tarefa);
     4. etapa concluída DEPOIS da dispensa continua sendo pendência de assinatura
        (o fluxo não é desligado);
     5. etapa reaberta e concluída de novo volta a exigir assinatura (o trigger
        limpa a dispensa ao trocar de "concluída" para "não concluída" e de volta);
     6. quem não tem permissão de escrita não consegue dispensar;
     7. rodar a migração duas vezes é idempotente.

   Como rodar:
     npm install --no-save @electric-sql/pglite
     node scripts/testes/dispensa-pendencias-assinatura-sql.mjs
   ============================================================================ */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const pglite = await import("@electric-sql/pglite").catch(() => null);
if (!pglite) {
  console.log(
    "PGlite não encontrado. Rode antes:\n  npm install --no-save @electric-sql/pglite\n" +
      "e depois:\n  node scripts/testes/dispensa-pendencias-assinatura-sql.mjs",
  );
  process.exit(0);
}

const ler = (p) => readFileSync(resolve(RAIZ, p), "utf8");
const migracao = ler("supabase/migrations/20261220100000_dispensa_pendencias_assinatura.sql");

const ADMIN = "aaaaaaaa-0000-4000-8000-000000000001";
const EQUIPE = "bbbbbbbb-0000-4000-8000-000000000002";
const SEM_PERMISSAO = "cccccccc-0000-4000-8000-000000000003";
const WORKSPACE = "11111111-1111-1111-1111-111111111111";

const CRONOGRAMA = "22222222-2222-4222-8222-222222222222";
const FASE_1 = "33333333-3333-4333-8333-333333333333";
const FASE_2 = "44444444-4444-4444-8444-444444444444";
const ITEM_PENDENTE = "55555555-5555-4555-8555-555555555555";
const ITEM_ABERTO = "66666666-6666-4666-8666-666666666666";
const ITEM_NOVO = "77777777-7777-4777-8777-777777777777";
const ITEM_REABRE = "88888888-8888-4888-8888-888888888888";
const MODULO_FINALIZADO = "99999999-9999-4999-8999-999999999999";

const SHIM = `
create role anon;
create role authenticated;
create role service_role;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid
$$;

create type public.app_role as enum ('admin', 'member');
create type public.schedule_item_status as enum
  ('pending','in_progress','done','blocked','rescheduled','not_applicable','overdue','validated');
create type public.schedule_modality as enum ('presencial','remoto','hibrido');
create type public.schedule_cadence as enum ('semanal','quinzenal','mensal','customizada');

create table public.workspaces (id uuid primary key, nome text);

create table public.profiles (
  id uuid primary key,
  full_name text,
  active_workspace_id uuid references public.workspaces(id)
);

create table public.workspace_members (
  user_id uuid not null,
  workspace_id uuid not null,
  primary key (user_id, workspace_id)
);

create table public.user_roles (
  user_id uuid not null,
  role public.app_role not null,
  screen_permissions jsonb default '[]'::jsonb,
  schedule_permissions jsonb default '{}'::jsonb
);

create table public.implementation_schedules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid,
  client_name text not null,
  client_email text,
  kind text default 'implantacao',
  title text,
  subject text,
  client_observation text,
  start_date date not null,
  cadence public.schedule_cadence default 'semanal',
  modality public.schedule_modality default 'remoto',
  use_team text[] default '{}',
  status text not null default 'draft',
  observations text,
  delay_reason text,
  public_token text unique default replace(gen_random_uuid()::text, '-', ''),
  accepted_at timestamptz,
  accepted_by text,
  accepted_ip text,
  paused_at date,
  pause_reason text,
  workspace_id uuid references public.workspaces(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.schedule_phases (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.implementation_schedules(id) on delete cascade,
  workspace_id uuid,
  position int not null default 0,
  title text not null,
  description text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  phase_id uuid not null references public.schedule_phases(id) on delete cascade,
  workspace_id uuid,
  position int not null default 0,
  title text not null,
  description text,
  planned_date date,
  done_date date,
  status public.schedule_item_status not null default 'pending',
  assignee text,
  notes text,
  delay_reason text,
  training_id uuid,
  validated_at timestamptz,
  validated_by text,
  cancelled_at timestamptz,
  cancelled_by text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.schedule_modules (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.implementation_schedules(id) on delete cascade,
  position int not null default 0,
  title text not null,
  description text,
  planned_start_date date,
  planned_end_date date,
  actual_end_date date,
  delay_reason text,
  validated_at timestamptz,
  validated_by text,
  cancelled_at timestamptz,
  cancelled_by text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.schedule_module_phases (
  module_id uuid not null references public.schedule_modules(id) on delete cascade,
  phase_id uuid not null references public.schedule_phases(id) on delete cascade,
  position int not null default 0,
  primary key (module_id, phase_id)
);

create table public.schedule_signatures (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.implementation_schedules(id) on delete cascade,
  workspace_id uuid,
  kind text not null,
  ref_id uuid,
  signer_name text not null,
  signer_email text,
  signature text not null,
  signed_at timestamptz not null default now(),
  ip text,
  created_at timestamptz not null default now()
);

create table public.trainings (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  client text,
  workspace_id uuid,
  scheduled_at timestamptz,
  status text default 'agendado',
  visit_type text default 'presencial',
  approval_status text
);

-- Funções de apoio (como em produção).
create or replace function public.current_workspace() returns uuid
language sql stable security definer set search_path = public as $$
  select active_workspace_id from public.profiles where id = auth.uid()
$$;

create or replace function public.is_workspace_member(_workspace_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members where user_id = auth.uid() and workspace_id = _workspace_id)
$$;

create or replace function public.has_role(_user_id uuid, _role public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.has_screen_permission(_user_id uuid, _screen text, _action text default 'read')
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from public.user_roles where user_id = _user_id and role = 'admin') then
    return true;
  end if;
  return exists (
    select 1 from public.user_roles
     where user_id = _user_id
       and screen_permissions @> jsonb_build_array(jsonb_build_object('screen', _screen, 'actions', jsonb_build_array(_action)))
  );
end;
$$;

create or replace function public.has_schedule_permission(_user_id uuid, _schedule_id uuid, _action text default 'read')
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  _perm text;
begin
  if exists (select 1 from public.user_roles where user_id = _user_id and role = 'admin') then
    return true;
  end if;
  select schedule_permissions->>(_schedule_id::text) into _perm
    from public.user_roles where user_id = _user_id;
  if _perm is null then
    return public.has_screen_permission(_user_id, 'schedules', _action);
  end if;
  if _action = 'read' then
    return _perm in ('read', 'write');
  elsif _action = 'write' then
    return _perm = 'write';
  end if;
  return false;
end;
$$;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.implementation_schedules to authenticated;
grant select, insert, update, delete on public.schedule_phases to authenticated;
grant select, insert, update, delete on public.schedule_items to authenticated;
grant select, insert, update, delete on public.schedule_modules to authenticated;
grant select, insert, update, delete on public.schedule_module_phases to authenticated;
grant select on public.user_roles to authenticated;
grant select on public.profiles to authenticated;
`;

const DADOS = `
insert into public.workspaces (id, nome) values ('${WORKSPACE}', 'Use Sistemas');
insert into public.workspace_members (user_id, workspace_id) values
  ('${ADMIN}', '${WORKSPACE}'),
  ('${EQUIPE}', '${WORKSPACE}'),
  ('${SEM_PERMISSAO}', '${WORKSPACE}');
insert into public.profiles (id, full_name, active_workspace_id) values
  ('${ADMIN}', 'Ana Admin', '${WORKSPACE}'),
  ('${EQUIPE}', 'Bruno Equipe', '${WORKSPACE}'),
  ('${SEM_PERMISSAO}', 'Carla Sem Permissão', '${WORKSPACE}');
insert into public.user_roles (user_id, role, schedule_permissions) values
  ('${ADMIN}', 'admin', '{}'::jsonb),
  ('${EQUIPE}', 'member', jsonb_build_object('${CRONOGRAMA}', 'write')),
  ('${SEM_PERMISSAO}', 'member', '{}'::jsonb);

insert into public.implementation_schedules (id, owner_id, client_name, start_date, status, workspace_id, public_token)
values ('${CRONOGRAMA}', '${ADMIN}', 'Moderat', current_date, 'active', '${WORKSPACE}', 'token-teste-dispensa');

insert into public.schedule_phases (id, schedule_id, workspace_id, position, title) values
  ('${FASE_1}', '${CRONOGRAMA}', '${WORKSPACE}', 0, 'Cadastros básicos'),
  ('${FASE_2}', '${CRONOGRAMA}', '${WORKSPACE}', 1, 'Produtos & Estoque');

insert into public.schedule_items (id, phase_id, workspace_id, position, title, planned_date, status, notes) values
  ('${ITEM_PENDENTE}', '${FASE_1}', '${WORKSPACE}', 0, 'Importar clientes', current_date, 'done', 'Observação da tarefa de clientes'),
  ('${ITEM_ABERTO}', '${FASE_1}', '${WORKSPACE}', 1, 'Importar fornecedores', current_date, 'pending', null),
  ('${ITEM_REABRE}', '${FASE_2}', '${WORKSPACE}', 0, 'Conferir saldos', current_date, 'done', null);

insert into public.schedule_modules (id, schedule_id, position, title, planned_start_date, planned_end_date) values
  ('${MODULO_FINALIZADO}', '${CRONOGRAMA}', 0, 'Estoque e comercial', current_date - 10, current_date + 10);
-- Módulo finalizado: só a FASE_2, cuja única etapa já está concluída.
insert into public.schedule_module_phases (module_id, phase_id, position) values
  ('${MODULO_FINALIZADO}', '${FASE_2}', 0);
`;

const db = new pglite.PGlite();
let falhas = 0;
const conferir = (titulo, ok, extra = "") => {
  console.log(`${ok ? "  ok  " : "  FALHA"} ${titulo}${extra ? ` — ${extra}` : ""}`);
  if (!ok) falhas++;
};

async function como(usuario, sql, params = [], { persistir = false, papel = "authenticated" } = {}) {
  await db.exec("begin");
  try {
    if (usuario) {
      await db.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: usuario, role: papel }),
      ]);
    }
    await db.exec(`set local role ${papel}`);
    const res = await db.query(sql, params);
    await db.exec(persistir ? "commit" : "rollback");
    return res;
  } catch (erro) {
    await db.exec("rollback");
    throw erro;
  }
}
const anonimo = (sql, params = [], opts = {}) => como(null, sql, params, { papel: "anon", ...opts });

await db.exec(SHIM);
await db.exec(DADOS);

/* ---------- 1) publica a migração (2x: idempotente) ---------- */
await db.exec(migracao);
await db.exec(migracao);
console.log("· migração da dispensa de pendências: publicada (2x, idempotente)\n");
conferir(
  "a migração avisa o PostgREST para recarregar o schema (NOTIFY pgrst)",
  /\bnotify\s+pgrst\b/i.test(migracao),
);

/* ---------- 2) dispensa as pendências existentes ---------- */
const res = await como(
  EQUIPE,
  "select public.dismiss_schedule_signature_pending($1) as r",
  [CRONOGRAMA],
  { persistir: true },
);
const r = res.rows[0].r;
conferir("equipe com permissão dispensa as pendências", r?.ok === true, JSON.stringify(r));
conferir(
  "dispensou as 2 etapas concluídas e o módulo finalizado",
  r.items === 2 && r.modules === 1 && r.total === 3,
  `itens: ${r.items} · módulos: ${r.modules}`,
);

const marcados = await db.query(
  "select id, signature_dismissed_at from public.schedule_items where id = any($1::uuid[]) order by title",
  [[ITEM_PENDENTE, ITEM_ABERTO, ITEM_REABRE]],
);
const porId = Object.fromEntries(marcados.rows.map((row) => [row.id, row.signature_dismissed_at]));
conferir(
  "as etapas concluídas ficaram marcadas com signature_dismissed_at",
  Boolean(porId[ITEM_PENDENTE]) && Boolean(porId[ITEM_REABRE]),
);
conferir("a etapa em aberto NÃO foi marcada", porId[ITEM_ABERTO] === null, String(porId[ITEM_ABERTO]));
conferir(
  "a dispensa não inventa assinatura nenhuma (validated_at continua vazio)",
  (await db.query("select count(*)::int as n from public.schedule_items where validated_at is not null")).rows[0].n === 0,
);
const mod = await db.query(
  "select signature_dismissed_at from public.schedule_modules where id = $1",
  [MODULO_FINALIZADO],
);
conferir("o módulo finalizado ficou marcado com signature_dismissed_at", Boolean(mod.rows[0].signature_dismissed_at));

/* ---------- 3) relatório público expõe o campo e a observação ---------- */
const pub = await anonimo("select public.get_schedule_by_token('token-teste-dispensa') as d");
const dados = pub.rows[0].d;
const itemPub = dados.phases.flatMap((p) => p.items).find((it) => it.id === ITEM_PENDENTE);
conferir(
  "get_schedule_by_token mostra signature_dismissed_at da etapa",
  Boolean(itemPub?.signature_dismissed_at),
  JSON.stringify(itemPub?.signature_dismissed_at),
);
conferir(
  "get_schedule_by_token mostra o campo notes (observação da tarefa)",
  itemPub?.notes === "Observação da tarefa de clientes",
  String(itemPub?.notes),
);
const modPub = dados.modules.find((m) => m.id === MODULO_FINALIZADO);
conferir("get_schedule_by_token mostra signature_dismissed_at do módulo", Boolean(modPub?.signature_dismissed_at));

/* ---------- 4) fluxo continua valendo para o que for concluído depois ---------- */
await db.query(
  "insert into public.schedule_items (id, phase_id, workspace_id, position, title, planned_date, status) values ($1, $2, $3, 9, 'Etapa nova concluída depois', current_date, 'done')",
  [ITEM_NOVO, FASE_1, WORKSPACE],
);
const novo = await db.query("select signature_dismissed_at from public.schedule_items where id = $1", [ITEM_NOVO]);
conferir(
  "etapa concluída DEPOIS da dispensa continua sendo pendência de assinatura",
  novo.rows[0].signature_dismissed_at === null,
  String(novo.rows[0].signature_dismissed_at),
);

/* ---------- 5) reabrir e concluir de novo volta a exigir assinatura ---------- */
await db.query("update public.schedule_items set status = 'pending' where id = $1", [ITEM_REABRE]);
const reaberta = await db.query("select signature_dismissed_at from public.schedule_items where id = $1", [ITEM_REABRE]);
conferir("reabrir a etapa limpa a dispensa", reaberta.rows[0].signature_dismissed_at === null);
await db.query("update public.schedule_items set status = 'done' where id = $1", [ITEM_REABRE]);
const reconcluida = await db.query("select signature_dismissed_at from public.schedule_items where id = $1", [ITEM_REABRE]);
conferir(
  "concluir de novo depois de reabrir gera pendência nova (sem dispensa)",
  reconcluida.rows[0].signature_dismissed_at === null,
);

/* ---------- 6) permissão ---------- */
let negado = false;
try {
  await como(SEM_PERMISSAO, "select public.dismiss_schedule_signature_pending($1)", [CRONOGRAMA], { persistir: true });
} catch (erro) {
  negado = /permiss/i.test(String(erro?.message || erro));
}
conferir("usuário sem permissão de escrita não consegue dispensar", negado);

/* ---------- 7) dispensa de novo pega só o que surgiu ---------- */
// A ITEM_PENDENTE foi reaberta? Não: a ITEM_REABRE (reconcluída) e a ITEM_NOVO agora são pendências.
const res2 = await como(
  ADMIN,
  "select public.dismiss_schedule_signature_pending($1) as r",
  [CRONOGRAMA],
  { persistir: true },
);
const r2 = res2.rows[0].r;
conferir(
  "dispensar de novo pega apenas as pendências novas (2 etapas + o módulo que reabriu)",
  r2.items === 2 && r2.modules === 1 && r2.total === 3,
  `itens: ${r2.items} · módulos: ${r2.modules}`,
);

console.log(falhas === 0 ? "\n✔ Todos os testes passaram." : `\n✖ ${falhas} teste(s) falharam.`);
process.exit(falhas === 0 ? 0 : 1);
