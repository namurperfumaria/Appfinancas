import { describe, expect, it } from "vitest";
import {
  costOfLiving,
  dailySpending,
  debtCommitment,
  emergencyReserveMonths,
  monthlyCashFlow,
  projectMonth,
  rule503020,
  savingsBand,
  savingsRate,
  spendingByCategory,
  summarizeMonth,
} from "@/lib/metrics";
import { detectDuplicateCharges, detectRecurrences } from "@/lib/categorization";
import { tx } from "./helpers";

// Mês fictício: R = 10.000; necessidades 4.000; desejos 2.000; aporte 1.000; fatura e transferência neutras.
const nov = [
  tx("2026-11-05", "PAGTO SALARIO", 10000),
  tx("2026-11-10", "ALUGUEL APTO", -3000), // necessidades
  tx("2026-11-12", "CARREFOUR", -1000), // necessidades
  tx("2026-11-15", "RESTAURANTE BOM", -1200), // necessidades (alimentação)
  tx("2026-11-03", "NETFLIX.COM", -100), // desejos
  tx("2026-11-20", "RENNER", -1900), // desejos
  tx("2026-11-21", "ESTORNO COMPRA", 0.01), // receita (reembolso sem loja conhecida) — irrelevante
  tx("2026-11-20", "TESOURO DIRETO", -1000), // aporte
  tx("2026-11-28", "PAGAMENTO FATURA CARTAO", -2500), // neutro
  tx("2026-11-29", "TRANSF ENTRE CONTAS", -700), // neutro
];

describe("resumo mensal e fluxo de caixa", () => {
  it("calcula R, D, aportes, fluxo e sobra (neutros fora)", () => {
    const s = summarizeMonth(nov, "2026-11");
    expect(s.income).toBe(10000.01);
    expect(s.expenses).toBe(7200);
    expect(s.investments).toBe(1000);
    expect(s.cashFlow).toBe(2800.01);
    expect(s.available).toBe(1800.01);
  });

  it("estorno em categoria de despesa reduz a despesa", () => {
    const s = summarizeMonth([tx("2026-11-01", "UBER *TRIP", -50), tx("2026-11-02", "UBER *TRIP", 20)], "2026-11");
    expect(s.expenses).toBe(30);
  });

  it("'ESTORNO <loja>' volta para a categoria da compra e reduz a despesa", () => {
    const s = summarizeMonth([tx("2026-11-01", "RENNER", -200), tx("2026-11-03", "ESTORNO RENNER", 80)], "2026-11");
    expect(s.expenses).toBe(120);
    expect(s.income).toBe(0);
  });

  it("crédito 'A classificar' não vira estorno", () => {
    const s = summarizeMonth([tx("2026-11-01", "LOJA XPTO", -50), tx("2026-11-02", "DEPOSITO XPTO", 20)], "2026-11");
    expect(s.expenses).toBe(50);
    expect(s.income).toBe(0);
  });

  it("série mensal ordenada", () => {
    const series = monthlyCashFlow([...nov, tx("2026-10-05", "PAGTO SALARIO", 9000), tx("2026-10-06", "SABESP", -100)]);
    expect(series.map((m) => m.month)).toEqual(["2026-10", "2026-11"]);
    expect(series[0].cashFlow).toBe(8900);
  });
});

describe("taxa de poupança", () => {
  it("(R − D) / R com faixas", () => {
    expect(savingsRate({ income: 10000, expenses: 7200 })).toBeCloseTo(0.28);
    expect(savingsRate({ income: 0, expenses: 100 })).toBeNull();
    expect(savingsBand(-0.1)).toBe("negativa");
    expect(savingsBand(0.05)).toBe("atencao");
    expect(savingsBand(0.15)).toBe("bom");
    expect(savingsBand(0.25)).toBe("otimo");
    expect(savingsBand(null)).toBeNull();
  });
});

describe("50/30/20", () => {
  it("usa grupo503020 das categorias", () => {
    const r = rule503020(nov, "2026-11");
    expect(r.necessidades).toBe(5200);
    expect(r.desejos).toBe(2000);
    expect(r.poupanca).toBeCloseTo(2800.01);
    expect(r.pct.necessidades).toBeCloseTo(0.52, 2);
    expect(r.pct.desejos).toBeCloseTo(0.2, 2);
    expect(r.ok).toEqual({ necessidades: false, desejos: true, poupanca: true });
  });
  it("metas ajustáveis (60/20/20)", () => {
    const r = rule503020(nov, "2026-11", { necessidades: 0.6, desejos: 0.2, poupanca: 0.2 });
    expect(r.ok?.necessidades).toBe(true);
  });
  it("sem receita → percentuais nulos", () => {
    expect(rule503020([tx("2026-11-01", "SABESP", -10)], "2026-11").pct.necessidades).toBeNull();
  });
});

