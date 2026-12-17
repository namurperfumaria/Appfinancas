-- Testes de RLS do modo consultor. Rode com scripts/testar-rls.sh (Postgres 15+ local).
-- Cada bloco troca de usuário com set_config('request.jwt.claim.sub') + set role authenticated.
\set ON_ERROR_STOP 1
\set A '11111111-1111-4111-8111-111111111111'
\set B '22222222-2222-4222-8222-222222222222'
\set C '33333333-3333-4333-8333-333333333333'
\set D '44444444-4444-4444-8444-444444444444'

-- Cadastro pelo Auth: gatilho cria public.usuario com data do consentimento
insert into auth.users (id, email, raw_user_meta_data) values
  (:'A', 'ana@teste.dev', '{"nome":"Ana Cliente","aceite_termos":true}'),
  (:'B', 'bia@teste.dev', '{"nome":"Bia Cliente","aceite_termos":true}'),
  (:'C', 'carlos@teste.dev', '{"nome":"Carlos Consultor","aceite_termos":true}'),
  (:'D', 'davi@teste.dev', '{"nome":"Davi Consultor","aceite_termos":true}');
do $$ begin
  if (select count(*) from public.usuario where consentimento_termos_em is not null and papel = 'cliente') <> 4 then
    raise exception 'FALHA: gatilho de cadastro não gravou usuario/consentimento';
  end if;
  raise notice 'OK 1: cadastro cria usuario como cliente com data do consentimento';
end $$;

-- Admin (SQL Editor) promove C e D a consultor
update public.usuario set papel = 'consultor' where id in ('33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444');

-- A cria conta + 2 lançamentos; B cria 1
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
insert into public.conta (id, usuario_id, nome) values ('aaaaaaaa-0000-4000-8000-000000000001', auth.uid(), 'Conta A');
insert into public.transacao (usuario_id, conta_id, data, descricao, descricao_normalizada, valor, categoria_id, estabelecimento_chave, estabelecimento_nome, chave_dedup)
values (auth.uid(), 'aaaaaaaa-0000-4000-8000-000000000001', '2026-11-05', 'SALARIO', 'SALARIO', 5000, 'receitas.salario', 'SALARIO', 'Salário', 'k1'),
       (auth.uid(), 'aaaaaaaa-0000-4000-8000-000000000001', '2026-11-06', 'IFOOD', 'IFOOD', -50, 'alimentacao.delivery', 'IFOOD', 'iFood', 'k2');
insert into public.meta (usuario_id, nome, valor_alvo) values (auth.uid(), 'Viagem', 1000);
commit;
begin;
select set_config('request.jwt.claim.sub', :'B', true);
set local role authenticated;
insert into public.conta (id, usuario_id, nome) values ('bbbbbbbb-0000-4000-8000-000000000001', auth.uid(), 'Conta B');
insert into public.transacao (usuario_id, conta_id, data, descricao, descricao_normalizada, valor, categoria_id, estabelecimento_chave, estabelecimento_nome, chave_dedup)
values (auth.uid(), 'bbbbbbbb-0000-4000-8000-000000000001', '2026-11-05', 'SALARIO', 'SALARIO', 3000, 'receitas.salario', 'SALARIO', 'Salário', 'k1');
-- dedup no banco: a mesma chave na mesma conta é ignorada com on conflict do nothing
insert into public.transacao (usuario_id, conta_id, data, descricao, descricao_normalizada, valor, categoria_id, estabelecimento_chave, estabelecimento_nome, chave_dedup)
values (auth.uid(), 'bbbbbbbb-0000-4000-8000-000000000001', '2026-11-05', 'SALARIO', 'SALARIO', 3000, 'receitas.salario', 'SALARIO', 'Salário', 'k1')
on conflict (conta_id, chave_dedup) do nothing;
do $$ begin
  if (select count(*) from public.transacao) <> 1 then raise exception 'FALHA: B deveria ver só 1 lançamento (o seu)'; end if;
  raise notice 'OK 2: cliente vê só os próprios lançamentos; chave_dedup repetida é ignorada';
