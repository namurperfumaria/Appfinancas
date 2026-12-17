import type { Settings, Transaction } from "@/lib/domain/types";
import { DEFAULT_TARGETS } from "@/lib/metrics";
import { DEFAULT_RESERVE_TARGET_MONTHS } from "@/lib/goals";
import type { Repositories } from "./types";

/**
 * Migração "Enviar meus dados deste navegador para a nuvem" (primeiro login).
 * - Contas: upsert pelo id (o repositório Supabase converte ids locais em uuid determinístico).
 * - Lançamentos: deduplicados por conta + chave_dedup, contra a nuvem e entre si (reenviar não duplica).
 * - Regras: só as de estabelecimento + sentido que ainda não existem na nuvem (a nuvem prevalece).
 * - Metas: só as que ainda não existem (mesmo id, ou mesmo nome + valor alvo).
 * - Configurações: preenche apenas o que está vazio/no padrão na nuvem.
 * Não apaga nada do navegador: limpar a cópia local é uma escolha separada do usuário.
 */

export interface MigrationSummary {
  accounts: number;
  transactions: number;
  duplicates: number;
  rules: number;
  goals: number;
  settings: boolean;
}

export interface LocalDataStats {
  transactions: number;
  accounts: number;
  goals: number;
  rules: number;
}

export async function localDataStats(local: Repositories): Promise<LocalDataStats> {
  const [t, a, g, r] = await Promise.all([local.transactions.list(), local.accounts.list(), local.goals.list(), local.rules.list()]);
  return { transactions: t.length, accounts: a.length, goals: g.length, rules: r.length };
}

export const hasLocalData = (s: LocalDataStats) => s.transactions + s.accounts + s.goals > 0;

const sameTargets = (a?: Settings["targets"], b = DEFAULT_TARGETS) =>
  !a || (a.necessidades === b.necessidades && a.desejos === b.desejos && a.poupanca === b.poupanca);

/** Campos das configurações locais que devem ir para a nuvem (sem sobrescrever o que já foi preenchido lá). */
export function mergeSettings(local: Settings, cloud: Settings): Partial<Settings> {
  const patch: Partial<Settings> = {};
  if (local.holderName && !cloud.holderName) patch.holderName = local.holderName;
  if (local.reserveBalance && !cloud.reserveBalance) patch.reserveBalance = local.reserveBalance;
  if (
    local.reserveTargetMonths &&
    local.reserveTargetMonths !== DEFAULT_RESERVE_TARGET_MONTHS &&
    (cloud.reserveTargetMonths ?? DEFAULT_RESERVE_TARGET_MONTHS) === DEFAULT_RESERVE_TARGET_MONTHS
  )
    patch.reserveTargetMonths = local.reserveTargetMonths;
  if (local.targets && !sameTargets(local.targets) && sameTargets(cloud.targets)) patch.targets = local.targets;
  if (local.theme && !cloud.theme) patch.theme = local.theme;
  return patch;
}

export async function migrateLocalToCloud(local: Repositories, cloud: Repositories): Promise<MigrationSummary> {
  const [accounts, transactions, rules, goals, localSettings] = await Promise.all([
    local.accounts.list(),
    local.transactions.list(),
    local.rules.list(),
    local.goals.list(),
    local.settings.get(),
  ]);

  // 1) contas (antes dos lançamentos, por causa da chave estrangeira)
  for (const a of accounts) await cloud.accounts.upsert(a);
  const usedAccountIds = new Set(transactions.map((t) => t.accountId));
  // lançamentos de contas que não existem mais localmente ganham uma conta genérica
  for (const id of usedAccountIds) {
    if (!accounts.some((a) => a.id === id) && !(await cloud.accounts.get(id))) {
      await cloud.accounts.upsert({ id, nome: "Conta importada", tipo: "corrente" });
    }
  }

  // 2) lançamentos deduplicados por conta + chave_dedup
  const toAdd: Transaction[] = [];
  let duplicates = 0;
  const byAccount = new Map<string, Transaction[]>();
  for (const t of transactions) byAccount.set(t.accountId, [...(byAccount.get(t.accountId) ?? []), t]);
  for (const [accountId, list] of byAccount) {
    const existing = await cloud.transactions.dedupKeys(accountId);
    for (const t of list) {
      if (existing.has(t.dedupKey)) {
        duplicates++;
        continue;
      }
      existing.add(t.dedupKey);
      toAdd.push(t);
    }
  }
  await cloud.transactions.addMany(toAdd);

  // 3) regras do usuário (a nuvem prevalece)
  const cloudRules = await cloud.rules.list();
  const ruleKey = (r: { merchantKey: string; direction?: string }) => `${r.merchantKey}|${r.direction ?? ""}`;
  const cloudRuleKeys = new Set(cloudRules.map(ruleKey));
  let rulesAdded = 0;
  for (const r of rules) {
    if (cloudRuleKeys.has(ruleKey(r))) continue;
    await cloud.rules.upsert(r);
    cloudRuleKeys.add(ruleKey(r));
    rulesAdded++;
  }

  // 4) metas
  const cloudGoals = await cloud.goals.list();
  const goalKey = (g: { nome: string; valorAlvo: number }) => `${g.nome.trim().toLowerCase()}|${g.valorAlvo}`;
  const cloudGoalKeys = new Set(cloudGoals.map(goalKey));
  let goalsAdded = 0;
  for (const g of goals) {
    // get() converte o id local para o id da nuvem (uuid determinístico)
    if (cloudGoalKeys.has(goalKey(g)) || (await cloud.goals.get(g.id))) continue;
    await cloud.goals.upsert(g);
    cloudGoalKeys.add(goalKey(g));
    goalsAdded++;
  }

  // 5) configurações
  const patch = mergeSettings(localSettings, await cloud.settings.get());
  if (Object.keys(patch).length) await cloud.settings.update(patch);

  return {
    accounts: accounts.length,
    transactions: toAdd.length,
    duplicates,
    rules: rulesAdded,
    goals: goalsAdded,
    settings: Object.keys(patch).length > 0,
  };
}
