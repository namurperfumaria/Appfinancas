import type { Account, Goal, Settings, Transaction, UserRule } from "@/lib/domain/types";

/**
 * Interfaces de persistência. O MVP usa o navegador (localStorage); a migração para
 * Supabase/Postgres implementa estas mesmas interfaces (ver docs/03-arquitetura.md).
 * Todas são assíncronas para que a troca não mude a UI.
 */

export interface TransactionFilter {
  month?: string; // AAAA-MM
  accountId?: string;
  categoryId?: string;
  search?: string;
}

export interface TransactionRepository {
  list(filter?: TransactionFilter): Promise<Transaction[]>;
  get(id: string): Promise<Transaction | undefined>;
  /** Chaves de deduplicação existentes (para a importação). */
  dedupKeys(accountId?: string): Promise<Set<string>>;
  addMany(txs: Transaction[]): Promise<void>;
  update(id: string, patch: Partial<Transaction>): Promise<Transaction | undefined>;
  /** Substitui todos os lançamentos (usado após pós-processamento em lote). */
  saveAll(txs: Transaction[]): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface AccountRepository {
  list(): Promise<Account[]>;
  get(id: string): Promise<Account | undefined>;
  upsert(account: Account): Promise<Account>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface UserRuleRepository {
  list(): Promise<UserRule[]>;
  /** Insere ou substitui a regra do mesmo estabelecimento + sentido. */
  upsert(rule: UserRule): Promise<UserRule>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface SettingsRepository {
  get(): Promise<Settings>;
  update(patch: Partial<Settings>): Promise<Settings>;
  clear(): Promise<void>;
}

export interface GoalRepository {
  list(): Promise<Goal[]>;
  get(id: string): Promise<Goal | undefined>;
  /** Insere ou substitui pelo id. */
  upsert(goal: Goal): Promise<Goal>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface Repositories {
  transactions: TransactionRepository;
  accounts: AccountRepository;
  rules: UserRuleRepository;
  settings: SettingsRepository;
  goals: GoalRepository;
}