end $$;
commit;

-- Usuário não consegue se promover a consultor
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
do $$ begin
  begin
    update public.usuario set papel = 'consultor' where id = auth.uid();
    raise exception 'FALHA: cliente alterou o próprio papel';
  exception when raise_exception then
    if sqlerrm like 'FALHA%' then raise; end if;
  end;
  update public.usuario set nome_titular_pix = 'ANA CLIENTE', saldo_reserva = 1000 where id = auth.uid();
  raise notice 'OK 3: cliente edita as próprias configurações mas não o papel';
end $$;
commit;

-- Consultor C sem convite: não vê nada de A
begin;
select set_config('request.jwt.claim.sub', :'C', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.transacao) <> 0 or (select count(*) from public.usuario where id <> auth.uid()) <> 0 then
    raise exception 'FALHA: consultor sem convite enxergou dados';
  end if;
  begin
    perform public.registrar_acesso('11111111-1111-4111-8111-111111111111', 'abertura_painel');
    raise exception 'FALHA: registrar_acesso sem autorização';
  exception when raise_exception then
    if sqlerrm like 'FALHA%' then raise; end if;
  end;
  -- não consegue criar o próprio acesso direto na tabela
  begin
    insert into public.consultor_acesso (cliente_id, consultor_id, status) values ('11111111-1111-4111-8111-111111111111', auth.uid(), 'ativo');
    raise exception 'FALHA: consultor inseriu acesso direto';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 4: consultor sem convite não lê, não registra acesso e não se autoriza';
end $$;
commit;

-- A convida C (pendente) — convite para e-mail que não é consultor falha
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
do $$ begin
  begin
    perform public.convidar_consultor('bia@teste.dev');
    raise exception 'FALHA: convidou quem não é consultor';
  exception when raise_exception then
    if sqlerrm like 'FALHA%' then raise; end if;
  end;
end $$;
select public.convidar_consultor('CARLOS@teste.dev') as acesso_id \gset
do $$ begin
  if (select status from public.consultor_acesso) <> 'pendente' then raise exception 'FALHA: convite deveria estar pendente'; end if;
  if (select consentimento_consultor_em from public.usuario where id = auth.uid()) is null then raise exception 'FALHA: consentimento do consultor não gravado'; end if;
  raise notice 'OK 5: cliente convida consultor por e-mail (pendente) e o consentimento é registrado';
end $$;
commit;

-- C com convite pendente: ainda não lê; não consegue alterar a linha (trocar cliente_id / ativar direto)
begin;
select set_config('request.jwt.claim.sub', :'C', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.transacao) <> 0 then raise exception 'FALHA: pendente já lê dados'; end if;
  update public.consultor_acesso set status = 'ativo', cliente_id = '22222222-2222-4222-8222-222222222222';
  if exists (select 1 from public.consultor_acesso where status = 'ativo') then raise exception 'FALHA: update direto ativou o acesso'; end if;
  if (select count(*) from public.meus_clientes() where status = 'pendente') <> 1 then raise exception 'FALHA: meus_clientes sem o convite'; end if;
  raise notice 'OK 6: convite pendente não dá leitura e não pode ser adulterado pelo consultor';
end $$;
commit;

