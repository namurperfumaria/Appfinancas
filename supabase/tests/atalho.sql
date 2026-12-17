-- Testes do atalho do iPhone (rodam depois de whatsapp.sql).
\set ON_ERROR_STOP 1
\set A '11111111-1111-4111-8111-111111111111'
\set B '22222222-2222-4222-8222-222222222222'

begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
select public.atalho_gerar_chave() as chave \gset
commit;
select 'tk:' || encode(extensions.digest(:'chave', 'sha256'), 'hex') as tk \gset

begin;
set local role anon;
do $$ begin
  if (select count(*) from public.atalho_chave) <> 0 then raise exception 'FALHA: anon leu chaves'; end if;
  raise notice 'OK T1: anon não lê as chaves';
end $$;
select (public.whatsapp_contexto('segredo-teste', :'tk') ->> 'usuario_id') as usuario \gset
select public.whatsapp_contexto('segredo-teste', 'tk:' || repeat('0', 64)) is null as errada_ok \gset
select public.whatsapp_lancar('segredo-teste', :'tk', null, 'cccccccc-0000-4000-8000-000000000001',
  '[{"data":"2026-12-17","descricao":"Padaria","descricao_normalizada":"PADARIA","valor":-12,"categoria_id":"alimentacao.padaria","chave_dedup":"at|1|0"}]'::jsonb) as n \gset
select (public.whatsapp_desfazer('segredo-teste', :'tk') ->> 'removidos')::int as rem \gset
commit;
select (:'usuario' = :'A' and :'errada_ok'::boolean and :n = 1 and :rem = 1) as ok \gset
\if :ok
  \echo '  OK T2: chave certa lança e desfaz no usuário dono; chave errada não acha ninguém'
\else
  \echo 'FALHA: atalho'
  select 1/0;
\endif

-- B não vê a chave de A; revogar corta o acesso
begin;
select set_config('request.jwt.claim.sub', :'B', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.atalho_chave) <> 0 then raise exception 'FALHA: B viu chave de A'; end if;
end $$;
commit;
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
select public.atalho_revogar_chave();
commit;
begin;
set local role anon;
select public.whatsapp_contexto('segredo-teste', :'tk') is null as revogada_ok \gset
commit;
\if :revogada_ok
  \echo '  OK T3: outra pessoa não vê a chave; revogar corta o acesso'
\else
  \echo 'FALHA: revogar'
  select 1/0;
\endif
