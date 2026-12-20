#!/usr/bin/env node
/* ============================================================================
   Testes da migração 20261219130000_links_diretos_assinatura.sql num
   PostgreSQL real (PGlite = Postgres em WebAssembly).

   O que é conferido aqui:
     1. equipe com permissão gera link de uma etapa, de um lote de etapas e de
        um módulo — e o link sai com token e observação;
     2. quem não tem permissão de escrita no cronograma NÃO gera link;
     3. a página pública lê o link pelo token (cliente, etapa(s)/módulo, observação);
     4. uma assinatura valida TODAS as etapas do lote (status 'validated',
        validated_at/by, done_date), grava uma assinatura por etapa com link_id
        e marca o link como assinado;
     5. assinar o mesmo link de novo não duplica nada (idempotente);
     6. link de módulo valida o módulo (validated_at/by) e grava assinatura 'module';
     7. link revogado/expirado recusa a assinatura com motivo;
     8. gerar um link novo para o mesmo alvo revoga o anterior ainda não assinado;
     9. o relatório de implantações (rel_*, view e funções de fechamento) passa a
        contar etapa 'validated' como concluída.

   Como rodar (o PGlite não é dependência do projeto — é só para teste):

     npm install --no-save @electric-sql/pglite
     node scripts/testes/links-assinatura-sql.mjs
   ============================================================================ */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const pglite = await import("@electric-sql/pglite").catch(() => null);
if (!pglite) {
  console.log(
    "PGlite não encontrado. Rode antes:\n  npm install --no-save @electric-sql/pglite\n" +
      "e depois:\n  node scripts/testes/links-assinatura-sql.mjs",
  );
  process.exit(0);
}

const ler = (p) => readFileSync(resolve(RAIZ, p), "utf8");
const migracao = ler("supabase/migrations/20261219130000_links_diretos_assinatura.sql");

const ADMIN = "aaaaaaaa-0000-4000-8000-000000000001";
const EQUIPE = "bbbbbbbb-0000-4000-8000-000000000002";
const SEM_PERMISSAO = "cccccccc-0000-4000-8000-000000000003";
const WORKSPACE = "11111111-1111-1111-1111-111111111111";

const CRONOGRAMA = "22222222-2222-4222-8222-222222222222";
const FASE_1 = "33333333-3333-4333-8333-333333333333";
const FASE_2 = "44444444-4444-4444-8444-444444444444";
const ITEM_A = "55555555-5555-4555-8555-555555555555";
const ITEM_B = "66666666-6666-4666-8666-666666666666";
const ITEM_C = "77777777-7777-4777-8777-777777777777";
const ITEM_D = "88888888-8888-4888-8888-888888888888";
const MODULO = "99999999-9999-4999-8999-999999999999";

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

create table public.trainings (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  client text,
  workspace_id uuid,
  scheduled_at timestamptz,
  status text default 'agendado',
  visit_type text default 'presencial'
);

create table public.documentos (
  id text primary key,
  dados jsonb not null default '{}'::jsonb,
  ordem int default 0,
  atualizado_em timestamptz default now()
);

-- Assinaturas do cronograma (como em produção, antes desta migração).
create table public.schedule_signatures (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.implementation_schedules(id) on delete cascade,
  workspace_id uuid,
  kind text not null check (kind in ('receipt','item','module','cancellation')),
  ref_id uuid,
  signer_name text not null,
  signer_email text,
  signature text not null,
  signed_at timestamptz not null default now(),
  ip text,
  created_at timestamptz not null default now()
);
alter table public.schedule_signatures enable row level security;
create policy schedule_signatures_service on public.schedule_signatures for all to service_role using (true) with check (true);
create policy schedule_signatures_auth on public.schedule_signatures for all to authenticated using (true) with check (true);

-- Funções de apoio copiadas das migrações do repositório.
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

create or replace function public.rel_norm_nome(p_nome text)
returns text language sql immutable as $$
  select btrim(
    regexp_replace(
      translate(lower(coalesce(p_nome, '')),
        'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ',
        'aaaaaaeeeeiiiiooooouuuucnyy'),
      '[^a-z0-9]+', '-', 'g'),
    '-')
