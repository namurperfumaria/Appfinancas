import { describe, expect, it } from "vitest";
import {
  csvParser,
  decodeStatementBytes,
  detectFormat,
  detectSeparator,
  NotImplementedError,
  ofxParser,
  parseAmount,
  parseDate,
  parseStatement,
  pdfParser,
} from "@/lib/parsers";
import { fixture, publicFile } from "./helpers";

const opts = { accountId: "acc1" };

describe("parseAmount", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["-1.234,56", -1234.56],
    ["-1234.56", -1234.56],
    ["1,234.56", 1234.56],
    ["R$ 1.234,56", 1234.56],
    ["- R$ 10,00", -10],
    ["(123,45)", -123.45],
    ["123,45 D", -123.45],
    ["123,45 C", 123.45],
    ["12.500", 12500],
    ["55.90", 55.9],
    ["0,5", 0.5],
    ["150-", -150],
  ])("%s → %d", (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected);
  });
  it("retorna null para texto", () => {
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});

describe("parseDate", () => {
  it.each([
    ["05/11/2026", "2026-11-05"],
    ["5/1/26", "2026-01-05"],
    ["2026-11-05", "2026-11-05"],
    ["05-11-2026", "2026-11-05"],
    ["20261105120000[-3:BRT]", "2026-11-05"],
    ["2026-11-05T10:00:00", "2026-11-05"],
  ])("%s → %s", (raw, expected) => {
    expect(parseDate(raw)).toBe(expected);
  });
  it("rejeita datas inválidas", () => {
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("Total")).toBeNull();
  });
});

describe("OFX", () => {
  it("lê OFX 1.x SGML (Itaú) com valores em vírgula e saldo", () => {
    const r = ofxParser.parse(fixture("itau-sgml.ofx"), opts);
    expect(r.profile).toBe("ofx-sgml");
    expect(r.transactions).toEqual([
      { date: "2026-11-03", description: "NETFLIX.COM", amount: -55.9, accountId: "acc1", fitId: "A1" },
      { date: "2026-11-05", description: "CRED SALARIO ACME", amount: 9800, accountId: "acc1", fitId: "A2" },
      { date: "2026-11-10", description: "PAG BOLETO QUINTOANDAR", amount: -1234.56, accountId: "acc1", fitId: "A3" },
    ]);
    expect(r.account?.balance).toBe(8509.54);
    expect(r.account?.maskedAccount).toBe("••••6789");
    expect(r.account?.bankId).toBe("0341");
  });

  it("lê OFX 2.x XML (Bradesco), juntando NAME/MEMO e decodificando entidades", () => {
    const r = ofxParser.parse(fixture("bradesco-xml.ofx"), opts);
    expect(r.profile).toBe("ofx-xml");
    expect(r.transactions).toHaveLength(3);
    expect(r.transactions[0].description).toBe("DROGASIL 1234 SAO PAULO");
    expect(r.transactions[1].description).toBe("UBER *TRIP HELP.UBER.COM");
    expect(r.transactions[2].description).toBe("CAFE & CIA");
    expect(r.transactions[2].fitId).toBe("X-003");
  });

  it("lê o OFX de exemplo de public/exemplos", () => {
    const r = ofxParser.parse(publicFile("exemplos/itau-conta-exemplo.ofx"), opts);
    expect(r.transactions.length).toBeGreaterThan(40);
    expect(r.warnings).toEqual([]);
  });

  it("recusa arquivo que não é OFX", () => {
    expect(() => ofxParser.parse("a,b,c", opts)).toThrow(/OFX/);
  });
});

