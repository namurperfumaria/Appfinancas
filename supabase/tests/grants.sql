-- Privilégios padrão que o Supabase concede às tabelas do schema public (o RLS é quem restringe).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
-- schema.sql revoga update/delete de log_acesso: reaplica a revogação depois do grant amplo acima
revoke update, delete on public.log_acesso from anon, authenticated;
