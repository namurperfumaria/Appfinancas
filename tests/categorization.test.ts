import { describe, expect, it } from "vitest";
import {
  applyUserRules,
  categorize,
  coreDescription,
  detectInternalTransfers,
  isNeutral,
  merchantKeyOf,
  normalizeDescription,
  processImport,
  ruleFromCorrection,
  CATEGORIAS,
  REGRAS_GLOBAIS,
  getSubcategoria,
} from "@/lib/categorization";
import type { UserRule } from "@/lib/domain/types";
import { tx } from "./helpers";

const cat = (description: string, amount = -10, ctx = {}) => categorize({ description, amount }, ctx).categoryId;

describe("taxonomia", () => {
  it("carrega docs/categorias.json e todas as regras apontam para subcategorias existentes", () => {
    expect(CATEGORIAS.length).toBeGreaterThan(15);
    const ids = new Set(CATEGORIAS.flatMap((c) => c.subcategorias.map((s) => s.id)));
    for (const r of REGRAS_GLOBAIS) expect(ids.has(r.categoria), r.categoria).toBe(true);
  });
  it("transferências são neutras", () => {
    expect(isNeutral("transferencias.fatura")).toBe(true);
    expect(isNeutral("transferencias.entre_contas")).toBe(true);
    expect(isNeutral("alimentacao.delivery")).toBe(false);
    expect(getSubcategoria("alimentacao.delivery").grupo503020).toBe("necessidades");
  });
});

describe("limpeza da descrição", () => {
  it("remove acentos, datas, horários, códigos e cidade/UF", () => {
    expect(normalizeDescription("Drogasil 1234 São Paulo BR")).toBe("DROGASIL 1234");
    expect(normalizeDescription("PIX ENVIADO 12/03 14:22 João da Silva")).toBe("PIX ENVIADO JOAO DA SILVA");
    expect(normalizeDescription("UBER *TRIP HELP.UBER.COM")).toBe("UBER *TRIP HELP.UBER.COM");
    expect(normalizeDescription("AMAZON *A1B2C3")).toBe("AMAZON *");
    expect(normalizeDescription("ENEL DISTRIBUICAO SP")).toBe("ENEL DISTRIBUICAO");
  });
  it("remove prefixos de adquirente e de operação", () => {
    expect(coreDescription(normalizeDescription("PAG*PADARIAPAOQUENTE"))).toBe("PADARIAPAOQUENTE");
    expect(coreDescription("MP*LOJADOBAIRRO")).toBe("LOJADOBAIRRO");
    expect(coreDescription("STONE* RESTAURANTE BOM")).toBe("RESTAURANTE BOM");
    expect(coreDescription("PIX ENVIADO JOAO DA SILVA")).toBe("JOAO DA SILVA");
    expect(coreDescription("PIX RECEBIDO EMPRESA XYZ LTDA")).toBe("EMPRESA XYZ LTDA");
    expect(coreDescription(normalizeDescription("Compra no débito - Netflix.com"))).toBe("NETFLIX.COM");
    expect(
      coreDescription(normalizeDescription("Transferência enviada pelo Pix - JOAO DA SILVA - •••.987.654-•• - BCO DO BRASIL")),
    ).toBe("JOAO DA SILVA");
  });
  it("chave do estabelecimento ignora números de loja", () => {
    expect(merchantKeyOf(normalizeDescription("DROGASIL 1234 SAO PAULO"))).toBe("DROGASIL");
    expect(merchantKeyOf(normalizeDescription("DROGASIL 0099"))).toBe("DROGASIL");
  });
});

