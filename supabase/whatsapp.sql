-- =============================================================================
-- No Centavo · Lançamento pelo WhatsApp (17/12/2026)
--
-- O webhook da Meta (app/api/whatsapp) não tem sessão de usuário. Em vez de dar a ele
-- a chave service_role (acesso total), ele chama só as funções abaixo, com a chave
-- pública (anon) + um segredo guardado em privado.config. Cada função só mexe nos
-- dados do usuário dono do número vinculado.
--
-- Vincular: o cliente gera um código no app (whatsapp_gerar_codigo) e manda
-- "VINCULAR 123456" para o número do No Centavo. Assim o número é provado por quem
-- tem o celular, sem a Meta precisar mandar mensagem primeiro.
-- Sem DROP: pode rodar de novo.
-- =============================================================================

create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

create table if not exists privado.config (
  chave text primary key,
  valor text not null
);
revoke all on privado.config from public, anon, authenticated;

create table if not exists public.whatsapp_vinculo (
  usuario_id uuid primary key references public.usuario (id) on delete cascade,
  telefone text unique,                 -- só dígitos, com DDI (ex.: 5548999990000)
  codigo text,                          -- 6 dígitos, vale 15 minutos
  codigo_expira_em timestamptz,
  vinculado_em timestamptz,
  ultimo_lote uuid,                     -- importacao_id do último lançamento (para "desfazer")
  criado_em timestamptz not null default now()
);
alter table public.whatsapp_vinculo enable row level security;
revoke insert, update, delete on public.whatsapp_vinculo from anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'whatsapp_vinculo' and policyname = 'whatsapp_vinculo_dono_le') then
    create policy whatsapp_vinculo_dono_le on public.whatsapp_vinculo for select to authenticated using (usuario_id = auth.uid());
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Funções do cliente logado (app)
-- ---------------------------------------------------------------------------
create or replace function public.whatsapp_gerar_codigo()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_codigo text;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  v_codigo := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into public.whatsapp_vinculo (usuario_id, codigo, codigo_expira_em)
  values (auth.uid(), v_codigo, now() + interval '15 minutes')
  on conflict (usuario_id) do update
    set codigo = excluded.codigo, codigo_expira_em = excluded.codigo_expira_em;
  return v_codigo;
end;
$$;

create or replace function public.whatsapp_desvincular()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  update public.whatsapp_vinculo
     set telefone = null, vinculado_em = null, codigo = null, codigo_expira_em = null, ultimo_lote = null
   where usuario_id = auth.uid();
end;
$$;

revoke execute on function public.whatsapp_gerar_codigo() from public, anon;
revoke execute on function public.whatsapp_desvincular() from public, anon;
grant execute on function public.whatsapp_gerar_codigo() to authenticated;
grant execute on function public.whatsapp_desvincular() to authenticated;

-- ---------------------------------------------------------------------------
-- Funções do webhook (chave anon + segredo)
-- ---------------------------------------------------------------------------
create or replace function privado.wa_usuario(p_segredo text, p_telefone text)
returns uuid
language plpgsql
security definer
set search_path = privado, public
as $$
declare
  v_usuario uuid;
begin
  if p_segredo is null or not exists (select 1 from privado.config where chave = 'wa_segredo' and valor = p_segredo) then
    raise exception 'acesso negado';
  end if;
  select usuario_id into v_usuario from public.whatsapp_vinculo where telefone = p_telefone and vinculado_em is not null;
  return v_usuario;
end;
$$;
revoke all on function privado.wa_usuario(text, text) from public, anon, authenticated;

create or replace function public.whatsapp_vincular(p_segredo text, p_telefone text, p_codigo text)
returns text
language plpgsql
security definer
set search_path = public, privado
as $$
declare
  v_usuario uuid;
  v_nome text;
begin
  perform privado.wa_usuario(p_segredo, p_telefone); -- confere o segredo
  if p_telefone !~ '^\d{10,15}$' or p_codigo !~ '^\d{6}$' then
    return null;
  end if;
  select usuario_id into v_usuario
    from public.whatsapp_vinculo
   where codigo = p_codigo and codigo_expira_em > now();
  if v_usuario is null then
    return null;
  end if;
  -- o número só pode estar ligado a uma conta
  update public.whatsapp_vinculo set telefone = null, vinculado_em = null where telefone = p_telefone and usuario_id <> v_usuario;
  update public.whatsapp_vinculo
     set telefone = p_telefone, vinculado_em = now(), codigo = null, codigo_expira_em = null
   where usuario_id = v_usuario;
  select nome into v_nome from public.usuario where id = v_usuario;
  return coalesce(nullif(v_nome, ''), 'você');
end;
$$;

create or replace function public.whatsapp_contexto(p_segredo text, p_telefone text)
returns json
language plpgsql
security definer
set search_path = public, privado
as $$
declare
  v_usuario uuid := privado.wa_usuario(p_segredo, p_telefone);
begin
  if v_usuario is null then
    return null;
  end if;
  return json_build_object(
    'usuario_id', v_usuario,
    'nome', (select nome from public.usuario where id = v_usuario),
    'titular', (select nome_titular_pix from public.usuario where id = v_usuario),
    'contas', coalesce((select json_agg(json_build_object('id', id, 'nome', nome, 'tipo', tipo) order by nome) from public.conta where usuario_id = v_usuario), '[]'::json),
    'regras', coalesce((select json_agg(json_build_object('chave', estabelecimento_chave, 'sentido', sentido, 'categoria', categoria_id)) from public.regra_usuario where usuario_id = v_usuario), '[]'::json)
  );
end;
$$;