describe("gastos por categoria e por dia", () => {
  it("agrupa por categoria raiz, ordenado", () => {
    const c = spendingByCategory(nov, "2026-11");
    expect(c[0]).toMatchObject({ categoryId: "moradia", nome: "Moradia", total: 3000 });
    expect(c.find((x) => x.categoryId === "alimentacao")?.total).toBe(2200);
    expect(c.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
    expect(c.some((x) => x.categoryId === "transferencias" || x.categoryId === "investimentos")).toBe(false);
  });
  it("totais diários para o cronograma", () => {
    const d = dailySpending(nov, "2026-11");
    expect(d.get("2026-11-20")?.expenses).toBe(1900);
    expect(d.get("2026-11-05")?.income).toBe(10000);
  });
});

describe("reserva de emergência e custo de vida", () => {
  const hist = [
    tx("2026-09-10", "SABESP", -3000),
    tx("2026-10-10", "SABESP", -4000),
    tx("2026-11-10", "SABESP", -5000),
    tx("2026-11-11", "BOOKING.COM", -9000, { extraordinary: true }),
  ];
  it("CV = média dos últimos meses, sem extraordinários", () => {
    expect(costOfLiving(hist, "2026-11", 3)).toBe(4000);
    expect(costOfLiving(hist, "2026-11", 2)).toBe(4500);
  });
  it("meses cobertos = reserva / CV", () => {
    expect(emergencyReserveMonths(24000, 4000)).toBe(6);
    expect(emergencyReserveMonths(10000, 3000)).toBe(3.3);
    expect(emergencyReserveMonths(1000, 0)).toBeNull();
  });
  it("comprometimento com dívida", () => {
    const d = debtCommitment([tx("2026-11-05", "PAGTO SALARIO", 10000), tx("2026-11-06", "PARC EMPREST 03/12", -2500)], "2026-11");
    expect(d).toBeCloseTo(0.25);
  });
});

describe("recorrências e assinaturas", () => {
  const months = ["2026-09", "2026-10", "2026-11"];
  const subs = months.flatMap((m, i) => [
    tx(`${m}-03`, "NETFLIX.COM", i === 2 ? -59.9 : -55.9),
    tx(`${m}-09`, "SPOTIFY", -21.9),
    tx(`${m}-10`, "ALUGUEL APTO", -3000),
    tx(`${m}-${String(5 + i * 7).padStart(2, "0")}`, "IFOOD *IFOOD", -(30 + i * 40)), // variável: não recorrente
  ]);

  it("detecta mensais com valor ±5% e dia típico", () => {
    const r = detectRecurrences(subs);
    const names = r.map((x) => x.merchant).sort();
    expect(names).toEqual(["Aluguel Apto", "Netflix", "Spotify"]);
    const spotify = r.find((x) => x.merchant === "Spotify")!;
    expect(spotify).toMatchObject({ dayOfMonth: 9, occurrences: 3, nextDate: "2026-12-09", isSubscription: true });
    const aluguel = r.find((x) => x.merchant === "Aluguel Apto")!;
    expect(aluguel.isSubscription).toBe(false);
  });

  it("sinaliza aumento de preço", () => {
    const netflix = detectRecurrences(subs).find((x) => x.merchant === "Netflix")!;
    expect(netflix.priceIncrease).toBeCloseTo(0.072, 2);
  });

  it("detecta cobrança duplicada de assinatura", () => {
    const d = detectDuplicateCharges([tx("2026-11-03", "SPOTIFY", -21.9), tx("2026-11-03", "SPOTIFY", -21.9)]);
    expect(d).toHaveLength(1);
  });

  it("projeção do mês = realizado + recorrentes pendentes + variáveis × dias restantes", () => {
    const dec = [
      ...subs,
      tx("2026-12-03", "NETFLIX.COM", -59.9),
      tx("2026-12-02", "IFOOD *IFOOD", -50),
      tx("2026-12-04", "IFOOD *IFOOD", -50),
    ];
    const p = projectMonth(dec, "2026-12", "2026-12-05");
    expect(p.realized).toBe(159.9);
    expect(p.pending.map((x) => x.merchant).sort()).toEqual(["Aluguel Apto", "Spotify"]);
    expect(p.pendingRecurring).toBe(3021.9);
    expect(p.daysRemaining).toBe(26);
    expect(p.variableEstimate).toBe(520); // (100 / 5 dias) × 26
    expect(p.projected).toBe(3701.8);
  });

  it("mês passado: projeção = realizado", () => {
    const p = projectMonth(subs, "2026-10", "2026-12-05");
    expect(p.projected).toBe(p.realized);
    expect(p.daysRemaining).toBe(0);
  });
});
