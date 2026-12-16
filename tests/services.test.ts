import { describe, expect, it } from "vitest";
import { createKvRepositories, MemoryStore } from "@/lib/repositories";
import { correctCategory, deleteAllData, ensureAccount, exportAllData, importStatement } from "@/lib/services/finance";
import { summarizeMonth } from "@/lib/metrics";
import { detectRecurrences } from "@/lib/categorization";
import { publicFile } from "./helpers";

async function setup() {
  const repos = createKvRepositories(new MemoryStore());
  await repos.settings.update({ holderName: "Carla Exemplo" });
  await ensureAccount({ id: "nu", nome: "Nubank", tipo: "corrente" }, repos);
  await ensureAccount({ id: "itau", nome: "Itaú", tipo: "corrente" }, repos);
  const a = await importStatement("nubank.csv", publicFile("exemplos/nubank-conta-exemplo.csv"), "nu", { repos });
  const b = await importStatement("itau.ofx", publicFile("exemplos/itau-conta-exemplo.ofx"), "itau", { repos });
  return { repos, a, b };
}

describe("fluxo completo com os dados de exemplo", () => {
  it("importa, categoriza > 90% e não duplica na reimportação", async () => {
    const { repos, a, b } = await setup();
    expect(a.added + b.added).toBe(144);
    const all = await repos.transactions.list();
    const auto = all.filter((t) => t.categorySource !== "fallback").length / all.length;
    expect(auto).toBeGreaterThan(0.9);
    const again = await importStatement("itau.ofx", publicFile("exemplos/itau-conta-exemplo.ofx"), "itau", { repos });
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(b.added);
    expect((await repos.accounts.get("itau"))?.saldo).toBeTypeOf("number");
  });

  it("transferência Itaú → Nubank fica neutra e métricas fazem sentido", async () => {
    const { repos } = await setup();
    const nov = await repos.transactions.list({ month: "2026-11" });
    const transfers = nov.filter((t) => t.categoryId === "transferencias.entre_contas");
    expect(transfers).toHaveLength(2);
    const s = summarizeMonth(nov, "2026-11");
    expect(s.income).toBeGreaterThan(9800);
    expect(s.expenses).toBeGreaterThan(5000);
    expect(s.expenses).toBeLessThan(s.income);
    const subs = detectRecurrences(await repos.transactions.list()).filter((r) => r.isSubscription).map((r) => r.merchant);
    expect(subs).toEqual(expect.arrayContaining(["Netflix", "Spotify"]));
  });

  it("corrigir com 'lembrar' cria regra e reaplica ao estabelecimento", async () => {
    const { repos } = await setup();
    const loja = (await repos.transactions.list({ search: "LOJADOBAIRRO" }))!;
    expect(loja.length).toBe(4);
    expect(loja[0].categoryId).toBe("a_classificar.geral");
    const n = await correctCategory(loja[0].id, "compras.casa", true, repos);
    expect(n).toBe(4);
    const after = await repos.transactions.list({ search: "LOJADOBAIRRO" });
    expect(after.every((t) => t.categoryId === "compras.casa" && t.categorySource === "usuario")).toBe(true);
    expect(await repos.rules.list()).toHaveLength(1);
    // nova importação já usa a regra
    await importStatement("novo.csv", "Data,Valor,Identificador,Descrição\n16/12/2026,-30.00,zz1,Compra no débito - MP*LOJADOBAIRRO", "nu", { repos });
    const novo = (await repos.transactions.list({ search: "LOJADOBAIRRO", month: "2026-12" })).find((t) => t.fitId === "zz1");
    expect(novo?.categoryId).toBe("compras.casa");
  });

  it("corrigir sem 'lembrar' altera só o lançamento", async () => {
    const { repos } = await setup();
    const [first] = await repos.transactions.list({ search: "LOJADOBAIRRO" });
    await correctCategory(first.id, "compras.presentes", false, repos);
    const after = await repos.transactions.list({ search: "LOJADOBAIRRO" });
    expect(after.filter((t) => t.categoryId === "compras.presentes")).toHaveLength(1);
  });

  it("exporta e exclui todos os dados (LGPD)", async () => {
    const { repos } = await setup();
    const dump = await exportAllData(repos);
    expect(dump.transactions.length).toBe(144);
    await deleteAllData(repos);
    expect(await repos.transactions.list()).toHaveLength(0);
    expect(await repos.accounts.list()).toHaveLength(0);
  });
});
