import { describe, expect, it } from "vitest";
import { createKvRepositories, MemoryStore } from "@/lib/repositories";
import { ensureAccount } from "@/lib/services/finance";
import { addManualEntry, addMonths, buildManualEntries, deleteEntry, editEntry, suggestCategory, todayISO } from "@/lib/services/manual";
import { summarizeMonth } from "@/lib/metrics";

async function setup() {
  const repos = createKvRepositories(new MemoryStore());
  await ensureAccount({ id: "conta", nome: "Minha conta", tipo: "corrente" }, repos);
  await ensureAccount({ id: "cartao", nome: "Cartão", tipo: "cartao" }, repos);
  return repos;
}

describe("lançamento manual", () => {
  it("datas: soma meses sem passar do fim do mês e hoje em São Paulo", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 2)).toBe("2027-02-15");
    expect(todayISO(new Date("2026-12-18T02:00:00Z"))).toBe("2026-12-17");
  });

  it("sugere categoria pela descrição e nunca 'transferência' para um gasto", () => {
    expect(suggestCategory("Mercado Angeloni", "saida").categoryId).toBe("alimentacao.supermercado");
    expect(suggestCategory("iFood", "saida").categoryId).toBe("alimentacao.delivery");
    expect(suggestCategory("Pix enviado João", "saida").categoryId).toBe("a_classificar.geral");
    expect(suggestCategory("Salário", "entrada").categoryId).toBe("receitas.salario");
  });

  it("gasto simples entra como saída e conta nas despesas do mês", async () => {
    const repos = await setup();
    const [t] = await addManualEntry({ kind: "saida", amount: 52.3, description: "Farmácia", date: "2026-12-10", accountId: "conta" }, repos);
    expect(t.amount).toBe(-52.3);
    await addManualEntry({ kind: "entrada", amount: 5000, description: "Salário", date: "2026-12-05", accountId: "conta" }, repos);
    const s = summarizeMonth(await repos.transactions.list(), "2026-12");
    expect(s.income).toBe(5000);
    expect(s.expenses).toBeCloseTo(52.3);
  });

  it("compra parcelada gera uma parcela por mês e os centavos fecham", () => {
    const txs = buildManualEntries({ kind: "saida", amount: 100, description: "Tênis", date: "2026-12-20", accountId: "cartao", installments: 3 });
    expect(txs.map((t) => [t.date, t.description, t.amount])).toEqual([
      ["2026-12-20", "Tênis (1/3)", -33.34],
      ["2027-01-20", "Tênis (2/3)", -33.33],
      ["2027-02-20", "Tênis (3/3)", -33.33],
    ]);
    expect(new Set(txs.map((t) => t.importId)).size).toBe(1);
    expect(new Set(txs.map((t) => t.dedupKey)).size).toBe(3);
  });

  it("gasto fixo repete o mesmo valor todo mês", () => {
    const txs = buildManualEntries({ kind: "saida", amount: 1500, description: "Aluguel", date: "2026-12-05", accountId: "conta", repeatMonths: 12 });
    expect(txs).toHaveLength(12);
    expect(txs.every((t) => t.amount === -1500 && t.recurring)).toBe(true);
    expect(txs[11].date).toBe("2027-11-05");
    expect(txs[0].categoryId).toBe("moradia.aluguel");
  });

  it("valida o que foi digitado", () => {
    const base = { kind: "saida" as const, amount: 10, description: "X", date: "2026-12-01", accountId: "conta" };
    expect(() => buildManualEntries({ ...base, amount: 0 })).toThrow(/valor/);
    expect(() => buildManualEntries({ ...base, description: " " })).toThrow(/descrição/);
    expect(() => buildManualEntries({ ...base, installments: 2, repeatMonths: 2 })).toThrow(/não os dois/);
  });

  it("categoria escolhida pelo cliente vale e pode ser lembrada", async () => {
    const repos = await setup();
    await addManualEntry({ kind: "saida", amount: 80, description: "Dona Maria", date: "2026-12-01", accountId: "conta", categoryId: "casa.servicos_domesticos", rememberCategory: true }, repos);
    const [t] = await repos.transactions.list();
    expect(t.categoryId).toBe("casa.servicos_domesticos");
    expect(t.categorySource).toBe("manual");
    const [t2] = await addManualEntry({ kind: "saida", amount: 80, description: "Dona Maria", date: "2026-12-08", accountId: "conta" }, repos);
    expect(t2.categoryId).toBe("casa.servicos_domesticos");
  });

  it("edita e exclui: só este, este e os próximos, ou todos", async () => {
    const repos = await setup();
    const txs = await addManualEntry({ kind: "saida", amount: 100, description: "Academia", date: "2026-10-10", accountId: "conta", repeatMonths: 4 }, repos);
    expect(await editEntry(txs[1].id, { amount: 120 }, "next", repos)).toBe(3);
    let all = (await repos.transactions.list()).sort((a, b) => a.date.localeCompare(b.date));
    expect(all.map((t) => t.amount)).toEqual([-100, -120, -120, -120]);
    await editEntry(txs[0].id, { description: "Academia Smart", date: "2026-10-12" }, "one", repos);
    all = (await repos.transactions.list()).sort((a, b) => a.date.localeCompare(b.date));
    expect(all[0].description).toBe("Academia Smart");
    expect(all[0].date).toBe("2026-10-12");
    expect(await deleteEntry(txs[2].id, "next", repos)).toBe(2);
    expect(await repos.transactions.list()).toHaveLength(2);
    expect(await deleteEntry(txs[0].id, "all", repos)).toBe(2);
    expect(await repos.transactions.list()).toHaveLength(0);
  });

  it("editar parcela mantém o (n/N) na descrição", async () => {
    const repos = await setup();
    const txs = await addManualEntry({ kind: "saida", amount: 300, description: "Geladeira", date: "2026-12-01", accountId: "cartao", installments: 3 }, repos);
    await editEntry(txs[0].id, { description: "Geladeira Brastemp" }, "all", repos);
    const all = (await repos.transactions.list()).map((t) => t.description).sort();
    expect(all).toEqual(["Geladeira Brastemp (1/3)", "Geladeira Brastemp (2/3)", "Geladeira Brastemp (3/3)"]);
  });
});
