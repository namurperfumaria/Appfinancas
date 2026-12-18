-- Índices nas chaves estrangeiras apontadas pelo advisor de performance (só adiciona, não apaga nada).
create index if not exists consultor_acesso_consultor_id_idx on public.consultor_acesso (consultor_id);
create index if not exists estabelecimento_categoria_sugerida_idx on public.estabelecimento (categoria_sugerida);
create index if not exists meta_usuario_id_idx on public.meta (usuario_id);
create index if not exists recorrencia_categoria_id_idx on public.recorrencia (categoria_id);
create index if not exists regra_usuario_categoria_id_idx on public.regra_usuario (categoria_id);
create index if not exists regra_usuario_consultor_id_idx on public.regra_usuario (consultor_id);
create index if not exists regra_usuario_usuario_id_idx on public.regra_usuario (usuario_id);
create index if not exists transacao_categoria_id_idx on public.transacao (categoria_id);
create index if not exists transacao_estabelecimento_id_idx on public.transacao (estabelecimento_id);
create index if not exists transacao_recorrencia_id_idx on public.transacao (recorrencia_id);
