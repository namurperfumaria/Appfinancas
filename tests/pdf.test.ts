import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractPdfLines, itemsToLines, parsePdfLines, PdfPasswordError } from "@/lib/parsers";
import { createKvRepositories, MemoryStore } from "@/lib/repositories";
import { ensureAccount, importPdf } from "@/lib/services/finance";

const pdf = (name: string) => readFileSync(join(__dirname, "fixtures", "pdf", name));
const today = new Date("2026-12-17T12:00:00Z");
const opts = { accountId: "acc1", today };

describe("leitura de PDF (arquivos gerados por scripts/gerar-pdfs-teste.py)", () => {
  it("fatura no estilo Nubank: compras viram saída, pagamento e estorno viram entrada", async () => {
    const r = parsePdfLines(await extractPdfLines(pdf("fatura-nubank.pdf")), opts);
    expect(r.profile).toBe("pdf-nubank-fatura");
    expect(r.account?.creditCard).toBe(true);
    expect(r.transactions.map((t) => [t.date, t.description, t.amount])).toEqual([
      ["2026-11-05", "PAGAMENTO DE FATURA", 900],
      ["2026-11-07", "IFOOD *IFOOD", -45.9],
      ["2026-11-09", "UBER *TRIP", -23.5],
      ["2026-11-12", "NETFLIX.COM", -55.9],
      ["2026-11-15", "MAGAZINE LUIZA - PARCELA 2/10", -120],
      ["2026-11-20", "SUPERMERCADO ANGELONI", -812.3],
      ["2026-11-22", "ESTORNO DE UBER *TRIP", 23.5],
      ["2026-11-28", "IOF DE COMPRA INTERNACIONAL", -1.2],
    ]);
  });

  it("extrato no estilo Itaú: sinais do PDF e linhas de saldo ignoradas", async () => {
    const r = parsePdfLines(await extractPdfLines(pdf("extrato-itau.pdf")), opts);
    expect(r.profile).toBe("pdf-itau-extrato");
    expect(r.transactions.map((t) => t.amount)).toEqual([-150, 6200, -212.45, -98.1, 3.21]);
    expect(r.transactions.find((t) => t.amount === -98.1)?.description).toBe("SABESP");
    expect(r.transactions.some((t) => /SALDO/.test(t.description))).toBe(false);
  });

  it("extrato no estilo Bradesco: data herdada do dia e sinal pela coluna de saldo", async () => {
    const r = parsePdfLines(await extractPdfLines(pdf("extrato-bradesco.pdf")), opts);
    expect(r.transactions.map((t) => [t.date, t.description, t.amount])).toEqual([
      ["2026-11-03", "TRANSFERENCIA PIX REM: JOAO", -200],
      ["2026-11-03", "CONTA DE LUZ CELESC", -150],
      ["2026-11-05", "PIX RECEBIDO CLIENTE ABC", 1500],
      ["2026-11-05", "DROGARIA CATARINENSE", -35.9],
    ]);
  });

  it("PDF com senha: pede a senha e abre com a senha certa", async () => {
    await expect(extractPdfLines(pdf("extrato-com-senha.pdf"))).rejects.toBeInstanceOf(PdfPasswordError);
    await expect(extractPdfLines(pdf("extrato-com-senha.pdf"), "000")).rejects.toMatchObject({ incorrect: true });
    const r = parsePdfLines(await extractPdfLines(pdf("extrato-com-senha.pdf"), "12345"), opts);
    expect(r.transactions).toHaveLength(5);
  });

  it("importa a fatura pelo fluxo completo, categoriza e não duplica", async () => {
    const repos = createKvRepositories(new MemoryStore());
    await ensureAccount({ id: "nu", nome: "Nubank cartão", tipo: "cartao" }, repos);
    const bytes = pdf("fatura-nubank.pdf");
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const a = await importPdf("fatura.pdf", ab, "nu", { creditCard: true, repos, today });
    expect(a.format).toBe("pdf");
    expect(a.added).toBe(8);
    const all = await repos.transactions.list();
    const cat = (d: string) => all.find((t) => t.description === d)?.categoryId;
    expect(cat("PAGAMENTO DE FATURA")).toBe("transferencias.fatura");
    expect(cat("NETFLIX.COM")).toMatch(/^assinaturas\./);
    expect(cat("IFOOD *IFOOD")).toBe("alimentacao.delivery");
    const again = await importPdf("fatura.pdf", ab, "nu", { creditCard: true, repos, today });
    expect(again.added).toBe(0);
  });
});

