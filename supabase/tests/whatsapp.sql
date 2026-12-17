-- Testes das funções do WhatsApp (rodam depois de rls.sql, com os usuários A e B já criados).
\set ON_ERROR_STOP 1
\set A '11111111-1111-4111-8111-111111111111'
\set B '22222222-2222-4222-8222-222222222222'
insert into privado.config (chave, valor) values ('wa_segredo', 'segredo-teste') on conflict (chave) do update set valor = excluded.valor;

-- A gera o código no app
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
select public.whatsapp_gerar_codigo() as codigo \gset
commit;

-- anon sem segredo não consegue nada
begin;
set local role anon;
do $$ begin
  begin
    perform public.whatsapp_contexto('errado', '5548999990000');
    raise exception 'FALHA: segredo errado aceito';
  exception when others then
    if sqlerrm not like '%acesso negado%' then raise; end if;
  end;
  raise notice 'OK W1: segredo errado é recusado';
end $$;
-- anon não lê a tabela de vínculos nem o segredo
do $$ begin
  if (select count(*) from public.whatsapp_vinculo) <> 0 then raise exception 'FALHA: anon leu vínculos'; end if;
  begin
    perform 1 from privado.config;
    raise exception 'FALHA: anon leu privado.config';
  exception when insufficient_privilege then null; end;
  raise notice 'OK W2: anon não lê vínculos nem segredo';
end $$;
-- código errado não vincula; certo vincula
select public.whatsapp_vincular('segredo-teste', '5548999990000', '000000') is null as errado_ok \gset
select public.whatsapp_vincular('segredo-teste', '5548999990000', :'codigo') as nome \gset
commit;
\if :errado_ok
\else
  \echo 'FALHA: código errado vinculou'
  select 1/0;
\endif
do $$ begin raise notice 'OK W3: código certo vincula o número'; end $$;

-- lança 2 parcelas; repetição da mesma mensagem não duplica
begin;
set local role anon;
select public.whatsapp_lancar('segredo-teste', '5548999990000', null, 'bbbbbbbb-0000-4000-8000-000000000001',
  '[{"data":"2026-12-17","descricao":"Tenis (1/2)","descricao_normalizada":"TENIS","valor":-50,"categoria_id":"compras.vestuario","origem_categoria":"regra","estabelecimento_chave":"TENIS","estabelecimento_nome":"Tenis","chave_dedup":"wa|m1|0"},
    {"data":"2027-01-17","descricao":"Tenis (2/2)","descricao_normalizada":"TENIS","valor":-50,"categoria_id":"compras.vestuario","origem_categoria":"regra","estabelecimento_chave":"TENIS","estabelecimento_nome":"Tenis","chave_dedup":"wa|m1|1"}]'::jsonb) as n1 \gset
select public.whatsapp_lancar('segredo-teste', '5548999990000', null, 'bbbbbbbb-0000-4000-8000-000000000001',
  '[{"data":"2026-12-17","descricao":"Tenis (1/2)","descricao_normalizada":"TENIS","valor":-50,"categoria_id":"compras.vestuario","chave_dedup":"wa|m1|0"}]'::jsonb) as n2 \gset
commit;
select (:n1 = 2 and :n2 = 0) as lancar_ok \gset
\if :lancar_ok
\else
  \echo 'FALHA: lançar/deduplicar'
  select 1/0;
\endif
do $$ begin
  if (select count(*) from public.transacao where usuario_id = '11111111-1111-4111-8111-111111111111' and chave_dedup like 'wa|%') <> 2 then
    raise exception 'FALHA: transações do WhatsApp não foram para o dono do número';
  end if;
  raise notice 'OK W4: lança no usuário do número e não duplica reenvio da Meta';
end $$;

-- conta de outro usuário é recusada
select id as conta_b from public.conta where usuario_id = :'B' limit 1 \gset
select set_config('wa.conta_b', :'conta_b', false);
begin;
set local role anon;
do $$ begin
  begin
    perform public.whatsapp_lancar('segredo-teste', '5548999990000', current_setting('wa.conta_b')::uuid, gen_random_uuid(),
      '[{"data":"2026-12-17","descricao":"x","descricao_normalizada":"X","valor":-1,"chave_dedup":"wa|m2|0"}]'::jsonb);
    raise exception 'FALHA: lançou em conta de outro usuário';
  exception when others then
    if sqlerrm not like '%conta inválida%' then raise; end if;
  end;
  raise notice 'OK W5: não lança em conta de outra pessoa';
end $$;
-- resumo e desfazer
do $$
declare r json;
begin
  r := public.whatsapp_resumo('segredo-teste', '5548999990000', '2026-12');
  if (r->>'saidas')::numeric < 50 then raise exception 'FALHA: resumo %', r; end if;
  r := public.whatsapp_desfazer('segredo-teste', '5548999990000');
  if (r->>'removidos')::int <> 2 then raise exception 'FALHA: desfazer %', r; end if;
  raise notice 'OK W6: resumo do mês e desfazer o último lançamento';
end $$;
commit;

-- A desvincula no app: o número deixa de funcionar
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
select public.whatsapp_desvincular();
commit;
begin;
set local role anon;
do $$ begin
  if public.whatsapp_contexto('segredo-teste', '5548999990000') is not null then raise exception 'FALHA: número desvinculado ainda funciona'; end if;
  raise notice 'OK W7: desvincular corta o acesso do número';
end $$;
commit;