-- C aceita → lê A (somente leitura), não lê B, não escreve em A
begin;
select set_config('request.jwt.claim.sub', :'C', true);
set local role authenticated;
select public.aceitar_convite(:'acesso_id');
do $$
declare n int;
begin
  if (select count(*) from public.transacao where usuario_id = '11111111-1111-4111-8111-111111111111') <> 2 then raise exception 'FALHA: consultor ativo não lê lançamentos do cliente'; end if;
  if (select count(*) from public.transacao where usuario_id = '22222222-2222-4222-8222-222222222222') <> 0 then raise exception 'FALHA: consultor lê cliente que não autorizou'; end if;
  if (select count(*) from public.conta) <> 1 or (select count(*) from public.meta) <> 1 then raise exception 'FALHA: consultor não lê conta/meta'; end if;
  if (select nome_titular_pix from public.usuario where id = '11111111-1111-4111-8111-111111111111') is distinct from 'ANA CLIENTE' then raise exception 'FALHA: consultor não lê configurações'; end if;
  update public.transacao set valor = 1 where usuario_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: consultor alterou lançamento'; end if;
  delete from public.transacao;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: consultor apagou lançamento'; end if;
  begin
    insert into public.transacao (usuario_id, conta_id, data, descricao, descricao_normalizada, valor, estabelecimento_chave, estabelecimento_nome, chave_dedup)
    values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', '2026-11-07', 'X', 'X', -1, 'X', 'X', 'kx');
    raise exception 'FALHA: consultor inseriu lançamento no cliente';
  exception when insufficient_privilege then null;
  end;
  perform public.registrar_acesso('11111111-1111-4111-8111-111111111111', 'abertura_painel', '{"tela":"painel"}');
  raise notice 'OK 7: consultor ativo lê só quem autorizou, sem escrever, e registra o acesso';
end $$;
commit;

-- Outro consultor (D) não lê A
begin;
select set_config('request.jwt.claim.sub', :'D', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.transacao) <> 0 then raise exception 'FALHA: consultor D lê A sem convite'; end if;
  raise notice 'OK 8: outro consultor não lê clientes alheios';
end $$;
commit;

-- A vê o log; não consegue apagar nem alterar o log
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.meu_log_acesso() where acao = 'abertura_painel' and ator_nome = 'Carlos Consultor') <> 1 then
    raise exception 'FALHA: cliente não vê o log de acesso';
  end if;
  begin
    delete from public.log_acesso;
    raise exception 'FALHA: log apagado';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.log_acesso (ator_id, titular_id, acao) values (auth.uid(), auth.uid(), 'forjado');
    raise exception 'FALHA: log inserido direto';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 9: cliente vê o log de acessos; log é imutável pela API';
end $$;
-- A revoga
select public.revogar_consultor(:'acesso_id');
commit;

-- Revogação corta o acesso imediatamente
begin;
select set_config('request.jwt.claim.sub', :'C', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.transacao) <> 0 or (select count(*) from public.conta) <> 0
     or (select count(*) from public.usuario where id = '11111111-1111-4111-8111-111111111111') <> 0 then
    raise exception 'FALHA: consultor ainda lê após revogação';
  end if;
  begin
    perform public.registrar_acesso('11111111-1111-4111-8111-111111111111', 'abertura_painel');
    raise exception 'FALHA: registrar_acesso após revogação';
  exception when raise_exception then
    if sqlerrm like 'FALHA%' then raise; end if;
  end;
  if (select count(*) from public.meus_clientes()) <> 0 then raise exception 'FALHA: cliente revogado ainda listado'; end if;
  raise notice 'OK 10: revogação corta leitura e registro de acesso na hora';
end $$;
commit;

-- Reconvite volta a pendente (sem leitura até novo aceite); consultor rebaixado perde acesso
begin;
select set_config('request.jwt.claim.sub', :'A', true);
set local role authenticated;
select public.convidar_consultor('carlos@teste.dev');
commit;
begin;
select set_config('request.jwt.claim.sub', :'C', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.transacao) <> 0 then raise exception 'FALHA: reconvite deu leitura sem aceite'; end if;
end $$;
select public.aceitar_convite(:'acesso_id');
do $$ begin
  if (select count(*) from public.transacao) <> 2 then raise exception 'FALHA: reaceite não liberou leitura'; end if;
end $$;
commit;
update public.usuario set papel = 'cliente' where id = '33333333-3333-4333-8333-333333333333';
begin;
select set_config('request.jwt.claim.sub', :'C', true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.transacao) <> 0 then raise exception 'FALHA: ex-consultor ainda lê'; end if;
  raise notice 'OK 11: reconvite exige novo aceite; quem deixa de ser consultor perde a leitura';
end $$;
commit;

\warn 'RLS: todos os testes passaram.'
