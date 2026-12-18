import type { Account, Transaction } from "@/lib/domain/types";
import { getSubcategoria } from "@/lib/categorization/taxonomy";

/**
 * Fatura do cartão de crédito.
 *
 * O gasto conta no mês da compra (competência, é o que o Painel mostra), mas o dinheiro só
 * sai no vencimento da fatura. Compra até o dia do fechamento entra na fatura daquele mês;
 * depois do fechamento vai para a fatura seguinte. Vencimento antes do fechamento (ex.: fecha
 * 28, vence 5) cai no mês seguinte ao fechamento.
 */

export const isCard = (a: Pick<Account, "tipo"> | undefined) => a?.tipo === "cartao";

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const clampDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`;
const shift = (y: number, m: number, k: number) => {
  const t = y * 12 + (m - 1) + k;
  return [Math.floor(t / 12), (t % 12) + 1] as const;
};

export const PADRAO_VENCIMENTO = 10;

/** Dias de fechamento e vencimento do cartão (com os padrões). */
export function cardDays(a: Pick<Account, "diaFechamento" | "diaVencimento">) {
  const venc = a.diaVencimento && a.diaVencimento >= 1 && a.diaVencimento <= 31 ? a.diaVencimento : PADRAO_VENCIMENTO;
  let fech = a.diaFechamento && a.diaFechamento >= 1 && a.diaFechamento <= 31 ? a.diaFechamento : venc - 7;
  if (fech < 1) fech += 30;
  return { fechamento: fech, vencimento: venc };
}

export interface InvoiceRef {
  /** Mês da fatura "AAAA-MM" (mês do vencimento). */
  month: string;
  /** Data de fechamento AAAA-MM-DD. */
  closing: string;
  /** Data de vencimento AAAA-MM-DD. */
  due: string;
}

/** Em qual fatura cai uma compra feita em `date`. */
export function invoiceFor(date: string, a: Pick<Account, "diaFechamento" | "diaVencimento">): InvoiceRef {
  const { fechamento, vencimento } = cardDays(a);
  const [y, m, d] = date.split("-").map(Number);
  // fechamento no mês da compra ou no seguinte
  const fechNoMes = Math.min(fechamento, lastDay(y, m));
  const [cy, cm] = d <= fechNoMes ? [y, m] : shift(y, m, 1);
  const [dy, dm] = vencimento > fechamento ? [cy, cm] : shift(cy, cm, 1);
  return { month: `${dy}-${pad(dm)}`, closing: clampDate(cy, cm, fechamento), due: clampDate(dy, dm, vencimento) };
}

export interface Invoice extends InvoiceRef {
  accountId: string;
  nome: string;
  total: number;
  count: number;
  /** aberta = ainda recebe compras; fechada = aguardando pagamento; paga = vencimento já passou. */
  status: "aberta" | "fechada" | "paga";
}

/** Soma o que entra em cada fatura (despesas e estornos; ignora transferências e investimentos). */
export function invoices(txs: Pick<Transaction, "date" | "amount" | "categoryId" | "accountId">[], accounts: Account[], today: string): Invoice[] {
  const cards = new Map(accounts.filter(isCard).map((a) => [a.id, a]));
  if (!cards.size) return [];
  const map = new Map<string, Invoice>();
  for (const t of txs) {
    const a = cards.get(t.accountId);
    if (!a) continue;
    const tipo = getSubcategoria(t.categoryId).tipo;
    if (tipo !== "despesa" && tipo !== "receita") continue;
    const ref = invoiceFor(t.date, a);
    const key = `${a.id}|${ref.month}`;
    const cur = map.get(key) ?? { ...ref, accountId: a.id, nome: a.nome, total: 0, count: 0, status: "aberta" as const };
    cur.total -= t.amount;
    cur.count++;
    map.set(key, cur);
  }
  return [...map.values()]
    .map((i) => ({
      ...i,
      total: Math.round(i.total * 100) / 100,
      status: (today > i.due ? "paga" : today > i.closing ? "fechada" : "aberta") as Invoice["status"],
    }))
    .filter((i) => Math.abs(i.total) > 0.004)
    .sort((a, b) => a.due.localeCompare(b.due) || a.nome.localeCompare(b.nome));
}

/** Faturas que vencem dentro do mês "AAAA-MM". */
export const invoicesDueIn = (all: Invoice[], month: string) => all.filter((i) => i.month === month);

/** Próxima fatura de cada cartão (a primeira ainda não vencida). */
export function nextInvoices(all: Invoice[]): Invoice[] {
  const seen = new Set<string>();
  const out: Invoice[] = [];
  for (const i of all) {
    if (i.status === "paga" || seen.has(i.accountId)) continue;
    seen.add(i.accountId);
    out.push(i);
  }
  return out;
}
