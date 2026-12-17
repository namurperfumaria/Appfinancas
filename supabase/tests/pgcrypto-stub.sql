-- No Supabase o pgcrypto já fica no schema "extensions".
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
alter extension pgcrypto set schema extensions;
grant usage on schema extensions to anon, authenticated;
