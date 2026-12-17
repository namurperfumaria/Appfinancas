import { describe, expect, it } from "vitest";
import type { Account, Goal, Transaction, UserRule } from "@/lib/domain/types";
import {
  accountToRow,
  createSupabaseRepositories,
  goalToRow,
  rowToAccount,
  rowToGoal,
  rowToRule,
  rowToSettings,
  rowToTransaction,
  ruleToRow,
  settingsPatchToRow,
  transactionToRow,
  SupabaseRepositoryError,
} from "@/lib/repositories/supabase";
import { deterministicUuid, isUuid, sha1Hex, toDbId } from "@/lib/repositories/ids";
import { importStatement, correctCategory, ensureAccount } from "@/lib/services/finance";
import { readOnlyRepositories, ReadOnlyError } from "@/lib/repositories";
import { FakeSupabase } from "./fakeSupabase";
import { fixture } from "./helpers";

const OWNER = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ACC = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

const sampleTx = (over: Partial<Transaction> = {}): Transaction => ({
  id: "6ba7b810-9dad-41d1-80b4-00c04fd430c8",
  date: "2026-11-05",
  description: "PAG*IFOOD SAO PAULO",
  amount: -45.9,
  accountId: ACC,
  fitId: "FIT123",
  normalizedDescription: "IFOOD SAO PAULO",
  merchantKey: "IFOOD",
  merchant: "iFood",
  categoryId: "alimentacao.delivery",
  categorySource: "regra",
  dedupKey: "fit:FIT123",
  importId: "imp-local-1",
  createdAt: "2026-11-06T10:00:00.000Z",
  recurring: true,
  ...over,
});

