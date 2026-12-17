import { describe, expect, it } from "vitest";
import {
  MemoryStore,
  NotAuthenticatedError,
  ReadOnlyError,
  createRepositories,
  readOnlyRepositories,
  repositoriesKind,
} from "@/lib/repositories";
import { KvTransactionRepository } from "@/lib/repositories/kv";
import { SupabaseTransactionRepository } from "@/lib/repositories/supabase";
import { getDataMode, getSupabaseConfig, isAuthPath, isPublicPath, safeNextPath } from "@/lib/supabase/config";
import { FakeSupabase } from "./fakeSupabase";

const CLOUD = { NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "chave-publica-de-teste" };

describe("modo de dados (variáveis NEXT_PUBLIC_*)", () => {
  it("local sem variáveis, com só uma delas ou com URL inválida", () => {
    expect(getDataMode({})).toBe("local");
    expect(getDataMode({ NEXT_PUBLIC_SUPABASE_URL: CLOUD.NEXT_PUBLIC_SUPABASE_URL })).toBe("local");
    expect(getDataMode({ NEXT_PUBLIC_SUPABASE_ANON_KEY: "x" })).toBe("local");
    expect(getDataMode({ NEXT_PUBLIC_SUPABASE_URL: "  ", NEXT_PUBLIC_SUPABASE_ANON_KEY: " " })).toBe("local");
    expect(getDataMode({ NEXT_PUBLIC_SUPABASE_URL: "abc.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "x" })).toBe("local");
  });
  it("nuvem com as duas variáveis; remove barra final da URL", () => {
    expect(getDataMode(CLOUD)).toBe("nuvem");
    expect(getSupabaseConfig({ ...CLOUD, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co/" })?.url).toBe("https://abc.supabase.co");
  });
  it("sem variáveis no ambiente de teste, o app roda em modo local", () => {
    expect(getDataMode()).toBe("local");
  });
  it("rotas públicas, de autenticação e redirecionamento seguro", () => {
    expect(isPublicPath("/entrar")).toBe(true);
    expect(isPublicPath("/auth/confirm")).toBe(true);
    expect(isPublicPath("/termos")).toBe(true);
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/entrarx")).toBe(false);
    expect(isPublicPath("/consultor")).toBe(false);
    expect(isAuthPath("/cadastro")).toBe(true);
    expect(isAuthPath("/termos")).toBe(false);
    expect(safeNextPath("/metas?x=1")).toBe("/metas?x=1");
    expect(safeNextPath("//evil.com")).toBe("/");
    expect(safeNextPath("https://evil.com")).toBe("/");
    expect(safeNextPath("/\\evil.com")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });
});

describe("fábrica de repositórios", () => {
  it("escolhe Kv no modo local e Supabase no modo nuvem", () => {
    expect(repositoriesKind({})).toBe("kv");
    expect(repositoriesKind(CLOUD)).toBe("supabase");
    const kv = createRepositories({ env: {}, store: new MemoryStore() });
    expect(kv.transactions).toBeInstanceOf(KvTransactionRepository);
    const fake = new FakeSupabase();
    const sb = createRepositories({ env: CLOUD, supabase: () => fake, ownerId: "u1" });
    expect(sb.transactions).toBeInstanceOf(SupabaseTransactionRepository);
  });

  it("modo local não toca no Supabase", async () => {
    let called = false;
    const repos = createRepositories({ env: {}, store: new MemoryStore(), supabase: () => { called = true; return new FakeSupabase(); } });
    await repos.accounts.upsert({ id: "a", nome: "Conta", tipo: "corrente" });
    expect(await repos.accounts.list()).toHaveLength(1);
    expect(called).toBe(false);
  });

  it("modo nuvem usa o usuário da sessão como dono e falha sem sessão", async () => {
    const fake = new FakeSupabase();
    const withSession = Object.assign(fake, {
      auth: { getSession: async () => ({ data: { session: { user: { id: "dono-1" } } } }) },
    });
    const repos = createRepositories({ env: CLOUD, supabase: () => withSession });
    await repos.accounts.upsert({ id: "11111111-1111-4111-8111-111111111111", nome: "C", tipo: "corrente" });
    expect(fake.tables.conta[0].usuario_id).toBe("dono-1");

    const noSession = Object.assign(new FakeSupabase(), { auth: { getSession: async () => ({ data: { session: null } }) } });
    const r2 = createRepositories({ env: CLOUD, supabase: () => noSession });
    await expect(r2.transactions.list()).rejects.toBeInstanceOf(NotAuthenticatedError);
  });

  it("readOnly bloqueia todas as escritas e mantém as leituras", async () => {
    const base = createRepositories({ env: {}, store: new MemoryStore() });
    await base.accounts.upsert({ id: "a", nome: "Conta", tipo: "corrente" });
    const ro = createRepositories({ env: {}, store: new MemoryStore(), readOnly: true });
    await expect(ro.transactions.addMany([])).rejects.toBeInstanceOf(ReadOnlyError);
    const wrapped = readOnlyRepositories(base);
    expect(await wrapped.accounts.list()).toHaveLength(1);
    const writes = [
      () => wrapped.transactions.saveAll([]),
      () => wrapped.transactions.update("x", {}),
      () => wrapped.transactions.remove("x"),
      () => wrapped.transactions.clear(),
      () => wrapped.accounts.upsert({ id: "b", nome: "B", tipo: "corrente" }),
      () => wrapped.accounts.clear(),
      () => wrapped.rules.upsert({ id: "r", merchantKey: "X", categoryId: "y", createdAt: "" }),
      () => wrapped.settings.update({ holderName: "x" }),
      () => wrapped.settings.clear(),
      () => wrapped.goals.upsert({ id: "g", nome: "G", tipo: "outra", valorAlvo: 1, valorAtual: 0, criadoEm: "" }),
      () => wrapped.goals.remove("g"),
    ];
    for (const w of writes) await expect(w()).rejects.toBeInstanceOf(ReadOnlyError);
    expect(await base.accounts.list()).toHaveLength(1);
  });
});
