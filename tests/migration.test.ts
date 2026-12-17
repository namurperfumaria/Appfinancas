import { describe, expect, it } from "vitest";
import { createKvRepositories, MemoryStore } from "@/lib/repositories";
import { createSupabaseRepositories } from "@/lib/repositories/supabase";
import { hasLocalData, localDataStats, mergeSettings, migrateLocalToCloud } from "@/lib/repositories/migration";
import { importStatement, ensureAccount } from "@/lib/services/finance";
import { FakeSupabase } from "./fakeSupabase";
import { fixture } from "./helpers";

const OWNER = "0f8fad5b-d9cb-469f-a165-70867728950e";

async function localWithData() {
  const local = createKvRepositories(new MemoryStore());
  await ensureAccount({ id: "exemplo-nubank", nome: "Nubank", tipo: "corrente" }, local);
  await ensureAccount({ id: "exemplo-itau", nome: "Itaú", tipo: "corrente" }, local);
  await importStatement("nubank.csv", fixture("nubank-conta.csv"), "exemplo-nubank", { repos: local });
  await importStatement("itau.ofx", fixture("itau-sgml.ofx"), "exemplo-itau", { repos: local });
  await local.rules.upsert({ id: "r-local", merchantKey: "JOAO", direction: "debito", categoryId: "moradia.diarista", createdAt: "2026-11-01T00:00:00Z" });
  await local.goals.upsert({ id: "meta-1", nome: "Viagem", tipo: "viagem", valorAlvo: 8000, valorAtual: 500, criadoEm: "2026-12-01T00:00:00Z" });
  await local.settings.update({ holderName: "Carla Exemplo", reserveBalance: 18000, reserveTargetMonths: 12 });
  return local;
}

function cloud() {
  const db = new FakeSupabase();
  db.tables.usuario.push({ id: OWNER, nome: "Carla", email: "c@x.dev", meta_reserva_meses: 6, meta_necessidades: 0.5, meta_desejos: 0.3, meta_poupanca: 0.2 });
  return { db, repos: createSupabaseRepositories(db, { ownerId: OWNER }) };
}

describe("migração localStorage → nuvem", () => {
  it("detecta dados locais", async () => {
    expect(hasLocalData(await localDataStats(createKvRepositories(new MemoryStore())))).toBe(false);
    const s = await localDataStats(await localWithData());
    expect(hasLocalData(s)).toBe(true);
    expect(s.accounts).toBe(2);
  });

  it("envia contas, lançamentos, regras, metas e configurações", async () => {
    const local = await localWithData();
    const { db, repos } = cloud();
    const localTx = await local.transactions.list();
    const res = await migrateLocalToCloud(local, repos);
    expect(res).toMatchObject({ accounts: 2, transactions: localTx.length, duplicates: 0, rules: 1, goals: 1, settings: true });
    expect(db.tables.conta).toHaveLength(2);
    expect(db.tables.transacao).toHaveLength(localTx.length);
    const cloudTx = await repos.transactions.list();
    // mesmo conteúdo (ids de conta convertidos para uuid)
    expect(cloudTx.map((t) => `${t.date}|${t.amount}|${t.dedupKey}|${t.categoryId}`).sort()).toEqual(
      localTx.map((t) => `${t.date}|${t.amount}|${t.dedupKey}|${t.categoryId}`).sort(),
    );
    expect(await repos.settings.get()).toMatchObject({ holderName: "Carla Exemplo", reserveBalance: 18000, reserveTargetMonths: 12 });
  });

  it("deduplica por chave_dedup: reenviar não duplica e dados já na nuvem são preservados", async () => {
    const local = await localWithData();
    const { db, repos } = cloud();
    await migrateLocalToCloud(local, repos);
    const n = db.tables.transacao.length;
    const again = await migrateLocalToCloud(local, repos);
    expect(again.transactions).toBe(0);
    expect(again.duplicates).toBe(n);
    expect(again.rules).toBe(0);
    expect(again.goals).toBe(0);
    expect(again.settings).toBe(false);
    expect(db.tables.transacao).toHaveLength(n);
    expect(db.tables.meta).toHaveLength(1);
  });

  it("importação parcial na nuvem: só o que falta sobe; regra da nuvem prevalece", async () => {
    const local = await localWithData();
    const { db, repos } = cloud();
    await ensureAccount({ id: "exemplo-nubank", nome: "Nubank", tipo: "corrente" }, repos);
    const nubank = await importStatement("nubank.csv", fixture("nubank-conta.csv"), "exemplo-nubank", { repos });
    await repos.rules.upsert({ id: "r-nuvem", merchantKey: "JOAO", direction: "debito", categoryId: "filhos.baba", createdAt: "2026-12-01T00:00:00Z" });
    await repos.settings.update({ holderName: "Nome na nuvem" });
    const total = (await local.transactions.list()).length;
    const res = await migrateLocalToCloud(local, repos);
    expect(res.duplicates).toBe(nubank.added);
    expect(res.transactions).toBe(total - nubank.added);
    expect(db.tables.transacao).toHaveLength(total);
    expect((await repos.rules.list()).map((r) => r.categoryId)).toEqual(["filhos.baba"]);
    expect((await repos.settings.get()).holderName).toBe("Nome na nuvem");
  });

  it("lançamento de conta que não existe mais localmente ganha uma conta genérica", async () => {
    const local = await localWithData();
    await local.accounts.remove("exemplo-itau");
    const { db, repos } = cloud();
    await migrateLocalToCloud(local, repos);
    expect(db.tables.conta.map((c) => c.nome).sort()).toEqual(["Conta importada", "Nubank"]);
  });

  it("mergeSettings só preenche o que está vazio ou no padrão", () => {
    expect(mergeSettings({ holderName: "A", reserveBalance: 10, reserveTargetMonths: 3, theme: "dark" }, { reserveTargetMonths: 6 })).toEqual({
      holderName: "A",
      reserveBalance: 10,
      reserveTargetMonths: 3,
      theme: "dark",
    });
    expect(mergeSettings({ holderName: "A", reserveTargetMonths: 3 }, { holderName: "B", reserveTargetMonths: 12 })).toEqual({});
    expect(mergeSettings({ targets: { necessidades: 0.6, desejos: 0.2, poupanca: 0.2 } }, { targets: { necessidades: 0.5, desejos: 0.3, poupanca: 0.2 } })).toEqual({
      targets: { necessidades: 0.6, desejos: 0.2, poupanca: 0.2 },
    });
  });
});