-- p_itens: [{data, descricao, descricao_normalizada, valor, categoria_id, origem_categoria,
--            estabelecimento_chave, estabelecimento_nome, chave_dedup, recorrente}]
create or replace function public.whatsapp_lancar(p_segredo text, p_telefone text, p_conta_id uuid, p_lote uuid, p_itens jsonb)
returns integer
language plpgsql
security definer
set search_path = public, privado
as $$
declare
  v_usuario uuid := privado.wa_usuario(p_segredo, p_telefone);
  v_conta uuid := p_conta_id;
  v_item jsonb;
  v_inseridos integer := 0;
  v_n integer;
begin
  if v_usuario is null then
    raise exception 'número não vinculado';
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 48 then
    raise exception 'itens inválidos';
  end if;
  if v_conta is not null and not exists (select 1 from public.conta where id = v_conta and usuario_id = v_usuario) then
    raise exception 'conta inválida';
  end if;
  if v_conta is null then
    select id into v_conta from public.conta where usuario_id = v_usuario and tipo = 'corrente' order by nome limit 1;
  end if;
  if v_conta is null then
    insert into public.conta (usuario_id, nome, tipo) values (v_usuario, 'Minha conta', 'corrente') returning id into v_conta;
  end if;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    insert into public.transacao (
      usuario_id, conta_id, data, descricao, descricao_normalizada, valor, categoria_id, origem_categoria,
      estabelecimento_chave, estabelecimento_nome, chave_dedup, importacao_id, recorrente
    ) values (
      v_usuario, v_conta, (v_item->>'data')::date, left(v_item->>'descricao', 200), left(v_item->>'descricao_normalizada', 200),
      (v_item->>'valor')::numeric, coalesce(v_item->>'categoria_id', 'a_classificar.geral'),
      coalesce(v_item->>'origem_categoria', 'fallback')::origem_categoria,
      left(coalesce(v_item->>'estabelecimento_chave', ''), 200), left(coalesce(v_item->>'estabelecimento_nome', ''), 200),
      v_item->>'chave_dedup', p_lote, coalesce((v_item->>'recorrente')::boolean, false)
    )
    on conflict (conta_id, chave_dedup) do nothing;
    get diagnostics v_n = row_count;
    v_inseridos := v_inseridos + v_n;
  end loop;

  if v_inseridos > 0 then
    update public.whatsapp_vinculo set ultimo_lote = p_lote where usuario_id = v_usuario;
  end if;
  return v_inseridos;
end;
$$;

create or replace function public.whatsapp_desfazer(p_segredo text, p_telefone text)
returns json
language plpgsql
security definer
set search_path = public, privado
as $$
declare
  v_usuario uuid := privado.wa_usuario(p_segredo, p_telefone);
  v_lote uuid;
  v_desc text;
  v_valor numeric;
  v_n integer;
begin
  if v_usuario is null then
    raise exception 'número não vinculado';
  end if;
  select ultimo_lote into v_lote from public.whatsapp_vinculo where usuario_id = v_usuario;
  if v_lote is null then
    return json_build_object('removidos', 0);
  end if;
  select descricao, valor into v_desc, v_valor from public.transacao where usuario_id = v_usuario and importacao_id = v_lote order by data limit 1;
  delete from public.transacao where usuario_id = v_usuario and importacao_id = v_lote;
  get diagnostics v_n = row_count;
  update public.whatsapp_vinculo set ultimo_lote = null where usuario_id = v_usuario;
  return json_build_object('removidos', v_n, 'descricao', v_desc, 'valor', v_valor);
end;
$$;

create or replace function public.whatsapp_resumo(p_segredo text, p_telefone text, p_mes text)
returns json
language plpgsql
security definer
set search_path = public, privado
as $$
declare
  v_usuario uuid := privado.wa_usuario(p_segredo, p_telefone);
  v_ini date;
begin
  if v_usuario is null then
    raise exception 'número não vinculado';
  end if;
  if p_mes !~ '^\d{4}-\d{2}$' then
    raise exception 'mês inválido';
  end if;
  v_ini := (p_mes || '-01')::date;
  return (
    with m as (
      select t.valor, t.categoria_id, c.tipo, c.nome
        from public.transacao t join public.categoria c on c.id = t.categoria_id
       where t.usuario_id = v_usuario and t.data >= v_ini and t.data < (v_ini + interval '1 month')
    )
    select json_build_object(
      'entradas', coalesce((select sum(valor) from m where tipo = 'receita' and valor > 0), 0),
      'saidas', coalesce((select -sum(valor) from m where tipo = 'despesa'), 0),
      'investido', coalesce((select -sum(valor) from m where tipo = 'investimento'), 0),
      'top', coalesce((
        select json_agg(json_build_object('nome', nome, 'total', total) order by total desc)
          from (select nome, -sum(valor) total from m where tipo = 'despesa' group by nome having -sum(valor) > 0 order by 2 desc limit 3) x
      ), '[]'::json)
    )
  );
end;
$$;

revoke execute on function public.whatsapp_vincular(text, text, text) from public, authenticated;
revoke execute on function public.whatsapp_contexto(text, text) from public, authenticated;
revoke execute on function public.whatsapp_lancar(text, text, uuid, uuid, jsonb) from public, authenticated;
revoke execute on function public.whatsapp_desfazer(text, text) from public, authenticated;
revoke execute on function public.whatsapp_resumo(text, text, text) from public, authenticated;
grant execute on function public.whatsapp_vincular(text, text, text) to anon;
grant execute on function public.whatsapp_contexto(text, text) to anon;
grant execute on function public.whatsapp_lancar(text, text, uuid, uuid, jsonb) to anon;
grant execute on function public.whatsapp_desfazer(text, text) to anon;
grant execute on function public.whatsapp_resumo(text, text, text) to anon;