describe("parsePdfLines (linhas soltas)", () => {
  const run = (lines: string[], extra: Partial<Parameters<typeof parsePdfLines>[1]> = {}) =>
    parsePdfLines([lines], { ...opts, ...extra }).transactions.map((t) => [t.date, t.description, t.amount]);

  it("completa o ano: compra de dezembro em fatura de janeiro é do ano anterior", () => {
    expect(
      run(["FATURA DO CARTAO", "VENCIMENTO 10/01/2027", "20/12 LOJA X 50,00", "03/01 LOJA Y 10,00"], {
        today: new Date("2027-01-05T12:00:00Z"),
      }),
    ).toEqual([
      ["2026-12-20", "LOJA X", -50],
      ["2027-01-03", "LOJA Y", -10],
    ]);
  });

  it("sem sinais e sem saldo: usa palavras de entrada e avisa para conferir", () => {
    const r = parsePdfLines([["EXTRATO", "01/11/2026 TED RECEBIDA EMPRESA 1.000,00", "02/11/2026 PADARIA PAO QUENTE 12,50"]], opts);
    expect(r.transactions.map((t) => t.amount)).toEqual([1000, -12.5]);
    expect(r.warnings[0]).toMatch(/Confira/);
  });

  it("saldo decide o sinal mesmo sem palavra-chave", () => {
    expect(
      run(["01/11/2026 SALDO ANTERIOR 100,00", "02/11/2026 JOSE DA SILVA 50,00 150,00", "03/11/2026 MERCADO BOM 30,00 120,00"]),
    ).toEqual([
      ["2026-11-02", "JOSE DA SILVA", 50],
      ["2026-11-03", "MERCADO BOM", -30],
    ]);
  });

  it("aceita D/C no fim e datas '12 NOV 2026'", () => {
    expect(run(["12 NOV 2026 COMPRA DEBITO PADARIA 15,00 D", "13 NOV 2026 DEPOSITO 200,00 C"])).toEqual([
      ["2026-11-12", "COMPRA DEBITO PADARIA", -15],
      ["2026-11-13", "DEPOSITO", 200],
    ]);
  });

  it("PDF sem texto (escaneado) dá erro claro", () => {
    expect(() => parsePdfLines([[]], opts)).toThrow(/imagem|escaneada/);
  });

  it("PDF sem lançamentos reconhecíveis dá erro claro", () => {
    expect(() => parsePdfLines([["Contrato de adesão", "Cláusula 1 blá 2026"]], opts)).toThrow(/Não reconheci/);
  });
});

describe("itemsToLines", () => {
  it("junta pedaços na mesma altura e ordena por x", () => {
    const it = (s: string, x: number, y: number) => ({ str: s, transform: [10, 0, 0, 10, x, y], width: s.length * 5 });
    expect(itemsToLines([it("45,90", 500, 700), it("07 NOV", 40, 700.5), it("IFOOD", 100, 700), it("Cabeçalho", 40, 750)])).toEqual([
      "Cabeçalho",
      "07 NOV IFOOD 45,90",
    ]);
  });
});

