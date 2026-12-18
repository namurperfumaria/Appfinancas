import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { parseMessage, parseEntryLine, parseAmount, pickAccount, type ParsedEntry } from "@/lib/whatsapp/parse";
import { extractMessages, verifySignature } from "@/lib/whatsapp/meta";
import { handleMessage, type WaContexto, type WaDeps, type WaItem } from "@/lib/whatsapp/handler";

// 17/12/2026 15:00 em São Paulo
const NOW = new Date("2026-12-17T18:00:00Z");
const CONTAS = [
  { id: "c1", nome: "Itaú", tipo: "corrente" },
  { id: "c2", nome: "Nubank", tipo: "cartao" },
];
const e = (s: string) => parseEntryLine(s, CONTAS, NOW) as ParsedEntry;

describe("parseAmount", () => {
  it("formatos brasileiros", () => {
    expect(parseAmount("45,90")).toBe(45.9);
    expect(parseAmount("1.234,56")).toBe(1234.56);
    expect(parseAmount("1200")).toBe(1200);
    expect(parseAmount("45.90")).toBe(45.9);
    expect(parseAmount("1.200")).toBe(1200);
    expect(parseAmount("abc")).toBeNull();
  });
});

describe("parseEntryLine", () => {
  it("gasto simples", () => {
    expect(e("mercado 45,90")).toMatchObject({ kind: "saida", amount: 45.9, description: "Mercado", date: "2026-12-17", installments: 1, repeatMonths: 1 });
    expect(e("Gastei 32 no uber ontem")).toMatchObject({ amount: 32, description: "Uber", date: "2026-12-16" });
    expect(e("R$ 120 farmácia")).toMatchObject({ amount: 120, description: "Farmácia" });
    expect(e("almoço com cliente 28,50 dia 15")).toMatchObject({ amount: 28.5, description: "Almoço com cliente", date: "2026-12-15" });
    expect(e("padaria 12 anteontem").date).toBe("2026-12-15");
    expect(e("pão de queijo 9")).toMatchObject({ description: "Pão de queijo", amount: 9 });
  });
  it("data dd/mm, inclusive do ano anterior", () => {
    expect(e("luz 230 10/12").date).toBe("2026-12-10");
    expect(parseEntryLine("presente 80 28/12", [], new Date("2027-01-05T15:00:00Z"))).toMatchObject({ date: "2026-12-28" });
    expect(e("ipva 1500 05/01/2027").date).toBe("2027-01-05");
  });
  it("parcelado: total em Nx ou parcela com 'Nx de'", () => {
    expect(e("geladeira 1200 em 10x")).toMatchObject({ amount: 1200, installments: 10, description: "Geladeira" });
    expect(e("10x 1200 geladeira")).toMatchObject({ amount: 1200, installments: 10 });
    expect(e("tênis 10x de 59,90")).toMatchObject({ amount: 599, installments: 10, description: "Tênis" });
    expect(e("sofá 3000 em 12 vezes")).toMatchObject({ amount: 3000, installments: 12 });
  });
  it("gasto fixo", () => {
    expect(e("aluguel 1800 fixo")).toMatchObject({ amount: 1800, repeatMonths: 12, description: "Aluguel" });
    expect(e("academia 99,90 todo mês")).toMatchObject({ repeatMonths: 12, description: "Academia" });
  });
  it("entradas", () => {
    expect(e("recebi 3500 salário")).toMatchObject({ kind: "entrada", amount: 3500, description: "Salário" });
    expect(e("+200 freela")).toMatchObject({ kind: "entrada", amount: 200, description: "Freela" });
    expect(e("salario 4.200,00")).toMatchObject({ kind: "entrada", amount: 4200 });
    expect(e("receita 800 consultoria")).toMatchObject({ kind: "entrada", amount: 800 });
    expect(e("vendi bolo 80")).toMatchObject({ kind: "entrada", amount: 80 });
    expect(e("comissão 1200")).toMatchObject({ kind: "entrada", amount: 1200 });
    expect(e("paguei receita federal 300")).toMatchObject({ kind: "saida", amount: 300 });
    expect(e("paguei salário da diarista 300")).toMatchObject({ kind: "saida", description: "Salário da diarista" });
    expect(e("1,5 mil bonus +").amount).toBe(1500);
  });
  it("conta e cartão", () => {
    const a = e("farmácia 37 no cartão nubank");
    expect(a).toMatchObject({ description: "Farmácia", amount: 37 });
    expect(pickAccount(a.accountHint, CONTAS)?.id).toBe("c2");
    const b = e("mercado 50 no cartão");
    expect(b.description).toBe("Mercado");
    expect(pickAccount(b.accountHint, CONTAS)?.id).toBe("c2");
    expect(pickAccount(e("gasolina 200 itaú").accountHint, CONTAS)?.id).toBe("c1");
    expect(pickAccount(e("gasolina 200").accountHint, CONTAS)).toBeUndefined();
  });
  it("erros", () => {
    expect(parseEntryLine("mercado", [], NOW)).toMatchObject({ type: "erro", motivo: "sem_valor" });
    expect(parseEntryLine("45,90", [], NOW)).toMatchObject({ type: "erro", motivo: "sem_descricao" });
  });
});