$$;

create or replace function public.rel_id_documento(p_nome text)
returns text language plpgsql immutable as $$
declare
  v_chave text;
  v_cru   text;
  v_hash  bigint := 5381;
  v_b36   text := '';
  v_dig   constant text := '0123456789abcdefghijklmnopqrstuvwxyz';
begin
  v_chave := nullif(public.rel_norm_nome(p_nome), '');
  if v_chave is null then v_chave := 'empresa'; end if;
  v_chave := left(v_chave, 28);
  v_cru := lower(btrim(coalesce(p_nome, '')));
  for i in 1 .. char_length(v_cru) loop
    v_hash := (v_hash * 33 + ascii(substr(v_cru, i, 1))) % 4294967296;
  end loop;
  if v_hash = 0 then return 'n' || v_chave || '-0'; end if;
  while v_hash > 0 loop
    v_b36 := substr(v_dig, (v_hash % 36)::int + 1, 1) || v_b36;
    v_hash := v_hash / 36;
  end loop;
  return 'n' || v_chave || '-' || v_b36;
end $$;

create or replace function public.rel_status_visita(p_status text)
returns text language sql immutable as $$
  select case lower(coalesce(p_status, ''))
    when 'concluido'  then 'concluido'
    when 'realizado'  then 'concluido'
    when 'cancelado'  then 'risco'
    else 'pendente'
  end
$$;

create or replace function public.rel_rotulo_visita(p_tipo text)
returns text language sql immutable as $$
  select case lower(coalesce(p_tipo, ''))
    when 'presencial' then 'visita presencial'
    when 'remoto'     then 'treinamento remoto'
    when 'interno'    then 'ajuste interno'
    else coalesce(nullif(p_tipo, ''), 'visita')
  end
$$;

-- Versões ANTIGAS (como em produção antes desta migração): não conheciam 'validated'.
create or replace function public.rel_status_item(p_status text)
returns text language sql immutable as $$
  select case lower(coalesce(p_status, ''))
    when 'done'          then 'concluido'
    when 'in_progress'   then 'andamento'
    when 'blocked'       then 'risco'
    when 'rescheduled'   then 'pendente'
    when 'pending'       then 'pendente'
    else ''
  end
$$;

create or replace function public.rel_cronograma_agenda(p_schedule_id uuid)
returns jsonb language sql stable as $$
  with itens as (
    select
      p.position * 10000 + i.position as ord,
      jsonb_build_object(
        'id',          'tc-' || replace(i.id::text, '-', ''),
        'atividade',   i.title,
        'fase',        coalesce(p.title, ''),
        'data',        coalesce(i.planned_date::text, ''),
        'concluidoEm', coalesce(i.done_date::text, ''),
        'status',      case when i.status = 'done' then 'concluido'
                            else public.rel_status_item(i.status::text) end
      ) as item
    from public.schedule_phases p
    join public.schedule_items i on i.phase_id = p.id
    where p.schedule_id = p_schedule_id
      and i.status <> 'not_applicable'
  )
  select coalesce(jsonb_agg(item order by ord), '[]'::jsonb) from itens
$$;

