-- =============================================================================
-- App Finanças — modelo de dados para Supabase (Postgres 15+)
-- Segurança: Row Level Security em todas as tabelas. Cada usuário vê apenas os
-- próprios dados; o consultor tem acesso SOMENTE LEITURA aos clientes que o
-- autorizaram (consultor_acesso ativo e não revogado). Todo acesso do consultor
-- deve ser registrado em log_acesso (LGPD art. 37/46).
-- Valores monetários em numeric(14,2); datas de lançamento em date (competência
-- no fuso America/Sao_Paulo).
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
do $$ begin create type papel_usuario as enum ('cliente', 'consultor', 'admin'); exception when duplicate_object then null; end $$;
do $$ begin create type tipo_conta as enum ('corrente', 'cartao', 'investimento', 'reserva'); exception when duplicate_object then null; end $$;
do $$ begin create type tipo_categoria as enum ('receita', 'despesa', 'transferencia', 'investimento'); exception when duplicate_object then null; end $$;
do $$ begin create type grupo_503020 as enum ('necessidades', 'desejos', 'poupanca', 'neutro'); exception when duplicate_object then null; end $$;
do $$ begin create type origem_categoria as enum ('usuario', 'consultor', 'regra', 'mcc', 'heuristica', 'ia', 'manual', 'fallback'); exception when duplicate_object then null; end $$;
do $$ begin create type status_acesso as enum ('pendente', 'ativo', 'revogado'); exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- usuario (1:1 com auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.usuario (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  email text not null,
  papel papel_usuario not null default 'cliente',
  nome_titular_pix text,                       -- detecta transferência própria
  competencia_dia_inicio smallint not null default 1 check (competencia_dia_inicio between 1 and 28),
  meta_necessidades numeric(5,4) not null default 0.50,
  meta_desejos numeric(5,4) not null default 0.30,
  meta_poupanca numeric(5,4) not null default 0.20,
  meta_reserva_meses smallint not null default 6 check (meta_reserva_meses between 1 and 24), -- Settings.reserveTargetMonths
  consentimento_termos_em timestamptz,         -- LGPD: execução de contrato
  consentimento_consultor_em timestamptz,      -- LGPD: consentimento específico
  consentimento_marketing_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- consultor_acesso: cliente autoriza consultor (somente leitura, revogável)
-- ---------------------------------------------------------------------------
create table if not exists public.consultor_acesso (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.usuario (id) on delete cascade,
  consultor_id uuid not null references public.usuario (id) on delete cascade,
  status status_acesso not null default 'pendente',
  convidado_em timestamptz not null default now(),
  aceito_em timestamptz,
  revogado_em timestamptz,
  expira_em timestamptz,
  unique (cliente_id, consultor_id),
  check (cliente_id <> consultor_id)
);

-- Função auxiliar: o usuário atual pode LER dados do titular informado?
create or replace function public.pode_ler(titular uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select titular = auth.uid()
      or exists (
        select 1 from public.consultor_acesso a
        where a.cliente_id = titular
          and a.consultor_id = auth.uid()
          and a.status = 'ativo'
          and a.revogado_em is null
          and (a.expira_em is null or a.expira_em > now())
      );
$$;

-- ---------------------------------------------------------------------------
-- conta
-- ---------------------------------------------------------------------------
create table if not exists public.conta (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuario (id) on delete cascade,
  nome text not null,
  banco text,
  tipo tipo_conta not null default 'corrente',
  numero_mascarado text,                       -- nunca o número completo (••••1234)
  saldo numeric(14,2),
  saldo_em date,
  eh_reserva boolean not null default false,
  provedor text not null default 'manual',     -- manual | pluggy | belvo
  provedor_conta_id text,
  criado_em timestamptz not null default now()
);
create index if not exists conta_usuario_idx on public.conta (usuario_id);

-- ---------------------------------------------------------------------------
-- categoria (taxonomia global; espelha docs/categorias.json)
-- ---------------------------------------------------------------------------
create table if not exists public.categoria (
  id text primary key,                         -- ex.: 'alimentacao.delivery'
  categoria_pai text not null,                 -- ex.: 'alimentacao'
  nome text not null,
  nome_pai text not null,
  tipo tipo_categoria not null,
  grupo503020 grupo_503020 not null,
  cor text,
  icone text,
  ativo boolean not null default true
);

-- ---------------------------------------------------------------------------
-- estabelecimento (chave normalizada → nome amigável; global, enriquecido)
-- ---------------------------------------------------------------------------
create table if not exists public.estabelecimento (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique,                  -- merchantKey normalizada (ex.: 'DROGASIL')
  nome text not null,
  categoria_sugerida text references public.categoria (id),
  cnpj text,
  mcc text,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- transacao
-- ---------------------------------------------------------------------------
create table if not exists public.transacao (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuario (id) on delete cascade,
  conta_id uuid not null references public.conta (id) on delete cascade,
  data date not null,
  descricao text not null,                     -- bruta do extrato
  descricao_normalizada text not null,
  valor numeric(14,2) not null,                -- negativo = saída
  categoria_id text not null references public.categoria (id) default 'a_classificar.geral',
  origem_categoria origem_categoria not null default 'fallback',
  confianca numeric(4,3),                      -- v2: categorização por IA
  estabelecimento_id uuid references public.estabelecimento (id),
  estabelecimento_chave text not null,
  estabelecimento_nome text not null,
  fit_id text,
  chave_dedup text not null,
  importacao_id uuid,
  recorrencia_id uuid,
  extraordinaria boolean not null default false,
  mcc text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (conta_id, chave_dedup)               -- deduplicação garantida no banco
);
create index if not exists transacao_usuario_data_idx on public.transacao (usuario_id, data desc);
create index if not exists transacao_categoria_idx on public.transacao (usuario_id, categoria_id);
create index if not exists transacao_estab_idx on public.transacao (usuario_id, estabelecimento_chave);

-- ---------------------------------------------------------------------------
-- regra_usuario ("sempre que aparecer X, categorize como Y")
-- consultor_id preenchido = regra criada pelo consultor (v2: vale para a carteira)
-- ---------------------------------------------------------------------------
create table if not exists public.regra_usuario (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid references public.usuario (id) on delete cascade,
  consultor_id uuid references public.usuario (id) on delete cascade,
  estabelecimento_chave text not null,
  sentido text check (sentido in ('credito', 'debito')),
  categoria_id text not null references public.categoria (id),
  nome_estabelecimento text,
  criado_em timestamptz not null default now(),
  check (usuario_id is not null or consultor_id is not null)
);
create unique index if not exists regra_usuario_unica
  on public.regra_usuario (coalesce(usuario_id, consultor_id), estabelecimento_chave, coalesce(sentido, ''));

-- ---------------------------------------------------------------------------
-- recorrencia (assinaturas, contas fixas, salário)
-- ---------------------------------------------------------------------------
create table if not exists public.recorrencia (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuario (id) on delete cascade,
  estabelecimento_chave text not null,
  estabelecimento_nome text not null,
  categoria_id text not null references public.categoria (id),
  valor_medio numeric(14,2) not null,
  dia_do_mes smallint not null check (dia_do_mes between 1 and 31),
  proxima_data date,
  eh_assinatura boolean not null default false,
  ativa boolean not null default true,
  atualizado_em timestamptz not null default now(),
  unique (usuario_id, estabelecimento_chave, valor_medio)
);

alter table public.transacao
  drop constraint if exists transacao_recorrencia_fk,
  add constraint transacao_recorrencia_fk foreign key (recorrencia_id) references public.recorrencia (id) on delete set null;

-- ---------------------------------------------------------------------------
-- meta (reserva, viagem, quitação...)
-- ---------------------------------------------------------------------------
create table if not exists public.meta (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuario (id) on delete cascade,
  nome text not null,
  tipo text not null default 'outra' check (tipo in ('reserva', 'viagem', 'quitacao', 'compra', 'outra')),
  valor_alvo numeric(14,2) not null check (valor_alvo > 0),
  valor_atual numeric(14,2) not null default 0,
  prazo date,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- log_acesso (imutável): todo acesso do consultor a dados do cliente
-- ---------------------------------------------------------------------------
create table if not exists public.log_acesso (
  id bigint generated always as identity primary key,
  ator_id uuid not null,
  titular_id uuid not null,
  acao text not null,                          -- ex.: 'leitura_dashboard', 'export_relatorio'
  detalhe jsonb,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.usuario enable row level security;
alter table public.consultor_acesso enable row level security;
alter table public.conta enable row level security;
alter table public.categoria enable row level security;
alter table public.estabelecimento enable row level security;
alter table public.transacao enable row level security;
alter table public.regra_usuario enable row level security;
alter table public.recorrencia enable row level security;
alter table public.meta enable row level security;
alter table public.log_acesso enable row level security;

-- usuario: o próprio lê/edita; consultor autorizado lê
drop policy if exists usuario_select on public.usuario;
create policy usuario_select on public.usuario for select using (public.pode_ler(id));
drop policy if exists usuario_update on public.usuario;
create policy usuario_update on public.usuario for update using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists usuario_insert on public.usuario;
create policy usuario_insert on public.usuario for insert with check (id = auth.uid());

-- Tabelas do titular: dono faz tudo; consultor autorizado só lê.
do $$
declare t text;
begin
  foreach t in array array['conta', 'transacao', 'recorrencia', 'meta'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select using (public.pode_ler(usuario_id))', t);
    execute format('drop policy if exists %1$s_write on public.%1$s', t);
    execute format('create policy %1$s_write on public.%1$s for all using (usuario_id = auth.uid()) with check (usuario_id = auth.uid())', t);
  end loop;
end $$;

-- regra_usuario: dono gerencia as suas; consultor gerencia as próprias (de carteira) e lê as do cliente
drop policy if exists regra_select on public.regra_usuario;
create policy regra_select on public.regra_usuario for select
  using ((usuario_id is not null and public.pode_ler(usuario_id)) or consultor_id = auth.uid()
         or (consultor_id is not null and exists (
              select 1 from public.consultor_acesso a
              where a.consultor_id = regra_usuario.consultor_id and a.cliente_id = auth.uid() and a.status = 'ativo')));
drop policy if exists regra_write on public.regra_usuario;
create policy regra_write on public.regra_usuario for all
  using (usuario_id = auth.uid() or (usuario_id is null and consultor_id = auth.uid()))
  with check (usuario_id = auth.uid() or (usuario_id is null and consultor_id = auth.uid()));

-- consultor_acesso: cliente convida/revoga; consultor vê os seus e aceita
drop policy if exists acesso_select on public.consultor_acesso;
create policy acesso_select on public.consultor_acesso for select
  using (cliente_id = auth.uid() or consultor_id = auth.uid());
drop policy if exists acesso_cliente_write on public.consultor_acesso;
create policy acesso_cliente_write on public.consultor_acesso for all
  using (cliente_id = auth.uid()) with check (cliente_id = auth.uid());
drop policy if exists acesso_consultor_aceite on public.consultor_acesso;
create policy acesso_consultor_aceite on public.consultor_acesso for update
  using (consultor_id = auth.uid() and status = 'pendente')
  with check (consultor_id = auth.uid() and status in ('ativo', 'pendente') and revogado_em is null);

-- categoria e estabelecimento: leitura para autenticados; escrita só via service role
drop policy if exists categoria_select on public.categoria;
create policy categoria_select on public.categoria for select to authenticated using (true);
drop policy if exists estabelecimento_select on public.estabelecimento;
create policy estabelecimento_select on public.estabelecimento for select to authenticated using (true);

-- log_acesso: titular lê os acessos aos seus dados; inserção só pela função abaixo; sem update/delete
drop policy if exists log_select on public.log_acesso;
create policy log_select on public.log_acesso for select using (titular_id = auth.uid() or ator_id = auth.uid());

create or replace function public.registrar_acesso(titular uuid, acao text, detalhe jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_ler(titular) then
    raise exception 'acesso negado';
  end if;
  insert into public.log_acesso (ator_id, titular_id, acao, detalhe) values (auth.uid(), titular, acao, detalhe);
end $$;

revoke update, delete on public.log_acesso from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Gatilhos utilitários
-- ---------------------------------------------------------------------------
create or replace function public.tocar_atualizado_em() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;

drop trigger if exists transacao_atualizado on public.transacao;
create trigger transacao_atualizado before update on public.transacao
  for each row execute function public.tocar_atualizado_em();
drop trigger if exists usuario_atualizado on public.usuario;
create trigger usuario_atualizado before update on public.usuario
  for each row execute function public.tocar_atualizado_em();

-- Exclusão de conta (LGPD art. 18): apagar auth.users remove tudo em cascata.
-- Seeds de categoria: gerar a partir de docs/categorias.json (script de migração).
