import { createKvRepositories, MemoryStore } from "./kv";
import type { Repositories } from "./types";

export * from "./types";
export { createKvRepositories, MemoryStore, type KeyValueStore } from "./kv";

let instance: Repositories | null = null;

/**
 * Repositórios do app. No MVP: localStorage do navegador (dados não saem do dispositivo).
 * Na migração: retornar `createSupabaseRepositories(client)` quando SUPABASE_URL estiver configurada.
 */
export function getRepositories(): Repositories {
  if (instance) return instance;
  const store = typeof window !== "undefined" && window.localStorage ? window.localStorage : new MemoryStore();
  instance = createKvRepositories(store);
  return instance;
}
