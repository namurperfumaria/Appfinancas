import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Transaction } from "@/lib/domain/types";
import { categorize } from "@/lib/categorization";

export const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", name), "utf8");
export const publicFile = (name: string) => readFileSync(join(__dirname, "..", "public", name), "utf8");

let seq = 0;
/** Cria um Transaction categorizado a partir de descrição/valor (para testes de métricas). */
export function tx(date: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  const c = categorize({ description, amount });
  return {
    id: `t${++seq}`,
    date,
    description,
    amount,
    accountId: extra.accountId ?? "acc1",
    normalizedDescription: c.normalizedDescription,
    merchantKey: c.merchantKey,
    merchant: c.merchant,
    categoryId: c.categoryId,
    categorySource: c.source,
    dedupKey: `k${seq}`,
    createdAt: "2026-12-01T00:00:00.000Z",
    ...extra,
  };
}
