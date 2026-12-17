import type { Account, ParsedTransaction, Transaction } from "@/lib/domain/types";
import { applyUserRules, postProcess, processImport, ruleFromCorrection } from "@/lib/categorization";
import { normalizeDescription } from "@/lib/categorization/normalize";
import { manualUpload } from "@/lib/integrations";
import { getRepositories, type Repositories } from "@/lib/repositories";
import { newId } from "@/lib/id";
import { extractPdfLines, parsePdfLines, type ParseResult } from "@/lib/parsers";

export interface ImportSummary {
  fileName: string;
  format: string;
  profile?: string;
  added: number;
  /** Lançamentos que estavam com o sinal trocado e foram corrigidos pelo reenvio do PDF. */
  fixed?: number;
  duplicates: number;
  uncategorized: number;
  warnings: string[];
}

/** Importa um extrato textual (OFX/CSV) para uma conta: parse → dedup → categorização → pós-processamento. */
export async function importStatement(
  fileName: string,
  content: string,
  accountId: string,
  opts: { creditCard?: boolean; repos?: Repositories } = {},
): Promise<ImportSummary> {
  const parsed = manualUpload.importFile(fileName, content, accountId, opts.creditCard);
  return importParsed(fileName, parsed, accountId, opts.repos);
}

/**
 * Importa um PDF (fatura de cartão ou extrato). O texto é extraído aqui mesmo,
 * no navegador; o arquivo não é enviado nem guardado.
 */
export async function importPdf(
  fileName: string,
  bytes: ArrayBuffer,
  accountId: string,
  opts: { creditCard?: boolean; password?: string; repos?: Repositories; today?: Date } = {},
): Promise<ImportSummary> {
  const pages = await extractPdfLines(bytes, opts.password);
  const parsed = parsePdfLines(pages, { accountId, creditCard: opts.creditCard, today: opts.today });
  return importParsed(fileName, parsed, accountId, opts.repos);
}

/** Mapa id → chave de dedup dos lançamentos existentes que são o "espelho" (sinal oposto) de um novo. */
export function findInvertedMatches(incoming: ParsedTransaction[], existing: Transaction[]): Map<string, string> {
  const byKey = new Map<string, Transaction[]>();
  const k = (date: string, amount: number, desc: string) => `${date}|${amount.toFixed(2)}|${normalizeDescription(desc)}`;
  for (const t of existing) {
    if (t.categorySource === "manual") continue;
    const key = k(t.date, t.amount, t.description);
    byKey.set(key, [...(byKey.get(key) ?? []), t]);
  }
  const out = new Map<string, string>();
  for (const tx of incoming) {
    const list = byKey.get(k(tx.date, -tx.amount, tx.description));
    const hit = list?.shift();
    if (hit) out.set(hit.id, hit.dedupKey);
  }
  return out;
}

async function importParsed(
  fileName: string,
  parsed: ParseResult,
  accountId: string,
  reposOpt?: Repositories,
): Promise<ImportSummary> {
  const repos = reposOpt ?? getRepositories();
  const [existingKeys, userRules, settings] = await Promise.all([
    repos.transactions.dedupKeys(accountId),
    repos.rules.list(),
    repos.settings.get(),
  ]);

  // PDF reenviado: lançamentos que antes entraram com o sinal trocado (mesma data, descrição e valor
  // com sinal oposto) são substituídos pela leitura nova, em vez de ficarem duplicados.
  let existing = await repos.transactions.list();
  let fixed = 0;
  if (parsed.format === "pdf") {
    const inverted = findInvertedMatches(parsed.transactions, existing.filter((t) => t.accountId === accountId));
    if (inverted.size) {
      fixed = inverted.size;
      existing = existing.filter((t) => !inverted.has(t.id));
      for (const key of inverted.values()) existingKeys.delete(key);
    }
  }

  const outcome = processImport(parsed.transactions, {
    existingKeys,
    userRules,
    holderName: settings.holderName,
    importId: newId(),
  });
  if (outcome.added.length || fixed) {
    await repos.transactions.saveAll(postProcess([...existing, ...outcome.added]));
  }
  if (parsed.account?.balance !== undefined) {
    const acc = await repos.accounts.get(accountId);
    if (acc) await repos.accounts.upsert({ ...acc, saldo: parsed.account.balance });
  }
  return {
    fileName,
    format: parsed.format,
    profile: parsed.profile,
    added: Math.max(0, outcome.added.length - fixed),
    fixed,
    duplicates: outcome.duplicates,
    uncategorized: outcome.uncategorized,
    warnings: parsed.warnings,
  };
}

/**
 * Corrige a categoria de um lançamento. Com `remember`, cria a regra do usuário
 * para o estabelecimento e reaplica em todos os lançamentos dele.
 */
export async function correctCategory(
  txId: string,
  categoryId: string,
  remember: boolean,
  repos: Repositories = getRepositories(),
): Promise<number> {
  const tx = await repos.transactions.get(txId);
  if (!tx) return 0;
  if (!remember) {
    await repos.transactions.update(txId, { categoryId, categorySource: "manual" });
    return 1;
  }
  await repos.rules.upsert(ruleFromCorrection(tx, categoryId));
  const all = await repos.transactions.list();
  const changed = applyUserRules(all, await repos.rules.list());
  await repos.transactions.saveAll(postProcess(all));
  return Math.max(changed.length, 1);
}

export async function ensureAccount(account: Omit<Account, "id"> & { id?: string }, repos = getRepositories()): Promise<Account> {
  const existing = account.id ? await repos.accounts.get(account.id) : undefined;
  if (existing) return existing;
  return repos.accounts.upsert({ ...account, id: account.id ?? newId() });
}

export const SAMPLE_FILES = [
  { file: "/exemplos/nubank-conta-exemplo.csv", account: { id: "exemplo-nubank", nome: "Nubank (exemplo)", banco: "Nubank", tipo: "corrente" as const } },
  { file: "/exemplos/itau-conta-exemplo.ofx", account: { id: "exemplo-itau", nome: "Itaú (exemplo)", banco: "Itaú", tipo: "corrente" as const } },
];

/** Carrega os extratos fictícios de public/exemplos/. */
export async function loadSampleData(repos: Repositories = getRepositories()): Promise<ImportSummary[]> {
  const settings = await repos.settings.get();
  if (!settings.holderName) await repos.settings.update({ holderName: "Carla Exemplo", reserveBalance: settings.reserveBalance ?? 18000 });
  const results: ImportSummary[] = [];
  for (const s of SAMPLE_FILES) {
    await ensureAccount(s.account, repos);
    const res = await fetch(s.file);
    if (!res.ok) throw new Error(`Não foi possível carregar ${s.file}`);
    const text = await res.text();
    results.push(await importStatement(s.file.split("/").pop()!, text, s.account.id, { repos }));
  }
  return results;
}

/** Exclui todos os dados locais (direito de exclusão — LGPD art. 18). */
export async function deleteAllData(repos: Repositories = getRepositories()): Promise<void> {
  await Promise.all([repos.transactions.clear(), repos.accounts.clear(), repos.rules.clear(), repos.settings.clear(), repos.goals.clear()]);
}

/** Exporta todos os dados locais em JSON (portabilidade — LGPD art. 18). */
export async function exportAllData(repos: Repositories = getRepositories()) {
  const [transactions, accounts, rules, settings, goals] = await Promise.all([
    repos.transactions.list(),
    repos.accounts.list(),
    repos.rules.list(),
    repos.settings.get(),
    repos.goals.list(),
  ]);
  return { exportedAt: new Date().toISOString(), accounts, transactions, rules, settings, goals };
}

export type { Transaction };
