-- ============================================================================
-- Links diretos de assinatura do cronograma
-- ----------------------------------------------------------------------------
-- Permite gerar um link público (WhatsApp/e-mail) para o cliente assinar:
--   · uma etapa                (target_kind = 'item')
--   · várias etapas (lote)     (target_kind = 'batch')
--   · um módulo inteiro        (target_kind = 'module')
--
-- Cada link guarda a "Observação para o cliente" digitada pela equipe, que
-- aparece em destaque acima do campo de assinatura. Ao assinar:
--   · etapas  -> status 'validated', validated_at/by, done_date preenchido
--   · módulo  -> schedule_modules.validated_at/by
--   · assinatura reaproveita a estrutura de schedule_signatures (um registro
--     por etapa/módulo, com link_id apontando para o link usado).
--
-- Também corrige os relatórios (SQL) para contarem etapa 'validated' como
-- concluída — antes, assinar uma etapa a fazia "voltar" para pendente no
-- relatório de implantações e nos totais.
--
-- Idempotente: pode rodar quantas vezes quiser.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Tabela dos links
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schedule_signature_links (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id     uuid NOT NULL REFERENCES public.implementation_schedules(id) ON DELETE CASCADE,
  workspace_id    uuid NULL,
  token           text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  target_kind     text NOT NULL CHECK (target_kind IN ('item', 'batch', 'module')),
  target_ids      uuid[] NOT NULL DEFAULT '{}'::uuid[],
  note            text NULL,
  created_by      uuid NULL,
  created_by_name text NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NULL,
  revoked_at      timestamptz NULL,
  signed_at       timestamptz NULL,
  signer_name     text NULL,
  signer_email    text NULL,
  signature       text NULL,
  signature_id    uuid NULL,
  ip              text NULL
);

CREATE INDEX IF NOT EXISTS idx_schedule_signature_links_schedule
  ON public.schedule_signature_links(schedule_id);
CREATE INDEX IF NOT EXISTS idx_schedule_signature_links_target
  ON public.schedule_signature_links USING gin(target_ids);

COMMENT ON TABLE public.schedule_signature_links IS
  'Links diretos de assinatura (etapa, lote de etapas ou módulo) com observação para o cliente.';

-- Ligação da assinatura registrada com o link que a originou (opcional: as
-- assinaturas feitas pelo relatório público continuam com link_id nulo).
ALTER TABLE public.schedule_signatures
  ADD COLUMN IF NOT EXISTS link_id uuid NULL REFERENCES public.schedule_signature_links(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_schedule_signatures_link
  ON public.schedule_signatures(link_id);

-- ---------------------------------------------------------------------------
-- 2) RLS: leitura para quem pode ver o cronograma; escrita só via RPC/equipe
-- ---------------------------------------------------------------------------
ALTER TABLE public.schedule_signature_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS schedule_signature_links_service ON public.schedule_signature_links;
CREATE POLICY schedule_signature_links_service
  ON public.schedule_signature_links FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS schedule_signature_links_read ON public.schedule_signature_links;
CREATE POLICY schedule_signature_links_read
  ON public.schedule_signature_links FOR SELECT TO authenticated
  USING (public.has_schedule_permission(auth.uid(), schedule_id, 'read'));