describe("entrada x saída (correção de 17/12: PIX recebido entrando como saída)", () => {
  const run = (lines: string[], extra: Partial<Parameters<typeof parsePdfLines>[1]> = {}) =>
    parsePdfLines([lines], { ...opts, ...extra });
  const amounts = (r: ReturnType<typeof parsePdfLines>) => r.transactions.map((t) => [t.description, t.amount]);

  // extrato do Itaú que cita fatura e limite: antes era lido como fatura e todos os sinais inverteram
  const itau = [
    "ITAU UNIBANCO S.A.",
    "EXTRATO CONTA CORRENTE AGENCIA 1234 CONTA 12345-6",
    "LIMITE DA CONTA 1.000,00",
    "02/01/2026 PIX RECEBIDO NOELI MUELLER 125,00",
    "07/01/2026 PIX ENVIADO ARTHUR NEVES -210,00",
    "08/01/2026 DEBITO AUTOMATICO FATURA ITAU UNICLASS MC -4.008,15",
    "15/01/2026 SALARIO CORTEVA AGRISCIENCE DO 2.620,74",
    "19/01/2026 PAGAMENTO BOLETO CONDOMINIO -58,43",
  ];

  it("extrato que cita 'fatura' e 'limite' continua extrato", () => {
    const r = run(itau);
    expect(r.account?.creditCard).toBe(false);
    expect(amounts(r)).toEqual([
      ["PIX RECEBIDO NOELI MUELLER", 125],
      ["PIX ENVIADO ARTHUR NEVES", -210],
      ["DEBITO AUTOMATICO FATURA ITAU UNICLASS MC", -4008.15],
      ["SALARIO CORTEVA AGRISCIENCE DO", 2620.74],
      ["PAGAMENTO BOLETO CONDOMINIO", -58.43],
    ]);
  });

  it("extrato enviado numa conta de cartão é lido como extrato e avisa", () => {
    const r = run(itau, { creditCard: true });
    expect(r.account?.creditCard).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/parece extrato/);
    expect(r.transactions[0].amount).toBe(125);
  });

  it("traço solto antes do valor não transforma PIX recebido em saída", () => {
    const r = run(["EXTRATO", "02/11/2026 PIX RECEBIDO - FULANO - 100,00", "03/11/2026 COMPRA MERCADO -50,00"]);
    expect(amounts(r)).toEqual([
      ["PIX RECEBIDO - FULANO", 100],
      ["COMPRA MERCADO", -50],
    ]);
  });

  it("seções 'Total de entradas' e 'Total de saídas' dão o sentido (estilo Nubank conta)", () => {
    const r = run([
      "EXTRATO NU PAGAMENTOS",
      "02 NOV 2026 Total de entradas + 1.500,00",
      "Transferência recebida pelo Pix FULANO DE TAL 1.500,00",
      "Total de saídas - 200,00",
      "Transferência enviada pelo Pix CICLANO 150,00",
      "Compra no débito PADARIA 50,00",
      "03 NOV 2026 Total de entradas + 10,00",
      "Reembolso LOJA X 10,00",
    ]);
    expect(amounts(r)).toEqual([
      ["TRANSFERENCIA RECEBIDA PELO PIX FULANO DE TAL", 1500],
      ["TRANSFERENCIA ENVIADA PELO PIX CICLANO", -150],
      ["COMPRA NO DEBITO PADARIA", -50],
      ["REEMBOLSO LOJA X", 10],
    ]);
  });

  it("aceita (+) e (-) depois do valor (estilo Banco do Brasil)", () => {
    const r = run(["EXTRATO DE CONTA CORRENTE", "02/11/2026 PIX - RECEBIDO FULANO 100,00 (+)", "03/11/2026 PIX - ENVIADO CICLANO 40,00 (-)"]);
    expect(amounts(r)).toEqual([
      ["PIX - RECEBIDO FULANO", 100],
      ["PIX - ENVIADO CICLANO", -40],
    ]);
  });

  it("sem sinal: PIX recebido é entrada e PIX enviado é saída pelas palavras", () => {
    const r = run(["EXTRATO", "02/11/2026 PIX RECEBIDO FULANO 100,00", "03/11/2026 PIX ENVIADO CICLANO 40,00", "04/11/2026 TED RECEBIDA EMPRESA 900,00"]);
    expect(amounts(r).map((x) => x[1])).toEqual([100, -40, 900]);
    expect(r.warnings).toEqual([]);
  });

  it("fatura de verdade continua fatura", () => {
    const r = run(["FATURA DO CARTAO", "TOTAL DA FATURA 300,00", "VENCIMENTO 10/12/2026", "LIMITE TOTAL 5.000,00", "05/11 LOJA A 300,00", "06/11 PAGAMENTO EFETUADO -500,00"]);
    expect(r.account?.creditCard).toBe(true);
    expect(amounts(r)).toEqual([
      ["LOJA A", -300],
      ["PAGAMENTO DE FATURA", 500],
    ]);
  });

  it("reenviar o PDF corrige lançamentos que entraram com o sinal trocado", async () => {
    const repos = createKvRepositories(new MemoryStore());
    await ensureAccount({ id: "itau", nome: "Itaú", tipo: "corrente" }, repos);
    const bytes = pdf("extrato-itau.pdf");
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await importPdf("extrato.pdf", ab, "itau", { repos, today });
    // simula a importação antiga, com todos os sinais invertidos
    const broken = (await repos.transactions.list()).map((t) => ({ ...t, amount: -t.amount, dedupKey: t.dedupKey.replace(`|${t.amount.toFixed(2)}|`, `|${(-t.amount).toFixed(2)}|`) }));
    await repos.transactions.saveAll(broken);
    const r = await importPdf("extrato.pdf", ab, "itau", { repos, today });
    expect(r.fixed).toBe(5);
    expect(r.added).toBe(0);
    const all = await repos.transactions.list();
    expect(all).toHaveLength(5);
    expect(all.find((t) => t.description.startsWith("SALARIO"))?.amount).toBe(6200);
    const again = await importPdf("extrato.pdf", ab, "itau", { repos, today });
    expect(again.fixed).toBe(0);
    expect(again.added).toBe(0);
  });
});

describe("fatura em duas colunas (estilo Santander)", () => {
  it("separa os dois lançamentos que ficam na mesma linha", () => {
    const r = parsePdfLines(
      [[
        "SANTANDER FATURA DO CARTAO",
        "TOTAL A PAGAR 1.234,56 VENCIMENTO 20/12/2026 PAGAMENTO MINIMO 150,00",
        "22/07 APP*GOQUADROS 05/07 99,99 15/11 FEITO PAO PADARIA E CO 36,41",
        "22/10 MERCADOLIVRE*MERCADOL 02/03 112,26 3 22/11 ANTHROPIC* CLAUDE SUB 115,44",
        "06/11 PAGAMENTO DE FATURA -20,00",
      ]],
      { accountId: "c", today },
    );
    expect(r.account?.creditCard).toBe(true);
    expect(r.transactions.map((t) => [t.date, t.description, t.amount])).toEqual([
      ["2026-07-22", "APP*GOQUADROS PARC 05/07", -99.99],
      ["2026-11-15", "FEITO PAO PADARIA E CO", -36.41],
      ["2026-10-22", "MERCADOLIVRE*MERCADOL PARC 02/03", -112.26],
      ["2026-11-22", "ANTHROPIC* CLAUDE SUB", -115.44],
      ["2026-11-06", "PAGAMENTO DE FATURA", 20],
    ]);
  });
});
