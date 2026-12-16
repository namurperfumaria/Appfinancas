import type { ParsedTransaction } from "@/lib/domain/types";
import { normalizeDescription } from "./normalize";

/** Chave base: fitId do banco quando existe; senão data + valor + descrição normalizada. */
export function baseDedupKey(tx: ParsedTransaction): string {
  if (tx.fitId) return `${tx.accountId}|fit|${tx.fitId}`;
  return `${tx.accountId}|${tx.date}|${tx.amount.toFixed(2)}|${normalizeDescription(tx.description)}`;
}

/**
 * Atribui chaves únicas preservando lançamentos idênticos legítimos dentro do mesmo extrato
 * (dois cafés iguais no mesmo dia): a n-ésima ocorrência recebe o sufixo "#n".
 */
export function assignDedupKeys<T extends ParsedTransaction>(txs: T[]): (T & { dedupKey: string })[] {
  const seen = new Map<string, number>();
  return txs.map((tx) => {
    const base = baseDedupKey(tx);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...tx, dedupKey: tx.fitId || n === 1 ? base : `${base}#${n}` };
  });
}

export interface DedupResult<T> {
  novas: T[];
  duplicadas: T[];
}

/** Separa lançamentos novos dos já importados (reimportar o mesmo extrato não duplica). */
export function deduplicate<T extends ParsedTransaction>(
  existingKeys: Iterable<string>,
  incoming: T[],
): DedupResult<T & { dedupKey: string }> {
  const existing = new Set(existingKeys);
  const novas: (T & { dedupKey: string })[] = [];
  const duplicadas: (T & { dedupKey: string })[] = [];
  for (const tx of assignDedupKeys(incoming)) {
    if (existing.has(tx.dedupKey)) duplicadas.push(tx);
    else {
      existing.add(tx.dedupKey);
      novas.push(tx);
    }
  }
  return { novas, duplicadas };
}