describe("parseMessage", () => {
  it("comandos", () => {
    expect(parseMessage("VINCULAR 123456")).toEqual({ type: "vincular", codigo: "123456" });
    expect(parseMessage("123456")).toEqual({ type: "vincular", codigo: "123456" });
    expect(parseMessage("Ajuda")).toEqual({ type: "ajuda" });
    expect(parseMessage("oi!")).toEqual({ type: "ajuda" });
    expect(parseMessage("desfazer")).toEqual({ type: "desfazer" });
    expect(parseMessage("Resumo")).toEqual({ type: "resumo" });
  });
  it("várias linhas", () => {
    const p = parseMessage("mercado 45\nuber 20 ontem\n\nxyz", [], NOW);
    expect(p.type).toBe("lancamentos");
    if (p.type !== "lancamentos") return;
    expect(p.itens).toHaveLength(3);
    expect(p.itens[2]).toMatchObject({ type: "erro" });
  });
});

describe("meta", () => {
  it("assinatura", () => {
    const body = '{"a":1}';
    const sig = "sha256=" + createHmac("sha256", "s3gr3do").update(body).digest("hex");
    expect(verifySignature(body, sig, "s3gr3do")).toBe(true);
    expect(verifySignature(body + " ", sig, "s3gr3do")).toBe(false);
    expect(verifySignature(body, null, "s3gr3do")).toBe(false);
    expect(verifySignature(body, sig, "")).toBe(false);
  });
  it("extrai mensagens e ignora status", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [{ changes: [
        { field: "messages", value: { contacts: [{ wa_id: "5548900000001", profile: { name: "Teste" } }], messages: [{ id: "wamid.1", from: "5548900000001", type: "text", text: { body: "mercado 10" } }] } },
        { field: "messages", value: { statuses: [{ id: "wamid.0", status: "read" }] } },
      ] }],
    };
    expect(extractMessages(payload)).toEqual([{ id: "wamid.1", from: "5548900000001", type: "text", text: "mercado 10", profileName: "Teste" }]);
    expect(extractMessages({ object: "page" })).toEqual([]);
  });
});

// ---- conversa simulada (banco em memória) ----
function fakeDeps(opts: { vinculado?: boolean } = {}) {
  const TEL = "5548900000001";
  const state = {
    vinculado: opts.vinculado ?? true,
    rows: [] as Array<WaItem & { lote: string; conta: string | null }>,
    ultimoLote: null as string | null,
    sent: [] as string[],
  };
  const ctx: WaContexto = { usuario_id: "u1", nome: "Thierry Teste", titular: null, contas: CONTAS, regras: [] };
  const deps: WaDeps = {
    now: () => NOW,
    vincular: async (tel, codigo) => (tel === TEL && codigo === "654321" ? ((state.vinculado = true), "Thierry Teste") : null),
    contexto: async (tel) => (tel === TEL && state.vinculado ? ctx : null),
    lancar: async (_tel, conta, lote, itens) => {
      let n = 0;
      for (const it of itens) {
        if (state.rows.some((r) => r.chave_dedup === it.chave_dedup)) continue;
        state.rows.push({ ...it, lote, conta });
        n++;
      }
      if (n) state.ultimoLote = lote;
      return n;
    },
    desfazer: async () => {
      const lote = state.ultimoLote;
      const rem = state.rows.filter((r) => r.lote === lote);
      state.rows = state.rows.filter((r) => r.lote !== lote);
      state.ultimoLote = null;
      return { removidos: rem.length, descricao: rem[0]?.descricao, valor: rem[0]?.valor };
    },
    resumo: async () => ({ entradas: 5000, saidas: 1234.5, investido: 500, top: [{ nome: "Mercado", total: 800 }] }),
    send: async (_to, text) => {
      state.sent.push(text);
    },
  };
  return { deps, state, TEL };
}

const msg = (text: string, id = "wamid." + Math.random(), from = "5548900000001") => ({ id, from, type: "text", text });

