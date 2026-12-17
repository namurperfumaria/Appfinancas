import type { Account, Goal, Settings, Transaction, UserRule } from "@/lib/domain/types";
import type {
  AccountRepository,
  GoalRepository,
  Repositories,
  SettingsRepository,
  TransactionFilter,
  TransactionRepository,
  UserRuleRepository,
} from "./types";

/** Armazenamento chave-valor mínimo (localStorage no navegador, Map nos testes). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStore implements KeyValueStore {
  private map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

const PREFIX = "appfinancas:v1:";

class JsonCollection<T> {
  constructor(
    private store: KeyValueStore,
    private key: string,
  ) {}
  read(): T[] {
    const raw = this.store.getItem(PREFIX + this.key);
    if (!raw) return [];
    try {
      return JSON.parse(raw) as T[];
    } catch {
      return [];
    }
  }
  write(items: T[]) {
    this.store.setItem(PREFIX + this.key, JSON.stringify(items));
  }
  clear() {
    this.store.removeItem(PREFIX + this.key);
  }
}

function matches(t: Transaction, f: TransactionFilter): boolean {
  if (f.month && !t.date.startsWith(f.month)) return false;
  if (f.accountId && t.accountId !== f.accountId) return false;
  if (f.categoryId && t.categoryId !== f.categoryId && !t.categoryId.startsWith(f.categoryId + ".")) return false;
  if (f.search) {
    const q = f.search
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase();
    const hay = `${t.normalizedDescription} ${t.merchant.toUpperCase()}`;
    if (!hay.includes(q)) return false;
  }
  return true;
}

export class KvTransactionRepository implements TransactionRepository {
  private col: JsonCollection<Transaction>;
  constructor(store: KeyValueStore) {
    this.col = new JsonCollection(store, "transactions");
  }
  async list(filter: TransactionFilter = {}) {
    return this.col
      .read()
      .filter((t) => matches(t, filter))
      .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
  }
  async get(id: string) {
    return this.col.read().find((t) => t.id === id);
  }
  async dedupKeys(accountId?: string) {
    return new Set(
      this.col
        .read()
        .filter((t) => !accountId || t.accountId === accountId)
        .map((t) => t.dedupKey),
    );
  }
  async addMany(txs: Transaction[]) {
    this.col.write([...this.col.read(), ...txs]);
  }
  async update(id: string, patch: Partial<Transaction>) {
    const all = this.col.read();
    const i = all.findIndex((t) => t.id === id);
    if (i < 0) return undefined;
    all[i] = { ...all[i], ...patch, id };
    this.col.write(all);
    return all[i];
  }
  async saveAll(txs: Transaction[]) {
    this.col.write(txs);
  }
  async remove(id: string) {
    this.col.write(this.col.read().filter((t) => t.id !== id));
  }
  async clear() {
    this.col.clear();
  }
}

export class KvAccountRepository implements AccountRepository {
  private col: JsonCollection<Account>;
  constructor(store: KeyValueStore) {
    this.col = new JsonCollection(store, "accounts");
  }
  async list() {
    return this.col.read();
  }
  async get(id: string) {
    return this.col.read().find((a) => a.id === id);
  }
  async upsert(account: Account) {
    const all = this.col.read().filter((a) => a.id !== account.id);
    this.col.write([...all, account]);
    return account;
  }
  async remove(id: string) {
    this.col.write(this.col.read().filter((a) => a.id !== id));
  }
  async clear() {
    this.col.clear();
  }
}

export class KvUserRuleRepository implements UserRuleRepository {
  private col: JsonCollection<UserRule>;
  constructor(store: KeyValueStore) {
    this.col = new JsonCollection(store, "rules");
  }
  async list() {
    return this.col.read();
  }
  async upsert(rule: UserRule) {
    const all = this.col
      .read()
      .filter((r) => !(r.merchantKey === rule.merchantKey && r.direction === rule.direction) && r.id !== rule.id);
    this.col.write([...all, rule]);
    return rule;
  }
  async remove(id: string) {
    this.col.write(this.col.read().filter((r) => r.id !== id));
  }
  async clear() {
    this.col.clear();
  }
}

export class KvSettingsRepository implements SettingsRepository {
  constructor(private store: KeyValueStore) {}
  async get(): Promise<Settings> {
    try {
      return JSON.parse(this.store.getItem(PREFIX + "settings") ?? "{}") as Settings;
    } catch {
      return {};
    }
  }
  async update(patch: Partial<Settings>) {
    const next = { ...(await this.get()), ...patch };
    this.store.setItem(PREFIX + "settings", JSON.stringify(next));
    return next;
  }
  async clear() {
    this.store.removeItem(PREFIX + "settings");
  }
}

export class KvGoalRepository implements GoalRepository {
  private col: JsonCollection<Goal>;
  constructor(store: KeyValueStore) {
    this.col = new JsonCollection(store, "goals");
  }
  async list() {
    return this.col.read().sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999") || a.criadoEm.localeCompare(b.criadoEm));
  }
  async get(id: string) {
    return this.col.read().find((g) => g.id === id);
  }
  async upsert(goal: Goal) {
    if (!(goal.valorAlvo > 0)) throw new Error("O valor alvo da meta deve ser maior que zero.");
    const all = this.col.read();
    const i = all.findIndex((g) => g.id === goal.id);
    if (i >= 0) all[i] = goal;
    else all.push(goal);
    this.col.write(all);
    return goal;
  }
  async remove(id: string) {
    this.col.write(this.col.read().filter((g) => g.id !== id));
  }
  async clear() {
    this.col.clear();
  }
}

export function createKvRepositories(store: KeyValueStore): Repositories {
  return {
    transactions: new KvTransactionRepository(store),
    accounts: new KvAccountRepository(store),
    rules: new KvUserRuleRepository(store),
    settings: new KvSettingsRepository(store),
    goals: new KvGoalRepository(store),
  };
}
