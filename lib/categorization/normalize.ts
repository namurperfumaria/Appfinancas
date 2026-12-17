/**
 * Limpeza de descrições de extrato (passo 1 do pipeline em docs/01-plano-produto.md).
 */

const ACQUIRER_PREFIX =
  /^(PAGSEGURO|PAGSEG|PAG|MERCADOPAGO|MERCPAGO|MP|STONE|SUMUP|CIELO|EC|PICPAY|PAYPAL|PP|GETNET|SQ|IZ|EBANX|EBN)\s?\*\s?/;

/** Prefixos de tipo de operação: removidos só para obter o estabelecimento/pessoa. */
const OPERATION_PREFIXES = [
  "TRANSFERENCIA PIX ENVIADA", "TRANSFERENCIA PIX RECEBIDA", "TRANSFERENCIA ENVIADA PELO PIX",
  "TRANSFERENCIA RECEBIDA PELO PIX", "PIX ENVIADO", "PIX RECEBIDO", "PIX TRANSF", "PIX QRS", "PIX",
  "TED ENVIADA", "TED RECEBIDA", "DOC ENVIADO", "TRANSF RECEBIDA", "TRANSF ENVIADA",
  "TRANSFERENCIA RECEBIDA", "TRANSFERENCIA ENVIADA", "COMPRA NO DEBITO", "COMPRA DEBITO",
  "COMPRA CARTAO DEB", "COMPRA CARTAO", "MASTERCARD", "VISA ELECTRON", "VISA", "MAESTRO", "ELO", "HIPERCARD", "COMPRA COM CARTAO", "COMPRA", "PAGAMENTO DE BOLETO",
  "PAG BOLETO", "PAGTO BOLETO", "CRED SALARIO", "PAGTO SALARIO", "PAGAMENTO SALARIO", "CREDITO SALARIO", "DEBITO AUTOMATICO", "DEB AUTOM", "DEB AUT", "ENVIADO", "RECEBIDO",
];

const CITIES = [
  "SAO PAULO", "RIO DE JANEIRO", "BELO HORIZONTE", "CURITIBA", "PORTO ALEGRE", "BRASILIA",
  "SALVADOR", "RECIFE", "FORTALEZA", "CAMPINAS", "GOIANIA", "FLORIANOPOLIS", "OSASCO",
  "SANTO ANDRE", "SAO BERNARDO", "BARUERI", "NITEROI", "MANAUS", "BELEM", "VITORIA",
];
const UFS =
  "AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO";

export function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Normaliza: maiúsculas, sem acentos, sem datas/horários, sem códigos de autorização
 * (`*A1B2`), sem cidade/UF/país no fim. Mantém prefixos (PIX ENVIADO, PAG*) para as regras.
 */
export function normalizeDescription(raw: string): string {
  let s = stripAccents(raw).toUpperCase();
  s = s.replace(/[\t\r\n]+/g, " ");
  s = s.replace(/\bPARC(ELA)?\s*\d{1,2}\s*\/\s*\d{1,2}\b/g, " "); // parcela 01/12 (antes das datas, senão sobra "PARC")
  s = s.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " "); // datas 12/03 e 12/03/2026
  s = s.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " "); // horários
  s = s.replace(/\*(?=[A-Z0-9]*\d)[A-Z0-9]{3,}/g, "*"); // códigos *A1B2C3
  s = s.replace(/\s+/g, " ").trim();
  // país / cidade / UF no fim
  s = s.replace(/\s+(BRA|BR)$/, "");
  for (const c of CITIES) {
    const re = new RegExp(`\\s+${c}(\\s+(${UFS}))?$`);
    if (re.test(s) && s.replace(re, "").trim().length > 0) s = s.replace(re, "");
  }
  const uf = new RegExp(`^(.+\\S)\\s+(${UFS})$`);
  const m = s.match(uf);
  if (m && m[1].split(" ").length >= 2) s = m[1];
  return s.replace(/\s+/g, " ").trim();
}

/** Remove prefixo de adquirente (PAG*, MP*, STONE*...): o que vem depois é o lojista real. */
export function stripAcquirer(normalized: string): string {
  return normalized.replace(ACQUIRER_PREFIX, "").trim();
}

/** Descrição "núcleo": sem adquirente e sem tipo de operação (PIX ENVIADO, COMPRA...). */
export function coreDescription(normalized: string): string {
  let s = stripAcquirer(normalized);
  let changed = true;
  while (changed) {
    changed = false;
    s = s.replace(/^[-–:\s]+/, "");
    for (const p of OPERATION_PREFIXES) {
      if (s === p) break;
      if (s.startsWith(p + " ") || s.startsWith(p + "-") || s.startsWith(p + ":")) {
        s = s.slice(p.length).trim();
        changed = true;
        break;
      }
    }
    const again = stripAcquirer(s);
    if (again !== s) {
      s = again;
      changed = true;
    }
  }
  s = s.replace(/^[-–:\s]+/, "").trim();
  // Nubank/Inter: "PIX - JOAO DA SILVA - •••.123.456-•• - BANCO X" → fica só o nome
  if (/\b(PIX|TRANSF|TED)/.test(normalized) && s.includes(" - ")) s = s.split(" - ")[0].trim();
  return s;
}

/** Chave estável do estabelecimento: núcleo sem números soltos (loja 1234, CPF/CNPJ) e sem pontuação. */
export function merchantKeyOf(normalized: string): string {
  const core = coreDescription(normalized) || normalized;
  const key = core
    .replace(/\d{2,3}\.?\d{3}\.?\d{3}[/-]?\d{0,4}-?\d{2}/g, " ") // CPF/CNPJ
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return key || core || normalized;
}

const LOWER_WORDS = new Set(["DA", "DE", "DO", "DAS", "DOS", "E"]);

export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w, i) =>
      i > 0 && LOWER_WORDS.has(w.toUpperCase()) ? w : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join(" ");
}
