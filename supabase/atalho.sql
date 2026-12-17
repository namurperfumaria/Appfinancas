-- =============================================================================
-- No Centavo · Lançar pelo atalho do iPhone / Siri (17/12/2026)
--
-- O cliente gera no app uma chave pessoal ("nc_…") e cola no atalho. O atalho manda o texto
-- ("mercado 45,90") para /api/atalho. A chave nunca fica gravada: guardamos só o SHA-256.
-- O endereço usa as mesmas funções whatsapp_* com o identificador "tk:<sha256 da chave>"
-- no lugar do telefone. Requer supabase/whatsapp.sql. Sem DROP: pode rodar de novo.
-- =============================================================================

create table if not exists public.atalho_chave (
  usuario_id uuid primary key references public.usuario (id) on delete cascade,
  chave_hash text not null unique,      -- sha256 (hex) da chave; a chave em si não é guardada
  criado_em timestamptz not null default now(),
  usado_em timestamptz
);
alter table public.atalho_chave enable row level security;
revoke insert, update, delete on public.atalho_chave from anon, authenticated;
revoke select on public.atalho_chave from anon;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'atalho_chave' and policyname = 'atalho_chave_dono_le') then
    create policy atalho_chave_dono_le on public.atalho_chave for select to authenticated using (usuario_id = auth.uid());
  end if;
end $$;

-- Gera (ou troca) a chave do cliente logado. Devolve a chave uma única vez.
create or replace function public.atalho_gerar_chave()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_chave text;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  v_chave := 'nc_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.atalho_chave (usuario_id, chave_hash)
  values (auth.uid(), encode(extensions.digest(v_chave, 'sha256'), 'hex'))
  on conflict (usuario_id) do update set chave_hash = excluded.chave_hash, criado_em = now(), usado_em = null;
  -- linha de vínculo (sem telefone) para guardar o "último lançamento" do desfazer
  insert into public.whatsapp_vinculo (usuario_id) values (auth.uid()) on conflict (usuario_id) do nothing;
  return v_chave;
end;
$$;

create or replace function public.atalho_revogar_chave()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  update public.atalho_chave set chave_hash = 'revogada-' || usuario_id::text, usado_em = null where usuario_id = auth.uid();
end;
$$;

revoke execute on function public.atalho_gerar_chave() from public, anon;
revoke execute on function public.atalho_revogar_chave() from public, anon;
grant execute on function public.atalho_gerar_chave() to authenticated;
grant execute on function public.atalho_revogar_chave() to authenticated;

-- Identifica o usuário pelo telefone vinculado ou, com "tk:<hash>", pela chave do atalho.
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
  if p_telefone like 'tk:%' then
    if substr(p_telefone, 4) !~ '^[0-9a-f]{64}$' then
      return null;
    end if;
    update public.atalho_chave set usado_em = now() where chave_hash = substr(p_telefone, 4) returning usuario_id into v_usuario;
    return v_usuario;
  end if;
  select usuario_id into v_usuario from public.whatsapp_vinculo where telefone = p_telefone and vinculado_em is not null;
  return v_usuario;
end;
$$;
revoke all on function privado.wa_usuario(text, text) from public, anon, authenticated;