describe("regras globais (tabela do plano de produto)", () => {
  it.each([
    ["PIX ENVIADO JOAO DA SILVA", -150, "transferencias.pix_enviado"],
    ["PIX RECEBIDO EMPRESA XYZ LTDA", 500, "receitas.pix_recebido"],
    ["IFOOD *IFOOD", -45, "alimentacao.delivery"],
    ["IFD*BURGER KING", -45, "alimentacao.delivery"],
    ["UBER *TRIP HELP.UBER.COM", -30, "transporte.apps"],
    ["UBER *EATS", -60, "alimentacao.delivery"],
    ["PAG*PADARIAPAOQUENTE", -12, "alimentacao.padaria"],
    ["DROGASIL 1234 SAO PAULO", -80, "saude.farmacia"],
    ["RAIA", -80, "saude.farmacia"],
    ["NETFLIX.COM", -55.9, "assinaturas.streaming_video"],
    ["ENEL DISTRIBUICAO SP", -200, "moradia.energia"],
    ["SABESP", -90, "moradia.agua"],
    ["PAGTO SALARIO", 5000, "receitas.salario"],
    ["CRED SALARIO", 5000, "receitas.salario"],
    ["IOF COMPRA EXTERIOR", -8, "impostos.iof"],
    ["TAR PACOTE SERVICOS", -39.9, "impostos.tarifas_bancarias"],
    ["PGTO DARF", -300, "impostos.ir"],
    ["DAS SIMPLES", -70, "impostos.das"],
    ["TESOURO DIRETO", -1000, "investimentos.tesouro"],
    ["APLICACAO CDB", -1000, "investimentos.renda_fixa"],
    ["PAGAMENTO FATURA CARTAO", -1800, "transferencias.fatura"],
  ])("%s → %s", (desc, amount, expected) => {
    expect(cat(desc, amount)).toBe(expected);
  });

  it("padrão mais longo vence (UBER *EATS > UBER; AMAZON PRIME > AMAZON)", () => {
    expect(cat("UBER *EATS PENDING")).toBe("alimentacao.delivery");
    expect(cat("AMAZON PRIME BR")).toBe("assinaturas.clubes");
    expect(cat("AMAZON MARKETPLACE")).toBe("compras.marketplace");
    expect(cat("MERCADO LIVRE")).toBe("compras.marketplace");
  });

  it("palavras curtas/ambíguas casam só como palavra inteira", () => {
    expect(cat("EXTRATO DE CONTA XPTO")).toBe("a_classificar.geral"); // não é EXTRA
    expect(cat("TIMBERLAND LOJA")).toBe("a_classificar.geral"); // não é TIM
    expect(cat("IMPOSTO MUNICIPAL QQ")).toBe("a_classificar.geral"); // não é POSTO
    expect(cat("UBERLANDIA COMERCIO")).toBe("a_classificar.geral"); // não é UBER
    expect(cat("MERCADOPAGO*LOJA X")).toBe("a_classificar.geral"); // não é MERCADO
    expect(cat("EXTRA HIPER 12")).toBe("alimentacao.supermercado");
    expect(cat("TIM CELULAR")).toBe("assinaturas.telefonia");
    expect(cat("CAFE DO PONTO")).toBe("alimentacao.lanches");
    expect(cat("APLIC AUT CDB")).toBe("investimentos.renda_fixa");
  });

  it("respeita o sentido: receita não é aplicada a débito; crédito prefere receita (estorno)", () => {
    expect(cat("ESTORNO NETFLIX", 55.9)).toBe("assinaturas.streaming_video"); // estorno volta para a categoria da compra
    expect(cat("ESTORNO COMPRA", 50)).toBe("receitas.reembolso"); // sem estabelecimento conhecido
    expect(cat("PAGAMENTO DE FATURA", -2000)).toBe("transferencias.fatura");
    expect(cat("PAG FATURA NUBANK", -900)).toBe("transferencias.fatura");
    expect(cat("99 TAXI", -20)).toBe("transporte.apps");
    expect(cat("NETFLIX.COM", 55.9)).toBe("assinaturas.streaming_video"); // estorno reduz a despesa
    expect(cat("PAGTO SALARIO DIARISTA", -1500)).not.toBe("receitas.salario");
  });

  it("nome amigável do estabelecimento", () => {
    expect(categorize({ description: "NETFLIX.COM", amount: -1 }).merchant).toBe("Netflix");
    expect(categorize({ description: "PIX ENVIADO JOAO DA SILVA", amount: -1 }).merchant).toBe("Joao da Silva");
    expect(categorize({ description: "DROGASIL 1234", amount: -1 }).merchant).toBe("Drogasil");
  });
});

