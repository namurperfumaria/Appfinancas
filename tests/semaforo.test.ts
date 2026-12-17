import { describe, expect, it } from "vitest";
import { LIMIARES_SEMAFORO, PRIORIDADE_SEMAFORO, classificarSemaforo, resumoCliente } from "@/lib/consultor/semaforo";
import { DEMO_CLIENTS, demoData, demoMonths } from "@/lib/consultor/demo";
import { carteiraDemo, ordenarCarteira } from "@/lib/consultor/carteira";
import { tx } from "./helpers";

const ind = (taxaPoupanca: number | null, comprometimentoDivida: number | null, mesesReserva: number | null) => ({
  taxaPoupanca,
  comprometimentoDivida,
  mesesReserva,
});

describe("semáforo do consultor — limiares do plano/protótipo", () => {
  it("usa os valores do protótipo (poupança 0/10%, dívida 30/40%, reserva 1/3 meses)", () => {
    expect(LIMIARES_SEMAFORO).toEqual({
      poupanca: { vermelho: 0, amarelo: 0.1 },
      divida: { vermelho: 0.4, amarelo: 0.3 },
      reservaMeses: { vermelho: 1, amarelo: 3 },
    });
  });

  it("verde quando tudo dentro das metas", () => {
    const r = classificarSemaforo(ind(0.25, 0.1, 6));
    expect(r.cor).toBe("verde");
    expect(r.rotulo).toBe("Saudável");
    expect(r.motivos).toEqual([]);
  });

  it("vermelho por qualquer critério crítico", () => {
    expect(classificarSemaforo(ind(-0.01, 0, 12)).cor).toBe("vermelho");
    expect(classificarSemaforo(ind(0.3, 0.41, 12)).cor).toBe("vermelho");
    expect(classificarSemaforo(ind(0.3, 0, 0.9)).cor).toBe("vermelho");
    expect(classificarSemaforo(ind(-0.1, 0.5, 0.2)).motivos).toHaveLength(3);
  });

  it("amarelo por qualquer critério de atenção", () => {
    expect(classificarSemaforo(ind(0.05, 0, 12)).cor).toBe("amarelo");
    expect(classificarSemaforo(ind(0.3, 0.35, 12)).cor).toBe("amarelo");
    expect(classificarSemaforo(ind(0.3, 0, 2.5)).cor).toBe("amarelo");
    expect(classificarSemaforo(ind(0.3, 0, 2.5)).rotulo).toBe("Atenção");
  });

  it("limites exatos seguem o protótipo (< e >, não ≤ e ≥)", () => {
    expect(classificarSemaforo(ind(0, 0, 12)).cor).toBe("amarelo"); // 0% não é negativa, mas é < 10%
    expect(classificarSemaforo(ind(0.1, 0.3, 3)).cor).toBe("verde");
    expect(classificarSemaforo(ind(0.1, 0.4, 3)).cor).toBe("amarelo");
    expect(classificarSemaforo(ind(0.1, 0.3, 1)).cor).toBe("amarelo");
  });

  it("indicador ausente não pesa; todos ausentes = sem dados", () => {
    expect(classificarSemaforo(ind(null, null, 4)).cor).toBe("verde");
    expect(classificarSemaforo(ind(null, null, 0.5)).cor).toBe("vermelho");
    expect(classificarSemaforo(ind(null, null, null)).cor).toBe("sem_dados");
  });

  it("aceita limiares customizados", () => {
    const L = { ...LIMIARES_SEMAFORO, poupanca: { vermelho: 0, amarelo: 0.2 } };
    expect(classificarSemaforo(ind(0.15, 0, 12), L).cor).toBe("amarelo");
  });
});

describe("resumoCliente (lib/metrics + lib/goals)", () => {
  it("calcula poupança, dívida/renda e meses de reserva no último mês com receita", () => {
    const txs = [
      tx("2026-10-05", "SALARIO EMPRESA", 10000, { categoryId: "receitas.salario" }),
      tx("2026-10-10", "ALUGUEL", -3000, { categoryId: "moradia.aluguel" }),
      tx("2026-10-15", "PARCELA EMPRESTIMO", -2000, { categoryId: "dividas.emprestimo" }),
      tx("2026-11-02", "IFOOD", -100, { categoryId: "alimentacao.delivery" }), // mês sem receita (parcial)
    ];
    const r = resumoCliente({ transactions: txs, accounts: [{ id: "r", nome: "Reserva", tipo: "reserva", saldo: 5000, ehReserva: true }], settings: { reserveBalance: 5000 } });
    expect(r.mesReferencia).toBe("2026-10");
    expect(r.renda).toBe(10000);
    expect(r.taxaPoupanca).toBeCloseTo(0.5);
    expect(r.comprometimentoDivida).toBeCloseTo(0.2);
    // custo de vida até o mês de referência = 5000 (outubro) → reserva 5000 + 5000 = 2 meses
    expect(r.mesesReserva).toBe(2);
    expect(r.semaforo.cor).toBe("amarelo");
    expect(r.semaforo.motivos).toEqual(["Reserva abaixo de 3 meses"]);
    expect(r.ultimoLancamento).toBe("2026-11-02");
  });

  it("sem lançamentos → sem dados", () => {
    const r = resumoCliente({ transactions: [], accounts: [], settings: {} });
    expect(r.mesReferencia).toBeNull();
    expect(r.semaforo.cor).toBe("sem_dados");
  });
});

describe("modo demonstração", () => {
  const today = "2026-12-17";
  it("gera 3 meses completos anteriores a hoje", () => {
    expect(demoMonths(today)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(demoMonths("2026-02-10")).toEqual(["2025-11", "2025-12", "2026-01"]);
  });

  it("3 clientes fictícios, um em cada cor, marcados como exemplo", () => {
    const carteira = carteiraDemo(today);
    expect(carteira).toHaveLength(3);
    expect(carteira.every((c) => c.exemplo && /exemplo/i.test(c.nome))).toBe(true);
    expect(carteira.map((c) => c.resumo?.semaforo.cor)).toEqual(["vermelho", "amarelo", "verde"]);
    expect(DEMO_CLIENTS.map((c) => resumoCliente(demoData(c.id, today)).semaforo.cor).sort()).toEqual(["amarelo", "verde", "vermelho"]);
  });

  it("ordena a carteira por prioridade (crítico primeiro)", () => {
    expect(PRIORIDADE_SEMAFORO.vermelho).toBeLessThan(PRIORIDADE_SEMAFORO.verde);
    const mk = (nome: string, cor: "verde" | "vermelho" | null) => ({
      id: nome, nome, email: "", exemplo: false,
      resumo: cor ? { ...resumoCliente({ transactions: [], accounts: [], settings: {} }), semaforo: { cor, rotulo: "", motivos: [] } } : null,
    });
    expect(ordenarCarteira([mk("B", "verde"), mk("A", null), mk("C", "vermelho")]).map((c) => c.nome)).toEqual(["C", "A", "B"]);
  });
});