DROP POLICY IF EXISTS schedule_signature_links_write ON public.schedule_signature_links;
CREATE POLICY schedule_signature_links_write
  ON public.schedule_signature_links FOR ALL TO authenticated
  USING (public.has_schedule_permission(auth.uid(), schedule_id, 'write'))
  WITH CHECK (public.has_schedule_permission(auth.uid(), schedule_id, 'write'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedule_signature_links TO authenticated;
GRANT ALL ON public.schedule_signature_links TO service_role;

-- ---------------------------------------------------------------------------
-- 3) Equipe: gerar link (valida permissão de escrita no cronograma)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_schedule_signature_link(
  _schedule_id uuid,
  _target_kind text,
  _target_ids uuid[],
  _note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_ws      uuid;
  v_kind    text := lower(btrim(coalesce(_target_kind, '')));
  v_ids     uuid[];
  v_id      uuid;
  v_token   text;
  v_creator text;
  v_note    text := NULLIF(btrim(coalesce(_note, '')), '');
BEGIN
  IF v_uid IS NULL OR NOT public.has_schedule_permission(v_uid, _schedule_id, 'write') THEN
    RAISE EXCEPTION 'Sem permissão para gerar link de assinatura neste cronograma';
  END IF;

  SELECT workspace_id INTO v_ws
  FROM public.implementation_schedules WHERE id = _schedule_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cronograma não encontrado';
  END IF;

  IF v_kind = 'module' THEN
    IF coalesce(array_length(_target_ids, 1), 0) <> 1 THEN
      RAISE EXCEPTION 'Selecione um módulo para gerar o link';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.schedule_modules
       WHERE id = _target_ids[1] AND schedule_id = _schedule_id AND cancelled_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Módulo não encontrado neste cronograma';
    END IF;
    v_ids := ARRAY[_target_ids[1]];

  ELSIF v_kind IN ('item', 'batch') THEN
    SELECT coalesce(array_agg(DISTINCT it.id), ARRAY[]::uuid[])
      INTO v_ids
      FROM public.schedule_items it
      JOIN public.schedule_phases p ON p.id = it.phase_id
     WHERE p.schedule_id = _schedule_id
       AND it.id = ANY(coalesce(_target_ids, ARRAY[]::uuid[]))
       AND it.status <> 'not_applicable'
       AND it.cancelled_at IS NULL;
    IF coalesce(array_length(v_ids, 1), 0) = 0 THEN
      RAISE EXCEPTION 'Nenhuma etapa válida para assinatura';
    END IF;
    -- ajusta o tipo ao que foi de fato selecionado
    IF array_length(v_ids, 1) = 1 THEN
      v_kind := 'item';
    ELSE
      v_kind := 'batch';
    END IF;

  ELSE
    RAISE EXCEPTION 'Tipo de link inválido';
  END IF;

  SELECT full_name INTO v_creator FROM public.profiles WHERE id = v_uid;

  -- Um link novo para o MESMO alvo substitui os anteriores ainda não assinados
  -- (ex.: a equipe reescreveu a observação e gerou o link de novo). Links já
  -- assinados continuam no histórico.
  UPDATE public.schedule_signature_links
     SET revoked_at = now()
   WHERE schedule_id = _schedule_id
     AND target_kind = v_kind
     AND signed_at IS NULL
     AND revoked_at IS NULL
     AND target_ids @> v_ids
     AND target_ids <@ v_ids;

  v_token := replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.schedule_signature_links
    (schedule_id, workspace_id, token, target_kind, target_ids, note, created_by, created_by_name)
  VALUES
    (_schedule_id, v_ws, v_token, v_kind, v_ids, v_note, v_uid, v_creator)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'id', v_id,
    'token', v_token,
    'target_kind', v_kind,
    'target_ids', to_jsonb(v_ids),
    'note', v_note
  );
END $$;

REVOKE ALL ON FUNCTION public.create_schedule_signature_link(uuid, text, uuid[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_schedule_signature_link(uuid, text, uuid[], text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4) Público: ler o link pelo token (página de assinatura)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_signature_link_by_token(_token text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link     public.schedule_signature_links%ROWTYPE;
  v_schedule public.implementation_schedules%ROWTYPE;
  v_items    jsonb := '[]'::jsonb;
  v_module   jsonb := NULL;
BEGIN
  SELECT * INTO v_link FROM public.schedule_signature_links WHERE token = _token;
  IF v_link.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_schedule FROM public.implementation_schedules WHERE id = v_link.schedule_id;

  IF v_link.target_kind = 'module' THEN
    SELECT jsonb_build_object(
      'id', m.id,
      'title', m.title,
      'description', m.description,
      'planned_start_date', m.planned_start_date,
      'planned_end_date', m.planned_end_date,
      'actual_end_date', m.actual_end_date,
      'validated_at', m.validated_at,
      'validated_by', m.validated_by,
      'cancelled_at', m.cancelled_at,
      'cancelled_by', m.cancelled_by,
      'phase_ids', coalesce((
        SELECT jsonb_agg(mp.phase_id ORDER BY mp.position, p.position, p.id)
        FROM public.schedule_module_phases mp
        JOIN public.schedule_phases p ON p.id = mp.phase_id
        WHERE mp.module_id = m.id AND p.schedule_id = m.schedule_id
      ), '[]'::jsonb)
    )
      INTO v_module
      FROM public.schedule_modules m
     WHERE m.id = v_link.target_ids[1] AND m.schedule_id = v_link.schedule_id;
  ELSE
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', it.id,
      'title', it.title,
      'phase_title', p.title,
      'planned_date', it.planned_date,
      'done_date', it.done_date,
      'status', it.status,
      'validated_at', it.validated_at,
      'validated_by', it.validated_by,
      'cancelled_at', it.cancelled_at,
      'cancelled_by', it.cancelled_by
    ) ORDER BY p.position, it.position, it.id), '[]'::jsonb)
      INTO v_items
      FROM public.schedule_items it
      JOIN public.schedule_phases p ON p.id = it.phase_id
     WHERE p.schedule_id = v_link.schedule_id
       AND it.id = ANY(v_link.target_ids);
  END IF;

  RETURN jsonb_build_object(
    'link', jsonb_build_object(
      'id', v_link.id,
      'token', v_link.token,
      'target_kind', v_link.target_kind,
      'target_ids', to_jsonb(v_link.target_ids),
      'note', v_link.note,
      'created_at', v_link.created_at,
      'created_by_name', v_link.created_by_name,
      'expires_at', v_link.expires_at,
      'revoked_at', v_link.revoked_at,
      'signed_at', v_link.signed_at,
      'signer_name', v_link.signer_name,
      'signer_email', v_link.signer_email,
      'signature', v_link.signature
    ),
    'schedule', jsonb_build_object(
      'id', v_schedule.id,
      'client_name', v_schedule.client_name,
      'kind', v_schedule.kind,
      'title', v_schedule.title,
      'subject', v_schedule.subject,
      'start_date', v_schedule.start_date
    ),
    'items', v_items,
    'module', v_module
  );
END $$;

REVOKE ALL ON FUNCTION public.get_signature_link_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_signature_link_by_token(text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) Público: assinar pelo link (uma assinatura valida todas as etapas do link)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sign_signature_link(
  _token text,
  _name text,
  _email text,
  _signature text,
  _ip text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link      public.schedule_signature_links%ROWTYPE;
  v_name      text := btrim(coalesce(_name, ''));
  v_email     text := NULLIF(btrim(coalesce(_email, '')), '');
  v_ip        text := NULLIF(btrim(coalesce(_ip, '')), '');
  v_now       timestamptz := now();
  v_sig       uuid := NULL;
  v_sig_novo  uuid;
  v_item      uuid;
  v_count     int := 0;
  v_afetadas  int := 0;
BEGIN
  IF coalesce(_signature, '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'signature_required');
  END IF;
  IF v_name = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'name_required');
  END IF;

  SELECT * INTO v_link
  FROM public.schedule_signature_links
  WHERE token = _token
  FOR UPDATE;

  IF v_link.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  IF v_link.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'revoked');
  END IF;
  IF v_link.expires_at IS NOT NULL AND v_link.expires_at < v_now THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;
  IF v_link.signed_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_signed', true,
      'schedule_id', v_link.schedule_id,
      'signed_at', v_link.signed_at,
      'signer_name', v_link.signer_name,
      'signed_count', 0
    );
  END IF;

  IF v_link.target_kind = 'module' THEN
    UPDATE public.schedule_modules
       SET validated_at = v_now,
           validated_by = v_name
     WHERE id = v_link.target_ids[1]
       AND schedule_id = v_link.schedule_id
       AND cancelled_at IS NULL
       AND validated_at IS NULL;
    GET DIAGNOSTICS v_afetadas = ROW_COUNT;

    IF v_afetadas > 0 THEN
      INSERT INTO public.schedule_signatures
        (schedule_id, workspace_id, kind, ref_id, signer_name, signer_email, signature, signed_at, ip, link_id)
      VALUES
        (v_link.schedule_id, v_link.workspace_id, 'module', v_link.target_ids[1], v_name, v_email, _signature, v_now, v_ip, v_link.id)
      RETURNING id INTO v_sig;
      v_count := 1;
    END IF;

  ELSE
    FOR v_item IN
      SELECT it.id
      FROM public.schedule_items it
      JOIN public.schedule_phases p ON p.id = it.phase_id
      WHERE p.schedule_id = v_link.schedule_id
        AND it.id = ANY(v_link.target_ids)
        AND it.cancelled_at IS NULL
        AND it.validated_at IS NULL
        AND it.status <> 'validated'
      ORDER BY p.position, it.position, it.id
    LOOP
      UPDATE public.schedule_items
         SET status = 'validated',
             validated_at = v_now,
             validated_by = v_name,
             done_date = COALESCE(done_date, v_now::date)
       WHERE id = v_item;

      INSERT INTO public.schedule_signatures
        (schedule_id, workspace_id, kind, ref_id, signer_name, signer_email, signature, signed_at, ip, link_id)
      VALUES
        (v_link.schedule_id, v_link.workspace_id, 'item', v_item, v_name, v_email, _signature, v_now, v_ip, v_link.id)
      RETURNING id INTO v_sig_novo;

      IF v_sig IS NULL THEN
        v_sig := v_sig_novo;
      END IF;
      v_count := v_count + 1;
    END LOOP;
  END IF;

  IF v_count = 0 THEN
    -- Tudo o que o link pedia já foi validado (por outro link ou pelo relatório).
    RETURN jsonb_build_object('ok', true, 'already_signed', true, 'signed_count', 0, 'reason', 'already_validated');
  END IF;

  UPDATE public.schedule_signature_links
     SET signed_at = v_now,
         signer_name = v_name,
         signer_email = v_email,
         signature = _signature,
         signature_id = v_sig,
         ip = v_ip
   WHERE id = v_link.id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_signed', false,
    'schedule_id', v_link.schedule_id,
    'signed_count', v_count,
    'signed_at', v_now,
    'target_kind', v_link.target_kind
  );
