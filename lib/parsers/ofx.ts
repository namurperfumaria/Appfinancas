import type { ParsedTransaction } from "@/lib/domain/types";
import {
  ParseError,
  maskAccountNumber,
  parseAmount,
  parseDate,
  type ParseOptions,
  type ParseResult,
  type StatementParser,
} from "./common";

/**
 * Lê o valor de uma tag OFX dentro de um bloco. Funciona para SGML (OFX 1.x,
 * tags sem fechamento: `<TRNAMT>-12.34`) e XML (OFX 2.x: `<TRNAMT>-12.34</TRNAMT>`).
 */
function tag(block: string, name: string): string | undefined {
  const re = new RegExp(`<${name}>([^<\\r\\n]*)`, "i");
  const m = block.match(re);
  if (!m) return undefined;
  const value = decodeEntities(m[1].trim());
  return value === "" ? undefined : value;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function blocks(content: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${name}>([\\s\\S]*?)(?=<\\/${name}>|<${name}>|<\\/BANKTRANLIST>|$)`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) out.push(m[1]);
  return out;
}

export function isOfx(content: string): boolean {
  const head = content.slice(0, 2000).toUpperCase();
  return head.includes("OFXHEADER") || head.includes("<OFX>") || head.includes("<?OFX");
}

export const ofxParser: StatementParser = {
  format: "ofx",
  parse(content: string, options: ParseOptions): ParseResult {
    if (!isOfx(content) && !/<STMTTRN>/i.test(content)) {
      throw new ParseError("Arquivo não parece ser OFX (cabeçalho OFXHEADER/<OFX> ausente).");
    }
    const warnings: string[] = [];
    const isXml = /<\?xml|<\?OFX/i.test(content.slice(0, 500));
    const creditCard = options.creditCard ?? /<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(content);

    const transactions: ParsedTransaction[] = [];
    const trnBlocks = blocks(content, "STMTTRN");
    trnBlocks.forEach((b, i) => {
      const dateRaw = tag(b, "DTPOSTED") ?? tag(b, "DTUSER");
      const amountRaw = tag(b, "TRNAMT");
      const date = dateRaw ? parseDate(dateRaw) : null;
      const amount = amountRaw ? parseAmount(amountRaw) : null;
      if (!date || amount === null) {
        warnings.push(`Lançamento ${i + 1} ignorado: data ou valor inválido.`);
        return;
      }
      const name = tag(b, "NAME");
      const memo = tag(b, "MEMO");
      // Muitos bancos BR repetem a informação em NAME e MEMO; usa a mais completa.
      let description = memo ?? name ?? tag(b, "PAYEE") ?? "";
      if (name && memo && !memo.toUpperCase().includes(name.toUpperCase()) && !name.toUpperCase().includes(memo.toUpperCase())) {
        description = `${name} ${memo}`;
      } else if (name && memo && name.length > memo.length) {
        description = name;
      }
      const fitId = tag(b, "FITID");
      transactions.push({
        date,
        description: description.replace(/\s+/g, " ").trim(),
        amount,
        accountId: options.accountId,
        ...(fitId ? { fitId } : {}),
      });
    });

    if (trnBlocks.length === 0) warnings.push("Nenhum lançamento <STMTTRN> encontrado.");

    const ledger = blocks(content, "LEDGERBAL")[0];
    const balance = ledger ? parseAmount(tag(ledger, "BALAMT") ?? "") ?? undefined : undefined;
    const balanceDateRaw = ledger ? tag(ledger, "DTASOF") : undefined;

    return {
      format: "ofx",
      profile: isXml ? "ofx-xml" : "ofx-sgml",
      transactions,
      warnings,
      account: {
        bankId: tag(content, "BANKID") ?? tag(content, "ORG"),
        maskedAccount: maskAccountNumber(tag(content, "ACCTID")),
        balance,
        balanceDate: balanceDateRaw ? parseDate(balanceDateRaw) ?? undefined : undefined,
        creditCard,
      },
    };
  },
};