describe("handleMessage", () => {
  it("número não vinculado recebe instruções; VINCULAR liga", async () => {
    const { deps, state } = fakeDeps({ vinculado: false });
    await handleMessage(msg("mercado 10"), deps);
    expect(state.sent[0]).toContain("VINCULAR");
    expect(state.rows).toHaveLength(0);
    await handleMessage(msg("VINCULAR 111111"), deps);
    expect(state.sent[1]).toContain("Código inválido");
    await handleMessage(msg("vincular 654321"), deps);
    expect(state.sent[2]).toContain("Pronto, Thierry!");
    expect(state.vinculado).toBe(true);
  });

  it("lança gasto com categoria e responde", async () => {
    const { deps, state } = fakeDeps();
    const r = await handleMessage(msg("gastei 45,90 no mercado"), deps);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({ valor: -45.9, data: "2026-12-17", estabelecimento_nome: "Mercado" });
    expect(state.rows[0].categoria_id).toMatch(/^alimentacao\./);
    expect(r).toContain("✅ Gasto: *Mercado* · R$ 45,90");
    expect(r).toContain("hoje");
    expect(r).toContain("DESFAZER");
  });

  it("parcelado gera N lançamentos e desfazer apaga a série", async () => {
    const { deps, state } = fakeDeps();
    const r = await handleMessage(msg("geladeira 1000 em 10x no cartão"), deps);
    expect(state.rows).toHaveLength(10);
    expect(state.rows.every((x) => x.conta === "c2")).toBe(true);
    expect(state.rows[9]).toMatchObject({ data: "2027-09-17", descricao: "Geladeira (10/10)", valor: -100 });
    expect(r).toContain("10x de R$ 100,00");
    expect(r).toContain("Conta: Nubank");
    const d = await handleMessage(msg("desfazer"), deps);
    expect(state.rows).toHaveLength(0);
    expect(d).toContain("Geladeira");
    expect(d).toContain("10 lançamentos");
  });

  it("reenvio do mesmo webhook não duplica nem responde de novo", async () => {
    const { deps, state } = fakeDeps();
    const m = msg("uber 20", "wamid.fixo");
    await handleMessage(m, deps);
    const again = await handleMessage(m, deps);
    expect(state.rows).toHaveLength(1);
    expect(again).toBeNull();
    expect(state.sent).toHaveLength(1);
  });

  it("várias linhas com uma errada", async () => {
    const { deps, state } = fakeDeps();
    const r = await handleMessage(msg("mercado 45\nrecebi 3000 salário\nblabla"), deps);
    expect(state.rows).toHaveLength(2);
    expect(state.rows[1].valor).toBe(3000);
    expect(r).toContain("✅ Entrada: *Salário*");
    expect(r).toContain("⚠️ Não achei o valor");
  });

  it("resumo, ajuda e mensagem que não é texto", async () => {
    const { deps } = fakeDeps();
    const r = await handleMessage(msg("resumo"), deps);
    expect(r).toContain("Resumo de dezembro");
    expect(r).toContain("Sobra: R$ 3.265,50");
    expect(await handleMessage(msg("oi"), deps)).toContain("Oi, Thierry!");
    expect(await handleMessage({ id: "x", from: "5548900000001", type: "audio" }, deps)).toContain("só mensagens de texto");
  });
});

describe("ditado da Siri", () => {
  it("valores falados", () => {
    expect(e("mercado 45 reais e 90 centavos")).toMatchObject({ amount: 45.9, description: "Mercado" });
    expect(e("mercado 45 e 90")).toMatchObject({ amount: 45.9, description: "Mercado" });
    expect(e("uber 23 reais ontem")).toMatchObject({ amount: 23, description: "Uber", date: "2026-12-16" });
    expect(e("farmácia R$37,50")).toMatchObject({ amount: 37.5, description: "Farmácia" });
    expect(e("Padaria 8 e 5 centavos").amount).toBe(8.05);
  });
});

describe("canal atalho", () => {
  it("resposta sem link do WhatsApp e texto limpo", async () => {
    const { deps } = fakeDeps();
    deps.canal = "atalho";
    const r = await handleMessage(msg("mercado 45,90"), deps);
    expect(r).toContain("diga desfazer");
    expect(r).not.toContain("http");
    const { plainText } = await import("@/lib/whatsapp/handler");
    expect(plainText(r!)).toMatch(/^Gasto: Mercado · R\$ 45,90/);
    expect(await handleMessage(msg("ajuda"), deps)).toContain("Diga ou digite");
  });
});