END $$;

REVOKE ALL ON FUNCTION public.sign_signature_link(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sign_signature_link(text, text, text, text, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6) Relatórios: etapa 'validated' (validada por assinatura) conta como concluída
-- ---------------------------------------------------------------------------

-- 6.1) status de item -> status do relatório
CREATE OR REPLACE FUNCTION public.rel_status_item(p_status text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  select case lower(coalesce(p_status, ''))
    when 'done'          then 'concluido'
    when 'validated'     then 'concluido'
    when 'in_progress'   then 'andamento'
    when 'blocked'       then 'risco'
    when 'rescheduled'   then 'pendente'
    when 'pending'       then 'pendente'
    else ''
  end
$$;

-- 6.2) cronograma no formato do relatório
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
        'visitaData',  case when t.id is not null
                            then to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
                            else '' end,
        'concluidoEm', coalesce(i.done_date::text, ''),
        'responsavel', coalesce(i.assignee, ''),
        'hora',        case when t.id is not null
                            then to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'HH24:MI')
                            else '' end,
        'categoria',   case when t.id is not null then 'visita' else 'etapa' end,
        'status',      case when i.status in ('done', 'validated') then 'concluido'
                            else public.rel_status_item(i.status::text) end,
        'progresso',   null,
        'origem',      'TreinaCheck',
        'atualizado',  to_char(coalesce(i.done_date, i.updated_at::date), 'YYYY-MM-DD')
      ) as item
    from public.schedule_phases p
    join public.schedule_items i on i.phase_id = p.id
    left join public.trainings t on t.id = i.training_id
    where p.schedule_id = p_schedule_id
      and i.status <> 'not_applicable'
  ),
  visitas_soltas as (
    -- visitas/treinamentos do cliente que não estão presos a um item do cronograma
    select
      900000 + row_number() over (order by t.scheduled_at) as ord,
      jsonb_build_object(
        'id',          'tcv-' || replace(t.id::text, '-', ''),
        'atividade',   coalesce(nullif(t.title, ''), 'Visita'),
        'fase',        'Visitas',
        'data',        to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
        'visitaData',  to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
        'concluidoEm', case when t.status in ('concluido', 'realizado')
                            then to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
                            else '' end,
        'responsavel', '',
        'hora',        to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
        'categoria',   'visita',
        'status',      public.rel_status_visita(t.status),
        'progresso',   null,
        'origem',      'TreinaCheck · ' || public.rel_rotulo_visita(t.visit_type),
        'atualizado',  to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
      ) as item
    from public.trainings t
    join public.implementation_schedules s on s.id = p_schedule_id
    where t.client is not null
      and t.workspace_id = s.workspace_id
      and public.rel_norm_nome(t.client) = public.rel_norm_nome(s.client_name)
      and t.status <> 'cancelado'
      and not exists (
        select 1
        from public.schedule_items i
        join public.schedule_phases p on p.id = i.phase_id
        where p.schedule_id = p_schedule_id and i.training_id = t.id
      )
  ),
  tudo as (
    select * from itens union all select * from visitas_soltas
  )
  select coalesce(jsonb_agg(item order by ord), '[]'::jsonb) from tudo
