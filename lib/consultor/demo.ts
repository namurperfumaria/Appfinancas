import type { Account, Settings, Transaction } from "@/lib/domain/types";
import { createKvRepositories, MemoryStore } from "@/lib/repositories/kv";
import { readOnlyRepositories } from "@/lib/repositories/readonly";
import type { Repositories } from "@/lib/repositories/types";

/**
 * Modo demonstração do consultor (modo local, sem nuvem): 3 clientes FICTÍCIOS, gerados em memória,
 * um em cada cor do semáforo. Nada é gravado no navegador e nada é real.
 */

export interface DemoClient {
  id: string;
  nome: string;
  email: string;
  perfil: string;
  autorizadoEm: string;
}

export const DEMO_CLIENTS: DemoClient[] = [
  { id: "exemplo-ana", nome: "Ana Ribeiro (exemplo)", email: "ana@exemplo.com", perfil: "CLT, sem dependentes", autorizadoEm: "2026-09-02T12:00:00.000Z" },
  { id: "exemplo-bruno", nome: "Bruno Martins (exemplo)", email: "bruno@exemplo.com", perfil: "Autônomo", autorizadoEm: "2026-10-14T12:00:00.000Z" },
  { id: "exemplo-souza", nome: "Família Souza (exemplo)", email: "souza@exemplo.com", perfil: "Casal com 2 filhos", autorizadoEm: "2026-11-20T12:00:00.000Z" },
];

export const isDemoClientId = (id: string) => DEMO_CLIENTS.some((c) => c.id === id);

type Line = [day: number, description: string, amount: number, categoryId: string];