describe("ids: domínio → uuid do Postgres", () => {
  it("SHA-1 correto (vetores conhecidos)", () => {
    expect(sha1Hex("")).toBe("da39a3ee5e6b4b0d3255bfef95601890afd80709");
    expect(sha1Hex("abc")).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(sha1Hex("a".repeat(1000))).toBe("291e9a6c66994949b57ba5e650361e98fc36b1ba");
  });
  it("UUID passa direto; id legível vira uuid v5 determinístico por dono", () => {
    expect(toDbId(ACC.toUpperCase(), OWNER)).toBe(ACC);
    const a = toDbId("exemplo-nubank", OWNER);
    expect(isUuid(a)).toBe(true);
    expect(a[14]).toBe("5");
    expect(toDbId("exemplo-nubank", OWNER)).toBe(a);
    expect(toDbId("exemplo-nubank", "outro-dono")).not.toBe(a);
    expect(deterministicUuid("x")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("mapeamento linha ↔ domínio", () => {
  it("transação ida e volta (colunas de supabase/schema.sql)", () => {
    const t = sampleTx();
    const row = transactionToRow(t, OWNER);
    expect(row).toMatchObject({
      id: t.id,
      usuario_id: OWNER,
      conta_id: ACC,
      data: "2026-11-05",
      descricao: "PAG*IFOOD SAO PAULO",
      descricao_normalizada: "IFOOD SAO PAULO",
      valor: -45.9,
      categoria_id: "alimentacao.delivery",
      origem_categoria: "regra",
      estabelecimento_chave: "IFOOD",
      estabelecimento_nome: "iFood",
      fit_id: "FIT123",
      chave_dedup: "fit:FIT123",
      recorrente: true,
      extraordinaria: false,
      criado_em: "2026-11-06T10:00:00.000Z",
    });
    expect(isUuid(row.importacao_id)).toBe(true);
    const back = rowToTransaction({ ...row, valor: "-45.90" });
    expect(back).toEqual({ ...t, importId: row.importacao_id });
  });

  it("campos opcionais ausentes não viram undefined explícito; origem desconhecida cai em regra", () => {
    const row = transactionToRow(sampleTx({ fitId: undefined, importId: undefined, recurring: undefined }), OWNER);
    expect(row.fit_id).toBeNull();
    const back = rowToTransaction(row);
    expect("fitId" in back).toBe(false);
    expect("recurring" in back).toBe(false);
    expect(rowToTransaction({ ...row, origem_categoria: "ia" }).categorySource).toBe("regra");
    expect(rowToTransaction({ ...row, origem_categoria: "consultor" }).categorySource).toBe("usuario");
  });

  it("conta, regra e meta ida e volta", () => {
    const acc: Account = { id: ACC, nome: "Nubank", banco: "Nubank", tipo: "corrente", saldo: 1234.56, ehReserva: true };
    expect(rowToAccount({ ...accountToRow(acc, OWNER), saldo: "1234.56" })).toEqual(acc);
    const min: Account = { id: ACC, nome: "Itaú", tipo: "cartao" };
    expect(rowToAccount(accountToRow(min, OWNER))).toEqual(min);

    const rule: UserRule = { id: ACC, merchantKey: "JOAO SILVA", direction: "debito", categoryId: "moradia.diarista", merchant: "Diarista", createdAt: "2026-11-01T00:00:00.000Z", author: "usuario" };
    const rrow = ruleToRow(rule, OWNER);
    expect(rrow).toMatchObject({ usuario_id: OWNER, consultor_id: null, estabelecimento_chave: "JOAO SILVA", sentido: "debito", nome_estabelecimento: "Diarista" });
    expect(rowToRule(rrow)).toEqual(rule);
    expect(rowToRule({ ...rrow, usuario_id: null, consultor_id: OWNER }).author).toBe("consultor");

    const goal: Goal = { id: ACC, nome: "Viagem", tipo: "viagem", valorAlvo: 15000, valorAtual: 2500.5, prazo: "2027-07-01", criadoEm: "2026-12-01T00:00:00.000Z" };
    expect(rowToGoal({ ...goalToRow(goal, OWNER), valor_alvo: "15000.00", valor_atual: "2500.50" })).toEqual(goal);
  });

  it("configurações ↔ colunas de usuario", () => {
    expect(rowToSettings(null)).toEqual({});
    expect(
      rowToSettings({ nome_titular_pix: "CARLA", saldo_reserva: "18000.00", meta_reserva_meses: 12, meta_necessidades: "0.5000", meta_desejos: 0.3, meta_poupanca: 0.2, tema: "dark" }),
    ).toEqual({ holderName: "CARLA", reserveBalance: 18000, reserveTargetMonths: 12, targets: { necessidades: 0.5, desejos: 0.3, poupanca: 0.2 }, theme: "dark" });
    // chave presente com undefined limpa; chave ausente não mexe
    expect(settingsPatchToRow({ holderName: undefined, reserveBalance: 10 })).toEqual({ nome_titular_pix: null, saldo_reserva: 10 });
    expect(settingsPatchToRow({ reserveTargetMonths: 3 })).toEqual({ meta_reserva_meses: 3 });
    expect(settingsPatchToRow({ targets: { necessidades: 0.6, desejos: 0.2, poupanca: 0.2 } })).toEqual({ meta_necessidades: 0.6, meta_desejos: 0.2, meta_poupanca: 0.2 });
  });
});

function setup(owner = OWNER, opts: { pageSize?: number } = {}) {
  const db = new FakeSupabase();
  db.tables.usuario.push({ id: owner, nome: "Carla", email: "c@x.dev", meta_reserva_meses: 6, meta_necessidades: 0.5, meta_desejos: 0.3, meta_poupanca: 0.2 });
  return { db, repos: createSupabaseRepositories(db, { ownerId: owner, pageSize: opts.pageSize }) };
}

describe("SupabaseRepositories com cliente simulado", () => {
  it("lista com filtros, paginação além do limite do PostgREST e ordem igual à do Kv", async () => {
    const { db, repos } = setup(OWNER, { pageSize: 2 });
    await repos.accounts.upsert({ id: ACC, nome: "Conta", tipo: "corrente" });
    const txs = [
      sampleTx({ id: "a0000000-0000-4000-8000-000000000001", date: "2026-11-05", description: "B", dedupKey: "1" }),
      sampleTx({ id: "a0000000-0000-4000-8000-000000000002", date: "2026-11-05", description: "A", dedupKey: "2", categoryId: "alimentacao.supermercado", merchant: "Pão de Açúcar", normalizedDescription: "PAO DE ACUCAR" }),
      sampleTx({ id: "a0000000-0000-4000-8000-000000000003", date: "2026-10-30", description: "C", dedupKey: "3", categoryId: "receitas.salario" }),
      sampleTx({ id: "a0000000-0000-4000-8000-000000000004", date: "2026-12-01", description: "D", dedupKey: "4" }),
      sampleTx({ id: "a0000000-0000-4000-8000-000000000005", date: "2026-11-30", description: "E", dedupKey: "5", categoryId: "alimentacaox.outro" }),
    ];
    await repos.transactions.addMany(txs);
    const all = await repos.transactions.list();
    expect(all.map((t) => t.description)).toEqual(["D", "E", "A", "B", "C"]);
    // 5 linhas com páginas de 2 → 3 requisições de leitura
    expect(db.calls.filter((c) => c.table === "transacao" && c.op === "select").map((c) => c.range)).toEqual([[0, 1], [2, 3], [4, 5]]);
    expect((await repos.transactions.list({ month: "2026-11" })).map((t) => t.description)).toEqual(["E", "A", "B"]);
    expect((await repos.transactions.list({ categoryId: "alimentacao" })).map((t) => t.description)).toEqual(["D", "A", "B"]);
    expect((await repos.transactions.list({ search: "pao de" })).map((t) => t.description)).toEqual(["A"]);
    expect((await repos.transactions.get(txs[0].id))?.description).toBe("B");
    expect(await repos.transactions.dedupKeys(ACC)).toEqual(new Set(["1", "2", "3", "4", "5"]));
  });

  it("toda consulta filtra pelo dono (usuario_id) e não enxerga outro titular", async () => {
    const { db, repos } = setup();
    await repos.accounts.upsert({ id: ACC, nome: "Minha", tipo: "corrente" });
    db.tables.conta.push({ id: "b0000000-0000-4000-8000-000000000001", usuario_id: "outro", nome: "Alheia", tipo: "corrente", eh_reserva: false });
    expect((await repos.accounts.list()).map((a) => a.nome)).toEqual(["Minha"]);
    expect(db.calls.filter((c) => c.op === "select").every((c) => c.filters.some((f) => f.startsWith("usuario_id=eq.") || f.startsWith("id=eq.")))).toBe(true);
  });

  it("addMany ignora chave_dedup repetida na mesma conta (on conflict do nothing)", async () => {
    const { db, repos } = setup();
    await repos.accounts.upsert({ id: ACC, nome: "Conta", tipo: "corrente" });
    await repos.transactions.addMany([sampleTx()]);
    await repos.transactions.addMany([sampleTx({ id: "c0000000-0000-4000-8000-000000000009" })]);
    expect(db.tables.transacao).toHaveLength(1);
  });

  it("saveAll substitui o conjunto (upsert + remove ausentes) e update aplica o patch", async () => {
    const { db, repos } = setup();
    await repos.accounts.upsert({ id: ACC, nome: "Conta", tipo: "corrente" });
    const t1 = sampleTx({ id: "d0000000-0000-4000-8000-000000000001", dedupKey: "1" });
    const t2 = sampleTx({ id: "d0000000-0000-4000-8000-000000000002", dedupKey: "2" });
    await repos.transactions.addMany([t1, t2]);
    await repos.transactions.saveAll([{ ...t1, categoryId: "lazer.bares" }]);
    expect(db.tables.transacao.map((r) => [r.id, r.categoria_id])).toEqual([[t1.id, "lazer.bares"]]);
    const up = await repos.transactions.update(t1.id, { categoryId: "alimentacao.restaurante", categorySource: "manual", extraordinary: true });
    expect(up).toMatchObject({ categoryId: "alimentacao.restaurante", categorySource: "manual", extraordinary: true });
    await repos.transactions.remove(t1.id);
    expect(db.tables.transacao).toHaveLength(0);
  });

  it("regras: substitui a do mesmo estabelecimento + sentido (como no Kv)", async () => {
    const { db, repos } = setup();
    await repos.rules.upsert({ id: "r1", merchantKey: "JOAO", direction: "debito", categoryId: "moradia.diarista", createdAt: "2026-11-01T00:00:00Z" });
    await repos.rules.upsert({ id: "r2", merchantKey: "JOAO", direction: "credito", categoryId: "receitas.outras", createdAt: "2026-11-02T00:00:00Z" });
    await repos.rules.upsert({ id: "r3", merchantKey: "JOAO", direction: "debito", categoryId: "filhos.baba", createdAt: "2026-11-03T00:00:00Z" });
    const list = await repos.rules.list();
    expect(list.map((r) => [r.direction, r.categoryId])).toEqual([["credito", "receitas.outras"], ["debito", "filhos.baba"]]);
    expect(db.tables.regra_usuario.every((r) => isUuid(r.id as string))).toBe(true);
  });

  it("configurações e metas", async () => {
    const { db, repos } = setup();
    expect(await repos.settings.get()).toEqual({ reserveTargetMonths: 6, targets: { necessidades: 0.5, desejos: 0.3, poupanca: 0.2 } });
    expect(await repos.settings.update({ holderName: "Carla Exemplo", reserveBalance: 18000 })).toMatchObject({ holderName: "Carla Exemplo", reserveBalance: 18000 });
    expect(db.tables.usuario[0]).toMatchObject({ nome_titular_pix: "Carla Exemplo", saldo_reserva: 18000 });
    await repos.settings.clear();
    expect((await repos.settings.get()).holderName).toBeUndefined();

    await repos.goals.upsert({ id: "meta-local", nome: "Carro", tipo: "compra", valorAlvo: 30000, valorAtual: 0, criadoEm: "2026-12-01T00:00:00Z" });
    await repos.goals.upsert({ id: "meta-2", nome: "Viagem", tipo: "viagem", valorAlvo: 8000, valorAtual: 100, prazo: "2027-03-01", criadoEm: "2026-12-02T00:00:00Z" });
    expect((await repos.goals.list()).map((g) => g.nome)).toEqual(["Viagem", "Carro"]);
    expect((await repos.goals.get("meta-local"))?.nome).toBe("Carro");
    await expect(repos.goals.upsert({ id: "x", nome: "Zero", tipo: "outra", valorAlvo: 0, valorAtual: 0, criadoEm: "" })).rejects.toThrow(/maior que zero/);
    await repos.goals.remove("meta-local");
    expect(await repos.goals.list()).toHaveLength(1);
  });

  it("erros do banco viram mensagem clara", async () => {
    const { repos } = setup();
    // conta inexistente → violação de chave estrangeira
    await expect(repos.transactions.addMany([sampleTx()])).rejects.toBeInstanceOf(SupabaseRepositoryError);
    await expect(repos.transactions.addMany([sampleTx()])).rejects.toThrow(/Não foi possível salvar os lançamentos/);
  });

  it("casos de uso existentes funcionam sobre o Supabase (importar, ids legíveis, corrigir categoria)", async () => {
    const { db, repos } = setup();
    await ensureAccount({ id: "exemplo-nubank", nome: "Nubank (exemplo)", tipo: "corrente" }, repos);
    await ensureAccount({ id: "exemplo-nubank", nome: "Nubank (exemplo)", tipo: "corrente" }, repos); // idempotente
    expect(db.tables.conta).toHaveLength(1);
    const first = await importStatement("nubank.csv", fixture("nubank-conta.csv"), "exemplo-nubank", { repos });
    expect(first.added).toBeGreaterThan(0);
    const again = await importStatement("nubank.csv", fixture("nubank-conta.csv"), "exemplo-nubank", { repos });
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(first.added);
    const list = await repos.transactions.list();
    expect(list).toHaveLength(first.added);
    expect(new Set(list.map((t) => t.accountId))).toEqual(new Set([toDbId("exemplo-nubank", OWNER)]));
    const target = list.find((t) => t.amount < 0)!;
    await correctCategory(target.id, "lazer.hobbies", true, repos);
    const after = await repos.transactions.list();
    expect(after.filter((t) => t.merchantKey === target.merchantKey).every((t) => t.categoryId === "lazer.hobbies")).toBe(true);
    expect((await repos.rules.list()).some((r) => r.merchantKey === target.merchantKey)).toBe(true);
  });

  it("modo consultor: repositório do cliente somente leitura", async () => {
    const { repos } = setup();
    await repos.accounts.upsert({ id: ACC, nome: "Conta", tipo: "corrente" });
    const ro = readOnlyRepositories(repos);
    expect(await ro.accounts.list()).toHaveLength(1);
    await expect(ro.accounts.remove(ACC)).rejects.toBeInstanceOf(ReadOnlyError);
  });
});