$$;

-- 6.3) sincronização agenda -> relatório
create or replace function public.rel_sincronizar_agenda(
  p_workspace uuid default null,
  p_forcar_status boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agenda        record;
  v_id            text;
  v_existente     jsonb;
  v_cronograma    jsonb;
  v_itens_total   int;
  v_itens_done    int;
  v_itens_atras   int;
  v_progresso     int;
  v_status        text;
  v_status_texto  text;
  v_fases         jsonb := '[]'::jsonb;
  v_fase_rotulos  text[] := array['Cadastros básicos', 'Produtos & Estoque', 'Comercial / Vendas', 'Financeiro & PCP', 'Fiscal / Cloud'];
  v_rotulo        text;
  v_fase          record;
  v_prox          record;
  v_visitas       record;
  v_equipe        text;
  v_patch         jsonb;
  v_novo          jsonb;
  v_ordem         int;
  v_criados       int := 0;
  v_atualizados   int := 0;
begin
  if p_workspace is not null
     and not (coalesce(public.is_workspace_member(p_workspace), false) or public.has_role(auth.uid(), 'admin')) then
    raise exception 'Sem permissão para sincronizar esta base';
  end if;

  -- evita duas abas sincronizando ao mesmo tempo
  perform pg_advisory_xact_lock(hashtext('rel_sincronizar_agenda'));

  select coalesce(max(ordem), 0) into v_ordem
  from public.documentos where id <> '__meta__';

  for v_agenda in
    select s.id, s.client_name, s.workspace_id, s.status, s.modality, s.cadence,
           s.start_date, s.use_team, s.paused_at, s.pause_reason
    from public.implementation_schedules s
    -- cronogramas livres ("outras coisas") NÃO entram no relatório de implantações
    where s.kind = 'implantacao'
      and (p_workspace is null or s.workspace_id = p_workspace)
    order by s.client_name
  loop
    v_id := public.rel_id_documento(v_agenda.client_name);

    -- itens: concluídos (inclui validados por assinatura), total e atrasados
    select count(*),
           count(*) filter (where i.status in ('done', 'validated')),
           count(*) filter (where i.status not in ('done', 'validated')
                              and i.planned_date is not null
                              and i.planned_date < current_date)
      into v_itens_total, v_itens_done, v_itens_atras
    from public.schedule_phases p
    join public.schedule_items i on i.phase_id = p.id
    where p.schedule_id = v_agenda.id
      and i.status <> 'not_applicable';

    v_progresso := case when coalesce(v_itens_total, 0) > 0
                        then round(v_itens_done::numeric * 100 / v_itens_total)::int
                        else 0 end;

    -- situação da empresa: concluída, em risco (parada/bloqueada) ou em andamento
    v_status := case
      -- 'completed' é o "Concluído" que o app grava; 'concluido' era o valor antigo
      when v_agenda.status in ('concluido', 'completed') then 'concluido'
      when v_agenda.status = 'draft' then 'andamento'
      when v_agenda.status in ('paused', 'waiting_client') then 'risco'
      when v_agenda.paused_at is not null then 'risco'
      when exists (
        select 1 from public.schedule_phases p
        join public.schedule_items i on i.phase_id = p.id
        where p.schedule_id = v_agenda.id and i.status = 'blocked'
      ) then 'risco'
      when v_itens_total > 0 and v_itens_done = v_itens_total then 'concluido'
      else 'andamento'
    end;

    -- matriz de fases (as 5 caixas que o relatório mostra)
    v_fases := '[]'::jsonb;
    foreach v_rotulo in array v_fase_rotulos loop
      select count(i.*) as total,
             count(*) filter (where i.status in ('done', 'validated')) as done,
             count(*) filter (where i.status in ('in_progress', 'rescheduled')) as em_curso
        into v_fase
      from public.schedule_phases p
      left join public.schedule_items i on i.phase_id = p.id
      where p.schedule_id = v_agenda.id
        and public.rel_norm_nome(p.title) = public.rel_norm_nome(v_rotulo)
      group by public.rel_norm_nome(p.title)
      limit 1;

      v_fases := v_fases || jsonb_build_array(jsonb_build_array(
        case
          when coalesce(v_fase.total, 0) = 0 then 'na'
          when v_fase.done = v_fase.total then 'done'
          when v_fase.done > 0 or coalesce(v_fase.em_curso, 0) > 0 then 'now'
          else 'pend'
        end,
        case when coalesce(v_fase.total, 0) > 0
             then v_fase.done || '/' || v_fase.total || ' itens'
             else '' end
      ));
    end loop;

    -- próxima visita e resumo das visitas do cliente
    select count(*) as total,
           count(*) filter (where t.status in ('concluido', 'realizado')) as realizadas,
           count(*) filter (where t.status = 'cancelado') as canceladas,
           count(*) filter (where t.status = 'agendado') as agendadas
      into v_visitas
    from public.trainings t
    where t.client is not null
      and t.workspace_id = v_agenda.workspace_id
      and public.rel_norm_nome(t.client) = public.rel_norm_nome(v_agenda.client_name);

    select t.title,
           to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'DD/MM') as dia,
           to_char(t.scheduled_at at time zone 'America/Sao_Paulo', 'HH24:MI') as hora
      into v_prox
    from public.trainings t
    where t.client is not null
      and t.workspace_id = v_agenda.workspace_id
      and public.rel_norm_nome(t.client) = public.rel_norm_nome(v_agenda.client_name)
      and t.status = 'agendado'
      and t.scheduled_at >= now()
    order by t.scheduled_at
    limit 1;

    v_equipe := case
      when v_agenda.use_team is null or cardinality(v_agenda.use_team) = 0 then ''
      else ' · resp.: ' || array_to_string(v_agenda.use_team, ', ')
    end;

    v_status_texto := concat(
      coalesce(v_itens_done, 0), ' de ', coalesce(v_itens_total, 0), ' itens concluídos',
      case when coalesce(v_itens_atras, 0) > 0 then ' · ' || v_itens_atras || ' atrasado(s)' else '' end,
      case when v_prox.dia is not null then ' · próxima visita ' || v_prox.dia || ' ' || v_prox.hora else '' end,
      case when v_agenda.paused_at is not null then ' · cronograma pausado' else '' end,
      v_equipe
    );

    v_cronograma := public.rel_cronograma_agenda(v_agenda.id);

    -- o que vai ser atualizado em quem já existe
    v_patch := jsonb_build_object(
      'nome',        v_agenda.client_name,
      'cronograma',  v_cronograma,
      'atualizado',  to_char(current_date, 'YYYY-MM-DD')
    ) || case when p_forcar_status then jsonb_build_object(
      'status',     v_status,
      'progresso',  v_progresso,
      'statusText', v_status_texto
    ) else '{}'::jsonb end;

    select dados into v_existente
    from public.documentos where id = v_id;

    if v_existente is null then
      -- empresa nova no relatório: nasce com o que a agenda já sabe
      v_novo := jsonb_build_object(
        'id',         v_id,
        'nome',       v_agenda.client_name,
        'tipo',       'Nova implantação',
        'status',     v_status,
        'progresso',  v_progresso,
        'statusText', v_status_texto,
        'feito',      '[]'::jsonb,
        'falta',      '[]'::jsonb,
        'grupo',      '[]'::jsonb,
        'fases',      v_fases,
        'observacao', coalesce(v_agenda.pause_reason, ''),
        'atualizado', to_char(current_date, 'YYYY-MM-DD'),
        'historico',  jsonb_build_array(jsonb_build_object(
          'data', to_char(current_date, 'YYYY-MM-DD'),
          'progresso', v_progresso,
          'status', v_status,
          'texto', 'Empresa criada a partir do cronograma do TreinaCheck'
        )),
        'cronograma', v_cronograma
      );

      v_ordem := v_ordem + 1;
      insert into public.documentos (id, dados, ordem)
      values (v_id, v_novo, v_ordem);
      v_criados := v_criados + 1;
    else
      update public.documentos
         set dados = v_existente || v_patch
       where id = v_id;
      v_atualizados := v_atualizados + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'criados', v_criados,
    'atualizados', v_atualizados,
    'em', now()
  );