create or replace function public.rel_sincronizar_agenda(
  p_workspace uuid default null,
  p_forcar_status boolean default false
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_agenda record;
  v_id text;
  v_itens_total int;
  v_itens_done int;
  v_progresso int;
begin
  for v_agenda in
    select s.id, s.client_name, s.workspace_id, s.status
    from public.implementation_schedules s
    where s.kind = 'implantacao'
      and (p_workspace is null or s.workspace_id = p_workspace)
  loop
    v_id := public.rel_id_documento(v_agenda.client_name);
    select count(*), count(*) filter (where i.status = 'done')
      into v_itens_total, v_itens_done
    from public.schedule_phases p
    join public.schedule_items i on i.phase_id = p.id
    where p.schedule_id = v_agenda.id and i.status <> 'not_applicable';
    v_progresso := case when coalesce(v_itens_total, 0) > 0
                        then round(v_itens_done::numeric * 100 / v_itens_total)::int else 0 end;
    insert into public.documentos (id, dados, ordem)
    values (v_id, jsonb_build_object('nome', v_agenda.client_name, 'progresso', v_progresso,
                                     'cronograma', public.rel_cronograma_agenda(v_agenda.id)), 1)
    on conflict (id) do update set dados = excluded.dados, atualizado_em = now();
  end loop;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.rel_sincronizar_agenda(uuid, boolean) from public;
grant execute on function public.rel_sincronizar_agenda(uuid, boolean) to anon, authenticated, service_role;

drop view if exists public.vw_relatorio_implantacoes;
create view public.vw_relatorio_implantacoes with (security_invoker = true) as
with agenda as (
  select distinct on (public.rel_id_documento(s.client_name))
    public.rel_id_documento(s.client_name) as id,
    s.id as schedule_id, s.client_name as nome_agenda, s.workspace_id,
    s.status as agenda_status, s.modality::text as modalidade, s.cadence::text as cadencia,
    s.start_date as inicio, s.use_team as equipe, s.paused_at, s.pause_reason,
    s.updated_at as atualizado_agenda
  from public.implementation_schedules s
  where s.kind = 'implantacao'
  order by public.rel_id_documento(s.client_name), s.start_date desc, s.updated_at desc
),
itens as (
  select a.id,
         count(i.*) as itens_total,
         count(*) filter (where i.status = 'done') as itens_concluidos,
         count(*) filter (where i.status <> 'done') as itens_abertos,
         count(*) filter (where i.status <> 'done' and i.planned_date is not null and i.planned_date < current_date) as itens_atrasados
  from agenda a
  join public.schedule_phases p on p.schedule_id = a.schedule_id
  left join public.schedule_items i on i.phase_id = p.id and i.status <> 'not_applicable'
  group by a.id
)
select coalesce(d.id, a.id) as id,
       coalesce(d.dados ->> 'nome', a.nome_agenda) as nome,
       a.nome_agenda, a.schedule_id, a.workspace_id, a.agenda_status,
       coalesce(i.itens_total, 0) as itens_total,
       coalesce(i.itens_concluidos, 0) as itens_concluidos,
       coalesce(i.itens_abertos, 0) as itens_abertos,
       coalesce(i.itens_atrasados, 0) as itens_atrasados,
       case when a.schedule_id is not null then public.rel_cronograma_agenda(a.schedule_id)
            else coalesce(d.dados -> 'cronograma', '[]'::jsonb) end as cronograma
from public.documentos d
full outer join agenda a on a.id = d.id
left join itens i on i.id = a.id
where coalesce(d.id, a.id) <> '__meta__';
grant select on public.vw_relatorio_implantacoes to anon, authenticated;

create or replace function public.complete_schedule_for_handoff(_schedule_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  select workspace_id into ws from public.implementation_schedules where id = _schedule_id;
  if not public.is_workspace_member(ws) then
    raise exception 'Sem permissão para concluir este cronograma';
  end if;
  update public.schedule_items set status = 'done', done_date = coalesce(done_date, current_date)
   where phase_id in (select id from public.schedule_phases where schedule_id = _schedule_id)
     and status <> 'done';
  update public.implementation_schedules set status = 'completed' where id = _schedule_id;
  return true;
end $$;

create or replace function public.complete_schedule_items_for_training()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if NEW.status = 'concluido' and (OLD.status is distinct from 'concluido') then
    update public.schedule_items set status = 'done', done_date = coalesce(done_date, current_date)
     where training_id = NEW.id and status <> 'done';
  end if;
  return NEW;
end $$;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.implementation_schedules to authenticated;
grant select, insert, update, delete on public.schedule_phases to authenticated;
grant select, insert, update, delete on public.schedule_items to authenticated;
grant select, insert, update, delete on public.schedule_modules to authenticated;
grant select, insert, update, delete on public.schedule_module_phases to authenticated;
grant select, insert, update, delete on public.schedule_signatures to authenticated;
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

insert into public.implementation_schedules (id, owner_id, client_name, start_date, status, workspace_id)
values ('${CRONOGRAMA}', '${ADMIN}', 'Moderat', current_date, 'active', '${WORKSPACE}');

insert into public.schedule_phases (id, schedule_id, workspace_id, position, title) values
  ('${FASE_1}', '${CRONOGRAMA}', '${WORKSPACE}', 0, 'Cadastros básicos'),
  ('${FASE_2}', '${CRONOGRAMA}', '${WORKSPACE}', 1, 'Produtos & Estoque');

insert into public.schedule_items (id, phase_id, workspace_id, position, title, planned_date, status) values
  ('${ITEM_A}', '${FASE_1}', '${WORKSPACE}', 0, 'Importar clientes', current_date, 'done'),
  ('${ITEM_B}', '${FASE_1}', '${WORKSPACE}', 1, 'Importar fornecedores', current_date, 'done'),
  ('${ITEM_C}', '${FASE_2}', '${WORKSPACE}', 0, 'Importar produtos', current_date, 'done'),
  ('${ITEM_D}', '${FASE_2}', '${WORKSPACE}', 1, 'Conferir saldos', current_date, 'pending');

insert into public.schedule_modules (id, schedule_id, position, title, planned_start_date, planned_end_date) values
  ('${MODULO}', '${CRONOGRAMA}', 0, 'Estoque e comercial', current_date - 10, current_date + 10);
insert into public.schedule_module_phases (module_id, phase_id, position) values
  ('${MODULO}', '${FASE_1}', 0),
  ('${MODULO}', '${FASE_2}', 1);
`;

const db = new pglite.PGlite();
let falhas = 0;
const conferir = (titulo, ok, extra = "") => {
  console.log(`${ok ? "  ok  " : "  FALHA"} ${titulo}${extra ? ` — ${extra}` : ""}`);
  if (!ok) falhas++;
};

/** Roda o SQL como um usuário do app (RLS ligado de verdade). */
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
console.log("· schema de apoio + versões antigas das funções: publicados\n");

/* ---------- 1) antes da migração: etapa validada "volta" para pendente ---------- */
// A e B já concluídas; C ("done") será assinada junto — o relatório só enxerga
// A e B como concluídas.
await db.exec(`update public.schedule_items set status = 'validated', validated_at = now(), validated_by = 'Cliente' where id = '${ITEM_A}'`);
const progressoAntes = await db.query(
  "select itens_total, itens_concluidos, itens_abertos from public.vw_relatorio_implantacoes where schedule_id = $1",
  [CRONOGRAMA],
);
conferir(
  "antes da migração: etapa validada conta como aberta (bug corrigido aqui)",
  progressoAntes.rows[0].itens_concluidos === 2 && progressoAntes.rows[0].itens_abertos === 2,
  `concluídas: ${progressoAntes.rows[0].itens_concluidos} / abertas: ${progressoAntes.rows[0].itens_abertos}`,
);
const statusAntes = await db.query("select public.rel_status_item('validated') as s");
conferir("antes da migração: rel_status_item('validated') vinha vazio", statusAntes.rows[0].s === "");
const cronAntes = await db.query("select public.rel_cronograma_agenda($1) as c", [CRONOGRAMA]);
const itemValidadoAntes = (cronAntes.rows[0].c || []).find((c) => c.atividade === "Importar clientes");
conferir("antes da migração: no cronograma publicado a etapa validada ficava sem status", itemValidadoAntes?.status === "", JSON.stringify(itemValidadoAntes?.status));
await db.exec(`update public.schedule_items set status = 'done', validated_at = null, validated_by = null where id = '${ITEM_A}'`);

/* ---------- 2) publica a migração ---------- */
await db.exec(migracao);
console.log("\n· migração dos links diretos de assinatura: publicada\n");
const temNotificar = /\bnotify\s+pgrst\b/i.test(migracao);
conferir("a migração avisa o PostgREST para recarregar o schema (NOTIFY pgrst)", temNotificar);

/* ---------- 3) gerar links ---------- */
const rpcLink = (usuario, kind, ids, note) =>
  como(
    usuario,
    "select public.create_schedule_signature_link($1, $2, $3::uuid[], $4) as r",
    [CRONOGRAMA, kind, ids, note],
    { persistir: true },
  ).then((r) => r.rows[0].r);

const linkItem = await rpcLink(EQUIPE, "item", [ITEM_A], "  Etapa concluída — favor confirmar.  ");
conferir("equipe com permissão gera link de etapa", Boolean(linkItem?.token), `token: ${linkItem?.token?.slice(0, 8)}…`);
conferir("o link de 1 etapa sai com tipo 'item'", linkItem?.target_kind === "item", linkItem?.target_kind);
conferir("a observação vai salva no link (sem espaços sobrando)", linkItem?.note === "Etapa concluída — favor confirmar.", linkItem?.note);

let negado = false;
try {
  await rpcLink(SEM_PERMISSAO, "item", [ITEM_A], "sem permissão");
} catch (e) {
  negado = /permiss/i.test(e.message);
}
conferir("quem não tem permissão de escrita NÃO gera link", negado);

const linkLote = await rpcLink(ADMIN, "batch", [ITEM_A, ITEM_B, ITEM_C], "Lote de importações");
conferir("link de lote agrupa 3 etapas", linkLote?.target_kind === "batch" && linkLote?.target_ids?.length === 3, JSON.stringify(linkLote?.target_ids?.length));

const linkLoteUnico = await rpcLink(ADMIN, "batch", [ITEM_D], "Só uma etapa no lote");
conferir("lote com 1 etapa vira link de etapa (item)", linkLoteUnico?.target_kind === "item", linkLoteUnico?.target_kind);
await db.exec(`update public.schedule_signature_links set revoked_at = now() where id = '${linkLoteUnico.id}'`);

const linkModulo = await rpcLink(EQUIPE, "module", [MODULO], "Módulo Estoque finalizado");
conferir("link de módulo aponta para o módulo", linkModulo?.target_kind === "module" && linkModulo?.target_ids?.[0] === MODULO);

/* ---------- 4) página pública lê o link ---------- */
const visaoLote = (await anonimo("select public.get_signature_link_by_token($1) as r", [linkLote.token])).rows[0].r;
conferir("página pública acha o link pelo token", visaoLote?.link?.id === linkLote.id);
conferir("mostra o nome do cliente", visaoLote?.schedule?.client_name === "Moderat", visaoLote?.schedule?.client_name);
conferir("mostra a observação para o cliente", visaoLote?.link?.note === "Lote de importações", visaoLote?.link?.note);
conferir("lista as 3 etapas do lote", visaoLote?.items?.length === 3, `itens: ${visaoLote?.items?.length}`);
conferir(
  "cada etapa vem com fase, data e situação",
  visaoLote?.items?.every((i) => i.title && i.phase_title && i.planned_date && i.status),
);
const visaoModulo = (await anonimo("select public.get_signature_link_by_token($1) as r", [linkModulo.token])).rows[0].r;
conferir("link de módulo traz o módulo e as fases", visaoModulo?.module?.title === "Estoque e comercial" && visaoModulo?.module?.phase_ids?.length === 2);
const visaoInexistente = await anonimo("select public.get_signature_link_by_token('nao-existe') as r");
conferir("token inexistente devolve null", visaoInexistente.rows[0].r === null);

/* ---------- 5) assinatura pelo link ---------- */
const assinar = (token, nome = "Cliente Responsável", email = "cliente@empresa.com", assinatura = "data:image/png;base64,AAA") =>
  anonimo("select public.sign_signature_link($1, $2, $3, $4, $5) as r", [token, nome, email, assinatura, "203.0.113.10"], { persistir: true })
    .then((r) => r.rows[0].r);

const assinaturaLote = await assinar(linkLote.token);
conferir("assinar o lote devolve ok", assinaturaLote?.ok === true);
conferir("uma assinatura valida as 3 etapas do lote", assinaturaLote?.signed_count === 3, `validadas: ${assinaturaLote?.signed_count}`);

const itensDepois = await db.query(
  "select id, status::text as status, validated_at, validated_by, done_date from public.schedule_items where id = any($1::uuid[]) order by position",
  [[ITEM_A, ITEM_B, ITEM_C]],
);
conferir(
  "todas as etapas do lote ficam com status 'validated'",
  itensDepois.rows.every((r) => r.status === "validated"),
  itensDepois.rows.map((r) => r.status).join(", "),
);
conferir(
  "gravou data/hora e nome de quem assinou em cada etapa",
  itensDepois.rows.every((r) => r.validated_at && r.validated_by === "Cliente Responsável"),
);
conferir("a etapa já concluída mantém a data de conclusão", itensDepois.rows.every((r) => Boolean(r.done_date)));

const assinaturasLote = await db.query(
  "select kind, ref_id, signer_name, signer_email, link_id, ip, signature from public.schedule_signatures where link_id = $1 order by ref_id",
  [linkLote.id],
);
conferir("gravou 3 assinaturas (uma por etapa) ligadas ao link", assinaturasLote.rows.length === 3, `linhas: ${assinaturasLote.rows.length}`);
conferir(
  "as assinaturas reaproveitam a estrutura de schedule_signatures",
  assinaturasLote.rows.every(
    (r) => r.kind === "item" && r.signer_name === "Cliente Responsável" && r.signer_email === "cliente@empresa.com" && r.ip === "203.0.113.10" && r.signature === "data:image/png;base64,AAA",
  ),
);

const linkDepois = await db.query("select signed_at, signer_name, signer_email, signature, signature_id, ip from public.schedule_signature_links where id = $1", [linkLote.id]);
conferir(
  "o link fica marcado como assinado, com nome, e-mail, data/hora e imagem",
  Boolean(linkDepois.rows[0].signed_at) && linkDepois.rows[0].signer_name === "Cliente Responsável" && Boolean(linkDepois.rows[0].signature_id),
);

const assinarDenovo = await assinar(linkLote.token, "Outra Pessoa");
conferir("assinar o mesmo link de novo não refaz nada", assinarDenovo?.ok === true && assinarDenovo?.already_signed === true);
const totalAssinaturas = await db.query("select count(*)::int as n from public.schedule_signatures where link_id = $1", [linkLote.id]);
conferir("…e não duplica assinaturas", totalAssinaturas.rows[0].n === 3, `linhas: ${totalAssinaturas.rows[0].n}`);

/* ---------- 6) módulo ---------- */
const assinaturaModulo = await assinar(linkModulo.token, "Diretor", "diretor@empresa.com");
conferir("assinar o módulo devolve ok", assinaturaModulo?.ok === true && assinaturaModulo?.signed_count === 1);
const moduloDepois = await db.query("select validated_at, validated_by from public.schedule_modules where id = $1", [MODULO]);
conferir("o módulo fica validado com data/hora e nome", Boolean(moduloDepois.rows[0].validated_at) && moduloDepois.rows[0].validated_by === "Diretor");
const assinaturaModuloLinha = await db.query("select kind, ref_id, link_id from public.schedule_signatures where link_id = $1", [linkModulo.id]);
conferir("grava assinatura de módulo ligada ao link", assinaturaModuloLinha.rows.length === 1 && assinaturaModuloLinha.rows[0].kind === "module");

/* ---------- 7) link revogado e link expirado ---------- */
await db.exec(`update public.schedule_signature_links set revoked_at = now() where id = '${linkItem.id}'`);
const assinarRevogado = await assinar(linkItem.token);
conferir("link revogado recusa a assinatura", assinarRevogado?.ok === false && assinarRevogado?.reason === "revoked", JSON.stringify(assinarRevogado));

const linkExpira = await rpcLink(ADMIN, "item", [ITEM_D], "vai expirar");
await db.exec(`update public.schedule_signature_links set expires_at = now() - interval '1 day' where id = '${linkExpira.id}'`);
const assinarExpirado = await assinar(linkExpira.token);
conferir("link expirado recusa a assinatura", assinarExpirado?.ok === false && assinarExpirado?.reason === "expired", JSON.stringify(assinarExpirado));

/* ---------- 8) gerar de novo revoga o anterior ainda não assinado ---------- */
const linkAntigo = await rpcLink(ADMIN, "item", [ITEM_D], "primeira observação");
const linkNovo = await rpcLink(ADMIN, "item", [ITEM_D], "observação corrigida");
const revogados = await db.query(
  "select id, revoked_at from public.schedule_signature_links where id = any($1::uuid[]) order by created_at",
  [[linkAntigo.id, linkNovo.id]],
);
conferir(
  "gerar outro link para a mesma etapa revoga o anterior não assinado",
  revogados.rows.find((r) => r.id === linkAntigo.id)?.revoked_at != null &&
    revogados.rows.find((r) => r.id === linkNovo.id)?.revoked_at == null,
);

/* ---------- 9) assinatura sem dados obrigatórios ---------- */
const semAssinatura = await anonimo("select public.sign_signature_link($1, $2, $3, $4, $5) as r", [linkNovo.token, "Alguém", "a@b.com", "", ""]);
conferir("assinar sem desenhar a assinatura é recusado", semAssinatura.rows[0].r?.ok === false && semAssinatura.rows[0].r?.reason === "signature_required");
const semNome = await anonimo("select public.sign_signature_link($1, $2, $3, $4, $5) as r", [linkNovo.token, "   ", "a@b.com", "data:image/png;base64,AAA", ""]);
conferir("assinar sem nome é recusado", semNome.rows[0].r?.ok === false && semNome.rows[0].r?.reason === "name_required");

/* ---------- 10) página pública não consegue mexer na tabela direto ---------- */
let anonEscreveu = false;
try {
  await anonimo("insert into public.schedule_signature_links (schedule_id, target_kind, target_ids) values ($1, 'item', array[$2]::uuid[])", [CRONOGRAMA, ITEM_D], { persistir: true });
  anonEscreveu = true;
} catch {
  anonEscreveu = false;
}
conferir("anônimo não grava direto na tabela de links (só via RPC)", !anonEscreveu);

const semPermLeitura = await como(SEM_PERMISSAO, "select count(*)::int as n from public.schedule_signature_links");
conferir("usuário sem permissão não enxerga os links do cronograma", semPermLeitura.rows[0].n === 0, `linhas: ${semPermLeitura.rows[0].n}`);
const comPermLeitura = await como(EQUIPE, "select count(*)::int as n from public.schedule_signature_links");
conferir("quem tem permissão no cronograma enxerga os links", comPermLeitura.rows[0].n >= 3, `linhas: ${comPermLeitura.rows[0].n}`);

/* ---------- 11) relatórios contam etapa validada como concluída ---------- */
const statusDepois = await db.query("select public.rel_status_item('validated') as s");
conferir("depois da migração: rel_status_item('validated') = 'concluido'", statusDepois.rows[0].s === "concluido", statusDepois.rows[0].s);

await db.exec("select public.rel_sincronizar_agenda()");
const visao = await db.query(
  "select itens_total, itens_concluidos, itens_abertos, cronograma from public.vw_relatorio_implantacoes where schedule_id = $1",
  [CRONOGRAMA],
);
conferir(
  "a view do relatório conta as 3 etapas validadas como concluídas",
  visao.rows[0].itens_concluidos === 3 && visao.rows[0].itens_abertos === 1,
  `concluídas: ${visao.rows[0].itens_concluidos} / abertas: ${visao.rows[0].itens_abertos} / total: ${visao.rows[0].itens_total}`,
);
const statusNoCronograma = (visao.rows[0].cronograma || []).filter((c) => c.status === "concluido").map((c) => c.atividade);
conferir(
  "no cronograma publicado, as etapas validadas aparecem como 'concluido'",
  statusNoCronograma.includes("Importar clientes") && statusNoCronograma.includes("Importar produtos"),
  statusNoCronograma.join(", "),
);
const doc = await db.query("select dados from public.documentos where id = public.rel_id_documento('Moderat')");
conferir("o relatório sincronizado mostra o progresso com as validadas", doc.rows[0]?.dados?.progresso === 75, `progresso: ${doc.rows[0]?.dados?.progresso}`);

/* ---------- 12) fechamento do cronograma não "desvalida" etapa assinada ---------- */
await como(ADMIN, "select public.complete_schedule_for_handoff($1)", [CRONOGRAMA], { persistir: true });
const itemD = await db.query("select status::text as status from public.schedule_items where id = $1", [ITEM_D]);
conferir("concluir o cronograma fecha a etapa em aberto", itemD.rows[0].status === "done", itemD.rows[0].status);
const itemA = await db.query("select status::text as status from public.schedule_items where id = $1", [ITEM_A]);
conferir("…e não mexe na etapa já validada por assinatura", itemA.rows[0].status === "validated", itemA.rows[0].status);

/* ---------- 13) atraso ignora "Em andamento" (migração 20261220090000) ---------- */
const migracaoAtraso = ler("supabase/migrations/20261220090000_atraso_ignora_em_andamento.sql");
await db.exec(migracaoAtraso);
await db.exec(migracaoAtraso); // idempotente
console.log("\n· migração do atraso que ignora 'Em andamento': publicada (2x, idempotente)\n");

const CRONO_EM_ANDAMENTO = "abababab-1111-4111-8111-abababababab";
const FASE_EA = "cdcdcdcd-2222-4222-8222-cdcdcdcdcdcd";
const ITEM_EA = "efefefef-3333-4333-8333-efefefefefef";
const ITEM_EA_PENDENTE = "fafafafa-4444-4444-8444-fafafafafafa";
await db.exec(`
insert into public.implementation_schedules (id, owner_id, client_name, start_date, status, workspace_id)
values ('${CRONO_EM_ANDAMENTO}', '${ADMIN}', 'Cliente Em Andamento', current_date - 30, 'active', '${WORKSPACE}');
insert into public.schedule_phases (id, schedule_id, workspace_id, position, title)
values ('${FASE_EA}', '${CRONO_EM_ANDAMENTO}', '${WORKSPACE}', 0, 'Cadastros básicos');
insert into public.schedule_items (id, phase_id, workspace_id, position, title, planned_date, status) values
  ('${ITEM_EA}', '${FASE_EA}', '${WORKSPACE}', 0, 'Em andamento vencida', current_date - 5, 'in_progress'),
  ('${ITEM_EA_PENDENTE}', '${FASE_EA}', '${WORKSPACE}', 1, 'Pendente vencida', current_date - 5, 'pending');
`);
await db.exec("select public.rel_sincronizar_agenda()");

const visaoEA = await db.query(
  "select itens_total, itens_concluidos, itens_abertos, itens_atrasados, status_text from public.vw_relatorio_implantacoes where schedule_id = $1",
  [CRONO_EM_ANDAMENTO],
);
conferir(
  "etapa 'in_progress' vencida NÃO conta como atrasada na view do relatório",
  visaoEA.rows[0].itens_atrasados === 1,
  `atrasados: ${visaoEA.rows[0].itens_atrasados} (esperado só a pendente)`,
);
conferir(
  "o texto do relatório não chama a etapa em andamento de atrasada",
  /1 atrasado\(s\)/.test(visaoEA.rows[0].status_text || ""),
  visaoEA.rows[0].status_text,
);
const docEA = await db.query("select dados from public.documentos where id = public.rel_id_documento('Cliente Em Andamento')");
conferir(
  "o relatório sincronizado também só conta a pendente como atrasada",
  /1 atrasado\(s\)/.test(docEA.rows[0]?.dados?.statusText || ""),
  docEA.rows[0]?.dados?.statusText,
);

// E quando só há etapa em andamento vencida, nada de "atrasado(s)"
await db.exec(`update public.schedule_items set status = 'done' where id = '${ITEM_EA_PENDENTE}'`);
// p_forcar_status = true: a agenda é dona do texto/status do relatório
await db.exec("select public.rel_sincronizar_agenda(null, true)");
const visaoSoAndamento = await db.query(
  "select itens_atrasados, status_text from public.vw_relatorio_implantacoes where schedule_id = $1",
  [CRONO_EM_ANDAMENTO],
);
conferir(
  "só com etapa em andamento vencida: itens_atrasados = 0 e sem 'atrasado(s)' no texto",
  visaoSoAndamento.rows[0].itens_atrasados === 0 && !/atrasado/.test(visaoSoAndamento.rows[0].status_text || ""),
  `atrasados: ${visaoSoAndamento.rows[0].itens_atrasados} · texto: ${visaoSoAndamento.rows[0].status_text}`,
);

console.log(falhas === 0 ? "\n✔ Todos os testes passaram." : `\n✖ ${falhas} teste(s) falharam.`);
process.exit(falhas === 0 ? 0 : 1);
