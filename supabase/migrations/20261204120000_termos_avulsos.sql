create table if not exists public.standalone_terms (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  client_name text not null,
  content text not null,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_name text
);

alter table public.standalone_terms enable row level security;
create policy "Authenticated users manage standalone terms" on public.standalone_terms
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.standalone_terms to authenticated;

create or replace function public.get_standalone_term(_token uuid)
returns table(title text, client_name text, content text, accepted_at timestamptz, accepted_name text)
language sql security definer set search_path = public
as $$ select t.title, t.client_name, t.content, t.accepted_at, t.accepted_name
      from public.standalone_terms t where t.token = _token limit 1 $$;
grant execute on function public.get_standalone_term(uuid) to anon, authenticated;

create or replace function public.accept_standalone_term(_token uuid, _name text)
returns boolean language plpgsql security definer set search_path = public
as $$ begin
  if nullif(trim(_name), '') is null then raise exception 'Informe seu nome'; end if;
  update public.standalone_terms set accepted_at = now(), accepted_name = trim(_name)
    where token = _token and accepted_at is null;
  if not found then raise exception 'Termo não encontrado ou já aceito'; end if;
  return true;
end $$;
grant execute on function public.accept_standalone_term(uuid, text) to anon, authenticated;