end $$;

revoke all on function public.rel_sincronizar_agenda(uuid, boolean) from public;
grant execute on function public.rel_sincronizar_agenda(uuid, boolean) to anon, authenticated, service_role;

-- 6.4) view da tela Implantações
drop view if exists public.vw_relatorio_implantacoes;

create view public.vw_relatorio_implantacoes
with (security_invoker = true) as
with agenda as (
  select distinct on (public.rel_id_documento(s.client_name))
    public.rel_id_documento(s.client_name) as id,
    s.id            as schedule_id,
    s.client_name   as nome_agenda,
    s.workspace_id,
    s.status        as agenda_status,
    s.modality::text as modalidade,
    s.cadence::text  as cadencia,
    s.start_date    as inicio,
    s.use_team      as equipe,
    s.paused_at,
    s.pause_reason,
    s.updated_at    as atualizado_agenda
  from public.implementation_schedules s
  where s.kind = 'implantacao'   -- cronograma livre fica fora da carteira do relatório
  order by public.rel_id_documento(s.client_name), s.start_date desc, s.updated_at desc
),
itens as (
  select a.id,
         count(i.*)                                                          as itens_total,
         count(*) filter (where i.status in ('done', 'validated'))           as itens_concluidos,
         count(*) filter (where i.status not in ('done', 'validated'))       as itens_abertos,
         count(*) filter (where i.status not in ('done', 'validated')
                            and i.planned_date is not null
                            and i.planned_date < current_date)               as itens_atrasados
  from agenda a
  join public.schedule_phases p on p.schedule_id = a.schedule_id
  left join public.schedule_items i on i.phase_id = p.id and i.status <> 'not_applicable'
  group by a.id
),
visitas as (
  select a.id,
         count(t.*)                                                        as visitas_total,
         count(*) filter (where t.status in ('concluido', 'realizado'))      as visitas_realizadas,
         count(*) filter (where t.status = 'agendado')                      as visitas_agendadas,
         count(*) filter (where t.status = 'cancelado')                     as visitas_canceladas,
         min(t.scheduled_at) filter (where t.status = 'agendado' and t.scheduled_at >= now()) as proxima_visita,
         (array_agg(t.title order by t.scheduled_at)
            filter (where t.status = 'agendado' and t.scheduled_at >= now()))[1] as proxima_visita_titulo
  from agenda a
  join public.trainings t
    on t.workspace_id = a.workspace_id
   and t.client is not null
   and public.rel_norm_nome(t.client) = public.rel_norm_nome(a.nome_agenda)
  group by a.id
)
select
  coalesce(d.id, a.id)                                    as id,
  coalesce(d.dados ->> 'nome', a.nome_agenda)             as nome,
  a.nome_agenda,
  a.schedule_id,
  case when d.id is null then 'agenda'
       when a.id is null then 'relatorio'
       else 'ambos' end                                   as origem,
  d.ordem,
  d.dados                                                 as relatorio,
  d.atualizado_em                                         as atualizado_relatorio,
  d.dados ->> 'status'                                    as status_relatorio,
  -- só converte quando é número de verdade (o relatório grava 0-100)
  case when (d.dados ->> 'progresso') ~ '^[0-9]{1,3}$'
       then (d.dados ->> 'progresso')::int else null end  as progresso_relatorio,
  d.dados ->> 'statusText'                                as status_text,
  d.dados ->> 'tipo'                                      as tipo,
  a.workspace_id,
  a.agenda_status,
  a.modalidade,
  a.cadencia,
  a.inicio,
  a.equipe,
  (a.paused_at is not null)                               as pausado,
  a.pause_reason                                          as motivo_pausa,
  a.atualizado_agenda,
  case when coalesce(i.itens_total, 0) > 0
       then round(coalesce(i.itens_concluidos, 0)::numeric * 100 / i.itens_total)::int
       else null end                                      as agenda_progresso,
  coalesce(i.itens_total, 0)                              as itens_total,
  coalesce(i.itens_concluidos, 0)                         as itens_concluidos,
  coalesce(i.itens_abertos, 0)                            as itens_abertos,
  coalesce(i.itens_atrasados, 0)                          as itens_atrasados,
  coalesce(v.visitas_total, 0)                            as visitas_total,
  coalesce(v.visitas_realizadas, 0)                       as visitas_realizadas,
  coalesce(v.visitas_agendadas, 0)                        as visitas_agendadas,
  coalesce(v.visitas_canceladas, 0)                       as visitas_canceladas,
  to_char(v.proxima_visita at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as proxima_visita_data,
  to_char(v.proxima_visita at time zone 'America/Sao_Paulo', 'HH24:MI')    as proxima_visita_hora,
  v.proxima_visita_titulo,
  case when a.schedule_id is not null
       then public.rel_cronograma_agenda(a.schedule_id)
       else coalesce(d.dados -> 'cronograma', '[]'::jsonb) end as cronograma
from public.documentos d
full outer join agenda a on a.id = d.id
left join itens i on i.id = a.id
left join visitas v on v.id = a.id
where coalesce(d.id, a.id) <> '__meta__';

grant select on public.vw_relatorio_implantacoes to anon, authenticated;

-- 6.5) funções auxiliares que também fechavam/concluíam etapas
CREATE OR REPLACE FUNCTION public.complete_schedule_for_handoff(_schedule_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ws uuid;
BEGIN
  SELECT workspace_id INTO ws FROM public.implementation_schedules WHERE id = _schedule_id;
  IF ws IS NULL THEN
    RAISE EXCEPTION 'Cronograma não encontrado';
  END IF;
  IF NOT public.is_workspace_member(ws) THEN
    RAISE EXCEPTION 'Sem permissão para concluir este cronograma';
  END IF;

  UPDATE public.schedule_items
     SET status = 'done',
         done_date = COALESCE(done_date, CURRENT_DATE)
   WHERE phase_id IN (SELECT id FROM public.schedule_phases WHERE schedule_id = _schedule_id)
     AND status NOT IN ('done', 'validated');

  UPDATE public.implementation_schedules
     SET status = 'completed'
   WHERE id = _schedule_id;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_schedule_items_for_training()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'concluido' AND (OLD.status IS DISTINCT FROM 'concluido') THEN
    UPDATE public.schedule_items
       SET status = 'done',
           done_date = COALESCE(done_date, CURRENT_DATE)
     WHERE training_id = NEW.id
       AND status NOT IN ('done', 'validated');
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7) Cache do PostgREST
-- ---------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