describe("heurísticas e fallback", () => {
  it("PIX para o próprio titular vira transferência própria (neutra)", () => {
    expect(cat("PIX ENVIADO CARLA EXEMPLO", -2500, { holderName: "Carla Exemplo" })).toBe("transferencias.entre_contas");
    expect(cat("PIX ENVIADO CARLA EXEMPLO", -2500)).toBe("transferencias.pix_enviado");
  });
  it("PIX/TED sem regra: crédito → pix_recebido, débito → pix_enviado", () => {
    expect(cat("Transferência recebida pelo Pix - MARIA - BANCO", 100)).toBe("receitas.pix_recebido");
    expect(cat("Transferência enviada pelo Pix - JOAO - •••.987.654-•• - BCO", -100)).toBe("transferencias.pix_enviado");
  });
  it("sem regra → A classificar", () => {
    const r = categorize({ description: "LOJA DESCONHECIDA 123", amount: -50 });
    expect(r.categoryId).toBe("a_classificar.geral");
    expect(r.source).toBe("fallback");
  });
});

describe("regra do usuário (aprende com correção)", () => {
  it("tem prioridade máxima e respeita o sentido", () => {
    const base = tx("2026-11-01", "PIX ENVIADO JOAO DA SILVA", -150);
    const rule = ruleFromCorrection(base, "moradia.diarista");
    expect(rule.merchantKey).toBe("JOAO DA SILVA");
    expect(rule.direction).toBe("debito");
    expect(cat("PIX ENVIADO 05/12 JOAO DA SILVA", -150, { userRules: [rule] })).toBe("moradia.diarista");
    // PIX recebido da mesma pessoa não é afetado
    expect(cat("PIX RECEBIDO JOAO DA SILVA", 150, { userRules: [rule] })).toBe("receitas.pix_recebido");
  });

  it("sobrepõe regra global e reaplica em lançamentos existentes (exceto manuais)", () => {
    const rule: UserRule = { id: "r1", merchantKey: "NETFLIX.COM".replace(/[^A-Z0-9 ]+/g, " ").trim(), direction: "debito", categoryId: "lazer.hobbies", createdAt: "" };
    const a = tx("2026-11-01", "NETFLIX.COM", -55.9);
    const b = tx("2026-12-01", "NETFLIX.COM", -55.9, { categorySource: "manual", categoryId: "lazer.eventos" });
    rule.merchantKey = a.merchantKey;
    const changed = applyUserRules([a, b], [rule]);
    expect(changed).toEqual([a.id]);
    expect(a.categoryId).toBe("lazer.hobbies");
    expect(a.categorySource).toBe("usuario");
    expect(b.categoryId).toBe("lazer.eventos");
  });
});

describe("transferências entre contas próprias", () => {
  it("pareia saída e entrada de mesmo valor em contas diferentes (até 3 dias)", () => {
    const out = tx("2026-11-05", "PIX ENVIADO FULANA DE TAL", -2500, { accountId: "itau" });
    const inn = tx("2026-11-06", "Transferência recebida pelo Pix - FULANA DE TAL", 2500, { accountId: "nubank" });
    const other = tx("2026-11-06", "PIX RECEBIDO OUTRA PESSOA", 2500, { accountId: "itau" });
    const changed = detectInternalTransfers([out, inn, other]);
    expect(changed.sort()).toEqual([out.id, inn.id].sort());
    expect(out.categoryId).toBe("transferencias.entre_contas");
    expect(inn.categoryId).toBe("transferencias.entre_contas");
    expect(other.categoryId).toBe("receitas.pix_recebido");
  });
});

describe("processImport", () => {
  it("categoriza e informa duplicados e não classificados", () => {
    const parsed = [
      { date: "2026-11-01", description: "NETFLIX.COM", amount: -55.9, accountId: "a", fitId: "1" },
      { date: "2026-11-02", description: "LOJA XPTO", amount: -10, accountId: "a", fitId: "2" },
    ];
    const first = processImport(parsed, { existingKeys: [] });
    expect(first.added).toHaveLength(2);
    expect(first.uncategorized).toBe(1);
    expect(first.added[0]).toMatchObject({ categoryId: "assinaturas.streaming_video", merchant: "Netflix", categorySource: "regra" });
    const again = processImport(parsed, { existingKeys: first.added.map((t) => t.dedupKey) });
    expect(again.added).toHaveLength(0);
    expect(again.duplicates).toBe(2);
  });
});