const PLANS: Record<string, { lines: Line[]; settings: Settings; accounts: Account[] }> = {
  // Verde: poupança ~40%, sem dívida, reserva ~7 meses
  "exemplo-ana": {
    settings: { holderName: "Ana Ribeiro", reserveBalance: 48000, reserveTargetMonths: 3 },
    accounts: [{ id: "conta", nome: "Conta corrente (exemplo)", banco: "Banco Exemplo", tipo: "corrente" }],
    lines: [
      [5, "SALARIO EMPRESA EXEMPLO LTDA", 12000, "receitas.salario"],
      [10, "ALUGUEL APTO", -2800, "moradia.aluguel"],
      [12, "ENEL ENERGIA", -240, "moradia.energia"],
      [12, "VIVO FIBRA", -120, "moradia.internet_tv"],
      [8, "SUPERMERCADO BOM PRECO", -690, "alimentacao.supermercado"],
      [22, "SUPERMERCADO BOM PRECO", -710, "alimentacao.supermercado"],
      [15, "IFOOD", -380, "alimentacao.delivery"],
      [18, "POSTO SHELL", -480, "transporte.combustivel"],
      [6, "PLANO DE SAUDE EXEMPLO", -610, "saude.plano"],
      [16, "NETFLIX", -55.9, "assinaturas.streaming_video"],
      [25, "CINEMA E JANTAR", -650, "lazer.eventos"],
      [7, "TESOURO DIRETO", -3000, "investimentos.tesouro"],
    ],
  },
  // Amarelo: poupança ~6%, sem dívida, reserva ~2 meses
  "exemplo-bruno": {
    settings: { holderName: "Bruno Martins", reserveBalance: 18000, reserveTargetMonths: 12 },
    accounts: [{ id: "conta", nome: "Conta PJ (exemplo)", banco: "Banco Exemplo", tipo: "corrente" }],
    lines: [
      [3, "PIX RECEBIDO CLIENTE A", 5200, "receitas.freelance"],
      [18, "PIX RECEBIDO CLIENTE B", 3300, "receitas.freelance"],
      [10, "ALUGUEL CASA", -2500, "moradia.aluguel"],
      [12, "ENEL ENERGIA", -300, "moradia.energia"],
      [12, "CLARO NET", -150, "moradia.internet_tv"],
      [9, "ATACADAO", -1600, "alimentacao.supermercado"],
      [14, "RESTAURANTE SABOR", -900, "alimentacao.restaurante"],
      [20, "IFOOD", -600, "alimentacao.delivery"],
      [11, "UBER", -500, "transporte.apps"],
      [24, "MERCADO LIVRE", -800, "compras.marketplace"],
      [16, "SPOTIFY E NETFLIX", -120, "assinaturas.streaming_video"],
      [5, "SMARTFIT", -150, "saude.academia"],
      [27, "SHOW E BAR", -370, "lazer.bares"],
    ],
  },
  // Vermelho: poupança negativa, dívida ~24% da renda, reserva < 1 mês
  "exemplo-souza": {
    settings: { holderName: "Diego Souza", reserveBalance: 3000, reserveTargetMonths: 6 },
    accounts: [{ id: "conta", nome: "Conta conjunta (exemplo)", banco: "Banco Exemplo", tipo: "corrente" }],
    lines: [
      [5, "SALARIO DIEGO", 6000, "receitas.salario"],
      [5, "SALARIO MARINA", 3800, "receitas.salario"],
      [10, "ESCOLA CRIANCAS", -1800, "educacao.escola"],
      [8, "SUPERMERCADO FAMILIA", -1150, "alimentacao.supermercado"],
      [21, "SUPERMERCADO FAMILIA", -1050, "alimentacao.supermercado"],
      [6, "PLANO DE SAUDE FAMILIA", -1200, "saude.plano"],
      [12, "ENEL ENERGIA", -400, "moradia.energia"],
      [12, "VIVO FIBRA", -200, "moradia.internet_tv"],
      [18, "POSTO IPIRANGA", -900, "transporte.combustivel"],
      [19, "IFOOD", -500, "alimentacao.delivery"],
      [23, "LOJAS DIVERSAS", -700, "compras.vestuario"],
      [15, "PARCELA EMPRESTIMO PESSOAL", -1800, "dividas.emprestimo"],
      [28, "JUROS ROTATIVO CARTAO", -600, "dividas.rotativo"],
    ],
  },
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Os 3 meses completos anteriores a `today` ("AAAA-MM-DD"). */
export function demoMonths(today: string): string[] {
  const [y, m] = today.split("-").map(Number);
  return [3, 2, 1].map((back) => {
    const d = new Date(Date.UTC(y, m - 1 - back, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
  });
}

/** Gera os dados fictícios de um cliente de exemplo. */
export function demoData(id: string, today: string): { transactions: Transaction[]; accounts: Account[]; settings: Settings } {
  const plan = PLANS[id];
  if (!plan) return { transactions: [], accounts: [], settings: {} };
  const transactions: Transaction[] = [];
  demoMonths(today).forEach((month, mi) => {
    plan.lines.forEach(([day, description, amount, categoryId], li) => {
      // pequena variação mês a mês nas despesas variáveis (determinística)
      const variable = amount < 0 && /supermercado|delivery|restaurante|combustivel|apps|lazer|compras/.test(categoryId);
      const value = variable ? Math.round(amount * (1 + ((mi + li) % 3 - 1) * 0.04) * 100) / 100 : amount;
      const key = description.toUpperCase();
      transactions.push({
        id: `${id}-${month}-${li}`,
        date: `${month}-${pad(day)}`,
        description,
        amount: value,
        accountId: "conta",
        normalizedDescription: key,
        merchantKey: key,
        merchant: description.charAt(0) + description.slice(1).toLowerCase(),
        categoryId,
        categorySource: "regra",
        dedupKey: `${month}-${li}`,
        createdAt: `${month}-01T00:00:00.000Z`,
        recurring: !variable,
      });
    });
  });
  return { transactions, accounts: plan.accounts, settings: plan.settings };
}

/** Repositórios somente leitura, em memória, com os dados fictícios do cliente. */
export async function createDemoRepositories(id: string, today: string): Promise<Repositories> {
  const repos = createKvRepositories(new MemoryStore());
  const d = demoData(id, today);
  await repos.transactions.saveAll(d.transactions);
  for (const a of d.accounts) await repos.accounts.upsert(a);
  await repos.settings.update(d.settings);
  return readOnlyRepositories(repos);
}