describe("CSV", () => {
  it("detecta separador", () => {
    expect(detectSeparator("a;b;c\n1;2,5;3")).toBe(";");
    expect(detectSeparator('a,b,c\n1,"2,5",3')).toBe(",");
    expect(detectSeparator("a\tb\tc\n1\t2\t3")).toBe("\t");
  });

  it("Nubank conta (vírgula, dd/mm/aaaa, valor com ponto, identificador → fitId, aspas)", () => {
    const r = csvParser.parse(fixture("nubank-conta.csv"), opts);
    expect(r.profile).toBe("nubank-conta");
    expect(r.transactions).toHaveLength(3);
    expect(r.transactions[0]).toEqual({
      date: "2026-11-01",
      description: "Compra no débito - Netflix.com",
      amount: -55.9,
      accountId: "acc1",
      fitId: "6a1b-1",
    });
    expect(r.transactions[2].description).toContain("ESCOLA ABC, UNIDADE 2");
    expect(r.transactions[2].amount).toBe(-1234.56);
  });

  it("Nubank fatura (aaaa-mm-dd, compra positiva vira saída)", () => {
    const r = csvParser.parse(fixture("nubank-cartao.csv"), opts);
    expect(r.profile).toBe("nubank-cartao");
    expect(r.transactions.map((t) => t.amount)).toEqual([-55.9, -42.5, 1500, 18]);
    expect(r.transactions[0].date).toBe("2026-11-03");
  });

  it("Inter (preâmbulo, ponto e vírgula, 1.234,56, histórico + descrição)", () => {
    const r = csvParser.parse(fixture("inter.csv"), opts);
    expect(r.profile).toBe("inter");
    expect(r.transactions).toHaveLength(3);
    expect(r.transactions[0]).toMatchObject({ date: "2026-11-05", amount: 1234.56, description: "Pix recebido EMPRESA XYZ LTDA" });
    expect(r.transactions[1].amount).toBe(-89.9);
  });

  it("Bradesco (crédito/débito separados, ignora saldo anterior e total)", () => {
    const r = csvParser.parse(fixture("bradesco.csv"), opts);
    expect(r.profile).toBe("bradesco");
    expect(r.transactions.map((t) => [t.description, t.amount])).toEqual([
      ["ENEL DISTRIBUICAO SP", -198.45],
      ["PAGTO SALARIO", 5200],
      ["TAR PACOTE SERVICOS", -39.9],
    ]);
  });

  it("Banco do Brasil (aspas, tipo Entrada/Saída, lançamento + detalhes)", () => {
    const r = csvParser.parse(fixture("bb.csv"), opts);
    expect(r.profile).toBe("bb");
    expect(r.transactions.map((t) => t.amount)).toEqual([-150, -92.1, 800]);
    expect(r.transactions[0].description).toBe("Pix - Enviado 03/11 14:22 Maria Souza");
  });

  it("Santander (débito já negativo na coluna de débito)", () => {
    const r = csvParser.parse(fixture("santander.csv"), opts);
    expect(r.profile).toBe("santander");
    expect(r.transactions.map((t) => t.amount)).toEqual([-210, 300]);
  });

  it("C6 conta (entrada/saída, aaaa-mm-dd)", () => {
    const r = csvParser.parse(fixture("c6.csv"), opts);
    expect(r.profile).toBe("c6-conta");
    expect(r.transactions.map((t) => t.amount)).toEqual([-119.9, 3000]);
    expect(r.transactions[0].description).toBe("Pix enviado ACADEMIA SMART FIT");
  });

  it("C6 fatura (valor em R$, compra vira saída)", () => {
    const r = csvParser.parse(fixture("c6-cartao.csv"), opts);
    expect(r.profile).toBe("c6-cartao");
    expect(r.transactions.map((t) => [t.description, t.amount])).toEqual([
      ["SPOTIFY", -21.9],
      ["RENNER", -100],
    ]);
  });

  it("Itaú sem cabeçalho (colunas inferidas)", () => {
    const r = csvParser.parse(fixture("itau-sem-cabecalho.csv"), opts);
    expect(r.profile).toBe("sem-cabecalho");
    expect(r.transactions.map((t) => [t.date, t.description, t.amount])).toEqual([
      ["2026-11-05", "PIX RECEBIDO FULANO", 250],
      ["2026-11-06", "SABESP", -92.1],
      ["2026-11-07", "IFOOD *IFOOD", -45],
    ]);
  });

  it("opção creditCard força inversão de sinal", () => {
    const r = csvParser.parse("data;descricao;valor\n01/11/2026;LOJA;100,00", { accountId: "c", creditCard: true });
    expect(r.transactions[0].amount).toBe(-100);
  });

  it("CSV inválido gera erro amigável", () => {
    expect(() => csvParser.parse("foo;bar\nbaz;qux", opts)).toThrow(/colunas/);
  });

  it("lê o CSV de exemplo de public/exemplos", () => {
    const r = csvParser.parse(publicFile("exemplos/nubank-conta-exemplo.csv"), opts);
    expect(r.transactions.length).toBeGreaterThan(80);
    expect(r.transactions.every((t) => t.fitId)).toBe(true);
  });
});

describe("detecção de formato, encoding e PDF", () => {
  it("detecta formato por extensão/conteúdo", () => {
    expect(detectFormat("extrato.OFX")).toBe("ofx");
    expect(detectFormat("extrato.csv", "a;b")).toBe("csv");
    expect(detectFormat("extrato.txt", "OFXHEADER:100")).toBe("ofx");
    expect(detectFormat("fatura.pdf")).toBe("pdf");
    expect(parseStatement("x.ofx", fixture("itau-sgml.ofx"), opts).format).toBe("ofx");
  });

  it("decodifica Windows-1252 quando não é UTF-8", () => {
    const latin1 = new Uint8Array([0x44, 0xe9, 0x62, 0x69, 0x74, 0x6f]); // "Débito" em 1252
    expect(decodeStatementBytes(latin1)).toBe("Débito");
    expect(decodeStatementBytes(new TextEncoder().encode("\uFEFFCrédito"))).toBe("Crédito");
  });

  it("PDF é stub com interface definida (v1.1)", async () => {
    expect(pdfParser.format).toBe("pdf");
    await expect(pdfParser.parse(new ArrayBuffer(0), opts)).rejects.toBeInstanceOf(NotImplementedError);
  });
});
