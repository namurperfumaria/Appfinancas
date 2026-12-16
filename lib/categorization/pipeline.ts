import type { ParsedTransaction, Transaction, UserRule } from "@/lib/domain/types";
import { categorize, directionOf, type CategorizationContext } from "./engine";
import { deduplicate } from "./dedup";
import { detectInternalTransfers } from "./transfers";
import { detectRecurrences } from "./recurrence";
import { newId } from "@/lib/id";

export interface ImportOutcome {
  added: Transaction[];
  duplicates: number;
  uncategorized: number;
}

/** Deduplica, categoriza e devolve os lançamentos novos prontos para gravar. */
export function processImport(
  parsed: ParsedTransaction[],
  opts: CategorizationContext & { existingKeys: Iterable<string>; importId?: string; now?: string },
): ImportOutcome {
  const { novas, duplicadas } = deduplicate(opts.existingKeys, parsed);
  const createdAt = opts.now ?? new Date().toISOString();
  const added: Transaction[] = novas.map((tx) => {
    const c = categorize(tx, opts);
    return {
      ...tx,
      id: newId(),
      normalizedDescription: c.normalizedDescription,
      merchantKey: c.merchantKey,
      merchant: c.merchant,
      categoryId: c.categoryId,
      categorySource: c.source,
      dedupKey: tx.dedupKey,
      importId: opts.importId,
      createdAt,
    };
  });
  return {
    added,
    duplicates: duplicadas.length,
    uncategorized: added.filter((t) => t.categorySource === "fallback").length,
  };
}

/** Pós-processamento sobre a base inteira: transferências entre contas e marcação de recorrentes. */
export function postProcess(all: Transaction[]): Transaction[] {
  detectInternalTransfers(all);
  const recurringIds = new Set(detectRecurrences(all).flatMap((r) => r.transactionIds));
  for (const t of all) t.recurring = recurringIds.has(t.id);
  return all;
}

/** Cria a regra "lembrar para este estabelecimento" a partir de uma correção. */
export function ruleFromCorrection(
  tx: Pick<Transaction, "merchantKey" | "amount" | "merchant">,
  categoryId: string,
  author: UserRule["author"] = "usuario",
): UserRule {
  return {
    id: newId(),
    merchantKey: tx.merchantKey,
    direction: directionOf(tx.amount),
    categoryId,
    merchant: tx.merchant,
    createdAt: new Date().toISOString(),
    author,
  };
}

/** Reaplica regras do usuário aos lançamentos existentes (exceto edições manuais pontuais). */
export function applyUserRules(all: Transaction[], rules: UserRule[]): string[] {
  const changed: string[] = [];
  for (const t of all) {
    if (t.categorySource === "manual") continue;
    const dir = directionOf(t.amount);
    const rule =
      rules.find((r) => r.merchantKey === t.merchantKey && r.direction === dir) ??
      rules.find((r) => r.merchantKey === t.merchantKey && !r.direction);
    if (rule && (t.categoryId !== rule.categoryId || t.categorySource !== "usuario")) {
      t.categoryId = rule.categoryId;
      t.categorySource = "usuario";
      if (rule.merchant) t.merchant = rule.merchant;
      changed.push(t.id);
    }
  }
  return changed;
}
