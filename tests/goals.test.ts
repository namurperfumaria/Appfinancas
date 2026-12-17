import { describe, expect, it } from "vitest";
import type { Goal } from "@/lib/domain/types";
import { emergencyReservePlan, goalProgress, monthsUntil, parseMoneyInput, totalMonthlyContribution } from "@/lib/goals";
import { createKvRepositories, MemoryStore } from "@/lib/repositories";
import { deleteAllData, exportAllData } from "@/lib/services/finance";

const goal = (g: Partial<Goal>): Goal => ({ id: "g1", nome: "Viagem", tipo: "viagem", valorAlvo: 15000, valorAtual: 4200, criadoEm: "2026-12-01T00:00:00Z", ...g });

describe("monthsUntil", () => {
  it("conta meses civis, com mínimo de 1 até o prazo", () => {
    expect(monthsUntil("2026-12-17", "2027-08-31")).toBe(8);
    expect(monthsUntil("2026-12-17", "2026-12-31")).toBe(1);
    expect(monthsUntil("2026-12-17", "2027-01-05")).toBe(1);
    expect(monthsUntil("2026-12-17", "2026-12-16")).toBe(0);
  });
});

describe("goalProgress", () => {
  it("aporte mensal = (alvo − guardado) / meses restantes", () => {
    const p = goalProgress(goal({ prazo: "2027-08-31" }), "2026-12-17");
    expect(p.remaining).toBe(10800);
    expect(p.monthsLeft).toBe(8);
    expect(p.monthlyContribution).toBe(1350);
    expect(p.progress).toBeCloseTo(0.28, 5);
    expect(p.status).toBe("no_prazo");
  });
  it("arredonda centavos", () => {
    expect(goalProgress(goal({ valorAlvo: 1000, valorAtual: 0, prazo: "2027-03-01" }), "2026-12-17").monthlyContribution).toBe(333.33);
  });
  it("concluída, vencida e sem prazo", () => {
    expect(goalProgress(goal({ valorAtual: 16000, prazo: "2027-01-01" }), "2026-12-17")).toMatchObject({ status: "concluida", progress: 1, remaining: 0, monthlyContribution: null });
    expect(goalProgress(goal({ prazo: "2026-11-30" }), "2026-12-17")).toMatchObject({ status: "vencida", monthlyContribution: null, remaining: 10800 });
    expect(goalProgress(goal({}), "2026-12-17")).toMatchObject({ status: "sem_prazo", monthsLeft: null, monthlyContribution: null });
  });
  it("total de aportes ignora metas sem aporte calculado", () => {
    const items = [goal({ prazo: "2027-08-31" }), goal({ id: "g2", valorAlvo: 1200, valorAtual: 0, prazo: "2027-12-31" }), goal({ id: "g3" })].map((g) => goalProgress(g, "2026-12-17"));
    expect(totalMonthlyContribution(items)).toBe(1450);
  });
});

describe("emergencyReservePlan", () => {
  it("meta em meses de custo de vida", () => {
    const r = emergencyReservePlan(18400, 7900, 6);
    expect(r.target).toBe(47400);
    expect(r.remaining).toBe(29000);
    expect(r.monthsCovered).toBe(2.3);
    expect(r.progress).toBeCloseTo(18400 / 47400, 5);
    expect(r.suggestedMonthly).toBeCloseTo(29000 / 12, 2);
    expect(r.status).toBe("parcial");
  });
  it("crítica abaixo de 1 mês, completa ao atingir a meta, sem dados sem custo de vida", () => {
    expect(emergencyReservePlan(500, 4000, 3).status).toBe("critica");
    expect(emergencyReservePlan(13000, 4000, 3)).toMatchObject({ status: "completa", remaining: 0, progress: 1, suggestedMonthly: 0 });
    expect(emergencyReservePlan(1000, 0, 6)).toMatchObject({ status: "sem_dados", monthsCovered: null });
    expect(emergencyReservePlan(1000, 1000, 0).targetMonths).toBe(6);
  });
});

describe("parseMoneyInput", () => {
  it("aceita formatos pt-BR e ponto decimal", () => {
    expect(parseMoneyInput("1.234,56")).toBe(1234.56);
    expect(parseMoneyInput("R$ 300")).toBe(300);
    expect(parseMoneyInput("1234.5")).toBe(1234.5);
    expect(Number.isNaN(parseMoneyInput("abc"))).toBe(true);
    expect(Number.isNaN(parseMoneyInput(""))).toBe(true);
  });
});

describe("GoalRepository (KV)", () => {
  it("cria, atualiza, ordena por prazo, remove e entra no export/exclusão", async () => {
    const repos = createKvRepositories(new MemoryStore());
    await repos.goals.upsert(goal({ id: "a", prazo: "2027-11-30" }));
    await repos.goals.upsert(goal({ id: "b", nome: "Quitar empréstimo", tipo: "quitacao", prazo: "2027-02-28" }));
    await repos.goals.upsert(goal({ id: "a", valorAtual: 5000, prazo: "2027-11-30" }));
    const list = await repos.goals.list();
    expect(list.map((g) => g.id)).toEqual(["b", "a"]);
    expect((await repos.goals.get("a"))?.valorAtual).toBe(5000);
    await expect(repos.goals.upsert(goal({ id: "c", valorAlvo: 0 }))).rejects.toThrow();
    expect((await exportAllData(repos)).goals).toHaveLength(2);
    await repos.goals.remove("b");
    expect(await repos.goals.list()).toHaveLength(1);
    await deleteAllData(repos);
    expect(await repos.goals.list()).toHaveLength(0);
  });
});
