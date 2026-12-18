import { describe, expect, it } from "vitest";
import { invoiceFor, invoices, nextInvoices, cardDays } from "@/lib/metrics/fatura";
import type { Account } from "@/lib/domain/types";

const nu: Account = { id: "nu", nome: "Nubank", tipo: "cartao", diaFechamento: 3, diaVencimento: 10 };
const it2: Account = { id: "it", nome: "Itaú", tipo: "cartao", diaFechamento: 28, diaVencimento: 5 };
const cc: Account = { id: "cc", nome: "Conta", tipo: "corrente" };

describe("fatura do cartão", () => {
  it("compra antes do fechamento entra na fatura do mês", () => {
    expect(invoiceFor("2026-12-02", nu)).toEqual({ month: "2026-12", closing: "2026-12-03", due: "2026-12-10" });
  });
  it("compra depois do fechamento vai para o mês seguinte", () => {
    expect(invoiceFor("2026-12-17", nu)).toEqual({ month: "2027-01", closing: "2027-01-03", due: "2027-01-10" });
  });
  it("vencimento antes do fechamento cai no mês seguinte ao fechamento", () => {
    expect(invoiceFor("2026-12-17", it2)).toEqual({ month: "2027-01", closing: "2026-12-28", due: "2027-01-05" });
    expect(invoiceFor("2026-12-29", it2).due).toBe("2027-02-05");
  });
  it("fevereiro e padrões", () => {
    expect(invoiceFor("2027-02-27", { diaFechamento: 31, diaVencimento: 8 }).closing).toBe("2027-02-28");
    expect(cardDays({})).toEqual({ fechamento: 3, vencimento: 10 });
    expect(cardDays({ diaVencimento: 5 })).toEqual({ fechamento: 28, vencimento: 5 });
  });
  it("soma por fatura, ignora conta corrente e mostra a próxima", () => {
    const txs = [
      { date: "2026-12-01", amount: -100, categoryId: "alimentacao.mercado", accountId: "nu" },
      { date: "2026-12-17", amount: -50, categoryId: "alimentacao.mercado", accountId: "nu" },
      { date: "2026-12-18", amount: -30, categoryId: "transporte.app", accountId: "nu" },
      { date: "2026-12-18", amount: -999, categoryId: "alimentacao.mercado", accountId: "cc" },
    ];
    const all = invoices(txs, [nu, cc], "2026-12-05");
    expect(all.map((i) => [i.month, i.total, i.status])).toEqual([["2026-12", 100, "fechada"], ["2027-01", 80, "aberta"]]);
    expect(nextInvoices(all)[0].month).toBe("2026-12");
    expect(nextInvoices(invoices(txs, [nu], "2026-12-11"))[0].month).toBe("2027-01");
  });
});
