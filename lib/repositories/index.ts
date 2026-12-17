import { createKvRepositories, MemoryStore, type KeyValueStore } from "./kv";
import { createSupabaseRepositories, type SupabaseLike } from "./supabase";
import { readOnlyRepositories } from "./readonly";
import { getDataMode, readPublicEnv, type PublicEnv } from "@/lib/supabase/config";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Repositories } from "./types";

export * from "./types";
export { createKvRepositories, MemoryStore, type KeyValueStore } from "./kv";
export { createSupabaseRepositories, type SupabaseLike } from "./supabase";
export { readOnlyRepositories, ReadOnlyError } from "./readonly";

export type RepositoriesKind = "kv" | "supabase";

/** Kv (localStorage) no modo local; Supabase quando NEXT_PUBLIC_SUPABASE_URL e _ANON_KEY existem. */
export function repositoriesKind(env: PublicEnv = readPublicEnv()): RepositoriesKind {
  return getDataMode(env) === "nuvem" ? "supabase" : "kv";
}

export class NotAuthenticatedError extends Error {
  constructor() {
    super("Sessão expirada. Entre novamente para ver seus dados.");
    this.name = "NotAuthenticatedError";
  }
}

export interface CreateRepositoriesOptions {
  env?: PublicEnv;
  /** Armazenamento do modo local (padrão: localStorage, ou memória fora do navegador). */
  store?: KeyValueStore;
  /** Cliente Supabase (padrão: cliente do navegador). Só é chamado no modo nuvem. */
  supabase?: () => (SupabaseLike & { auth?: { getSession(): Promise<{ data: { session: { user: { id: string } } | null } }> } }) | null;
  /** Dono dos dados no modo nuvem (padrão: usuário da sessão). */
  ownerId?: string | (() => Promise<string>);
  readOnly?: boolean;
}

function defaultStore(): KeyValueStore {
  return typeof window !== "undefined" && window.localStorage ? window.localStorage : new MemoryStore();
}

/** Fábrica: escolhe a implementação conforme o ambiente. */
export function createRepositories(opts: CreateRepositoriesOptions = {}): Repositories {
  let repos: Repositories;
  if (repositoriesKind(opts.env) === "supabase") {
    const client = opts.supabase ? opts.supabase() : getSupabaseBrowserClient();
    if (!client) throw new Error("Cliente Supabase indisponível.");
    const ownerId =
      opts.ownerId ??
      (async () => {
        const { data } = (await client.auth?.getSession()) ?? { data: { session: null } };
        if (!data.session) throw new NotAuthenticatedError();
        return data.session.user.id;
      });
    repos = createSupabaseRepositories(client, { ownerId });
  } else {
    repos = createKvRepositories(opts.store ?? defaultStore());
  }
  return opts.readOnly ? readOnlyRepositories(repos) : repos;
}

let instance: Repositories | null = null;

/** Repositórios do usuário atual (singleton). Telas e serviços usam esta função. */
export function getRepositories(): Repositories {
  if (!instance) instance = createRepositories();
  return instance;
}

/** Descarta o singleton (logout/login troca o dono dos dados). */
export function resetRepositories() {
  instance = null;
}

/** Repositórios do navegador (localStorage), independentemente do modo — usados na migração. */
export function getLocalRepositories(store: KeyValueStore = defaultStore()): Repositories {
  return createKvRepositories(store);
}
