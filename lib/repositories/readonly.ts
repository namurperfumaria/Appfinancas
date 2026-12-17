import type { Repositories } from "./types";

/** Erro lançado ao tentar gravar num repositório somente leitura (modo consultor). */
export class ReadOnlyError extends Error {
  constructor() {
    super("Acesso somente leitura: o consultor não altera os dados do cliente.");
    this.name = "ReadOnlyError";
  }
}

const deny = async (): Promise<never> => {
  throw new ReadOnlyError();
};

/** Envolve qualquer implementação (Kv ou Supabase) bloqueando todas as escritas. */
export function readOnlyRepositories(r: Repositories): Repositories {
  return {
    transactions: {
      list: (f) => r.transactions.list(f),
      get: (id) => r.transactions.get(id),
      dedupKeys: (a) => r.transactions.dedupKeys(a),
      addMany: deny,
      update: deny,
      saveAll: deny,
      remove: deny,
      clear: deny,
    },
    accounts: { list: () => r.accounts.list(), get: (id) => r.accounts.get(id), upsert: deny, remove: deny, clear: deny },
    rules: { list: () => r.rules.list(), upsert: deny, remove: deny, clear: deny },
    settings: { get: () => r.settings.get(), update: deny, clear: deny },
    goals: { list: () => r.goals.list(), get: (id) => r.goals.get(id), upsert: deny, remove: deny, clear: deny },
  };
}
