import type { Transaction } from "@/lib/domain/types";

const daysBetween = (a: string, b: string) =>
  Math.abs(Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86_400_000;

/** Categorias que podem ser reinterpretadas como transferência entre contas próprias. */
const TRANSFER_LIKE = new Set([
  "transferencias.pix_enviado",
  "transferencias.ted_doc",
  "transferencias.entre_contas",
  "receitas.pix_recebido",
  "a_classificar.geral",
]);

/**
 * Pareia saída numa conta com entrada de mesmo valor em outra conta do usuário (até 3 dias):
 * ambas viram `transferencias.entre_contas` (neutras). Não altera categorias definidas pelo usuário.
 * Retorna os ids alterados.
 */
export function detectInternalTransfers(txs: Transaction[], maxDays = 3): string[] {
  const changed: string[] = [];
  const editable = (t: Transaction) =>
    TRANSFER_LIKE.has(t.categoryId) && t.categorySource !== "usuario" && t.categorySource !== "manual";
  const debits = txs.filter((t) => t.amount < 0 && editable(t));
  const credits = txs.filter((t) => t.amount > 0 && editable(t));
  const used = new Set<string>();
  for (const d of debits) {
    const match = credits.find(
      (c) =>
        !used.has(c.id) &&
        c.accountId !== d.accountId &&
        Math.abs(c.amount + d.amount) < 0.005 &&
        daysBetween(c.date, d.date) <= maxDays,
    );
    if (!match) continue;
    used.add(match.id);
    for (const t of [d, match]) {
      if (t.categoryId !== "transferencias.entre_contas") {
        t.categoryId = "transferencias.entre_contas";
        t.categorySource = "heuristica";
        t.merchant = "Conta própria";
        changed.push(t.id);
      }
    }
  }
  return changed;
}
