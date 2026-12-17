import type { OrigemCategoria, ParsedTransaction, UserRule } from "@/lib/domain/types";
import { coreDescription, merchantKeyOf, normalizeDescription, stripAccents, titleCase } from "./normalize";
import { FALLBACK_CATEGORY, REGRAS_GLOBAIS, getSubcategoria, type RegraGlobal } from "./taxonomy";

/** Padrões curtos/ambíguos que só casam como palavra inteira (ver observacoes em categorias.json). */
const WHOLE_WORD = new Set([
  "EXTRA", "RAIA", "TIM", "LCI", "LCA", "JCP", "IOF", "VIVO", "CAFE", "MERCADO", "SKY",
  "CLARO", "POSTO", "METRO", "HOTEL", "MULTA", "SAQUE", "JUROS", "SHELL", "ZARA",
]);
const MAX_WHOLE_WORD_LEN = 5;
/** Padrões curtos que são prefixos intencionais (APLIC → APLICACAO, APLIC CDB). */
const PREFIX_OK = new Set(["APLIC"]);

/** Estabelecimentos genéricos: o nome amigável vem da própria descrição. */
const GENERIC_MERCHANTS = new Set([
  "PIX enviado", "PIX recebido", "Transferência recebida", "TED", "DOC", "Empregador",
  "Empresa própria", "Supermercado", "Mercado", "Padaria", "Hortifruti", "Restaurante",
  "Cafeteria", "Drogaria", "Farmácia", "Laboratório", "Odontologia", "Posto de combustível",
  "Estacionamento", "Condomínio", "Aluguel", "Hotel", "Colégio", "Escola", "Universidade",
  "Faculdade", "Livraria", "Barbearia", "Petshop", "Estorno", "Conta própria", "Banco",
  "Multa", "Aplicação", "Previdência", "Consórcio", "Seguro auto", "Seguro de vida",
  "Corretora", "Cartão", "Resgate",
]);

interface CompiledRule extends RegraGlobal {
  pattern: string;
  regex: RegExp;
}

const REFUND_RE = /\b(ESTORNO|ESTORNADO|DEVOLUCAO|CANCELAMENTO)( DE)?( COMPRA)?\b/;
const REFUND_RE_ALL = new RegExp(REFUND_RE.source, "g");

const escapeRe =(s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function compile(r: RegraGlobal): CompiledRule {
  const pattern = stripAccents(r.padrao).toUpperCase().trim();
  const whole =
    WHOLE_WORD.has(pattern) ||
    (!PREFIX_OK.has(pattern) && pattern.replace(/[^A-Z0-9]/g, "").length <= MAX_WHOLE_WORD_LEN);
  const startsAlnum = /^[A-Z0-9]/.test(pattern);
  const endsAlnum = /[A-Z0-9]$/.test(pattern);
  const left = r.tipo === "comeca" ? "^" : whole && startsAlnum ? "(?:^|[^A-Z0-9])" : "";
  const right = whole && endsAlnum && !PREFIX_OK.has(pattern) ? "(?=$|[^A-Z0-9])" : "";
  return { ...r, pattern, regex: new RegExp(`${left}${escapeRe(pattern)}${right}`) };
}

// "comeca" antes de "contem"; dentro do tipo, padrão mais longo vence (UBER *EATS > UBER).
const COMPILED: CompiledRule[] = REGRAS_GLOBAIS.map(compile).sort((a, b) => {
  if (a.tipo !== b.tipo) return a.tipo === "comeca" ? -1 : 1;
  return b.pattern.length - a.pattern.length;
});

export interface CategorizationContext {
  userRules?: UserRule[];
  /** Nome do titular para detectar transferência para si mesmo. */
  holderName?: string;
}

export interface CategorizationResult {
  categoryId: string;
  source: OrigemCategoria;
  normalizedDescription: string;
  merchantKey: string;
  merchant: string;
  /** Regra/heurística aplicada (para auditoria e explicação na UI). */
  reason: string;
}

export function directionOf(amount: number): "credito" | "debito" {
  return amount < 0 ? "debito" : "credito";
}

export function findUserRule(rules: UserRule[] | undefined, merchantKey: string, amount: number): UserRule | undefined {
  if (!rules?.length) return undefined;
  const dir = directionOf(amount);
  return (
    rules.find((r) => r.merchantKey === merchantKey && r.direction === dir) ??
    rules.find((r) => r.merchantKey === merchantKey && !r.direction)
  );
}

/** Retorna regras globais que casam com a descrição, na ordem de prioridade. */
export function matchGlobalRules(normalized: string): CompiledRule[] {
  const candidates = [normalized];
  const core = coreDescription(normalized);
  if (core && core !== normalized) candidates.push(core);
  return COMPILED.filter((r) => candidates.some((c) => r.regex.test(c)));
}

function pickCompatible(matches: CompiledRule[], amount: number): CompiledRule | undefined {
  if (amount < 0) return matches.find((r) => getSubcategoria(r.categoria).tipo !== "receita");
  // crédito: prefere receita/transferência/investimento; despesa só se for a única (estorno)
  return matches.find((r) => getSubcategoria(r.categoria).tipo !== "despesa") ?? matches[0];
}

function friendlyMerchant(core: string, normalized: string, rule?: CompiledRule): string {
  if (rule && !GENERIC_MERCHANTS.has(rule.estabelecimento)) return rule.estabelecimento;
  const base = core || normalized;
  const cleaned = base.replace(/[*]+/g, " ").replace(/\s+/g, " ").trim();
  return titleCase(cleaned) || rule?.estabelecimento || "Desconhecido";
}

/** Pipeline: limpeza → regra do usuário → heurística de transferência própria → regras globais → heurísticas → "A classificar". */
export function categorize(
  tx: Pick<ParsedTransaction, "description" | "amount">,
  ctx: CategorizationContext = {},
): CategorizationResult {
  const normalized = normalizeDescription(tx.description);
  const core = coreDescription(normalized);
  const merchantKey = merchantKeyOf(normalized);

  // 2. Regra do usuário/consultor (prioridade máxima)
  const userRule = findUserRule(ctx.userRules, merchantKey, tx.amount);
  if (userRule) {
    return {
      categoryId: userRule.categoryId,
      source: "usuario",
      normalizedDescription: normalized,
      merchantKey,
      merchant: userRule.merchant ?? friendlyMerchant(core, normalized),
      reason: `Regra aprendida para "${merchantKey}"`,
    };
  }

  // 5a. Heurística: PIX/TED/transferência para o próprio titular → transferência própria (neutro)
  if (ctx.holderName) {
    const holder = stripAccents(ctx.holderName).toUpperCase().trim();
    if (holder.length >= 5 && /\b(PIX|TED|DOC|TRANSF)/.test(normalized) && core.includes(holder)) {
      return {
        categoryId: "transferencias.entre_contas",
        source: "heuristica",
        normalizedDescription: normalized,
        merchantKey,
        merchant: "Conta própria",
        reason: "Transferência para o próprio titular",
      };
    }
  }

  // 3a. Estorno/devolução de uma compra: volta para a categoria da despesa original,
  // para reduzir a despesa em vez de inflar a receita.
  if (tx.amount > 0 && REFUND_RE.test(normalized)) {
    const rest = normalized.replace(REFUND_RE_ALL, " ").replace(/\s+/g, " ").trim();
    const original = rest
      ? matchGlobalRules(rest).find((r) => getSubcategoria(r.categoria).tipo === "despesa")
      : undefined;
    if (original) {
      return {
        categoryId: original.categoria,
        source: "regra",
        normalizedDescription: normalized,
        merchantKey,
        merchant: friendlyMerchant(coreDescription(rest), rest, original),
        reason: `Estorno de "${original.pattern}": reduz a despesa`,
      };
    }
  }

  // 3. Regras globais
  const rule = pickCompatible(matchGlobalRules(normalized), tx.amount);
  if (rule) {
    return {
      categoryId: rule.categoria,
      source: "regra",
      normalizedDescription: normalized,
      merchantKey,
      merchant: friendlyMerchant(core, normalized, rule),
      reason: `Regra global "${rule.pattern}" (${rule.tipo})`,
    };
  }

  // 5b. Heurísticas simples
  if (tx.amount > 0 && /\b(PIX|TED|TRANSF)/.test(normalized)) {
    return {
      categoryId: "receitas.pix_recebido",
      source: "heuristica",
      normalizedDescription: normalized,
      merchantKey,
      merchant: friendlyMerchant(core, normalized),
      reason: "Crédito via PIX/TED sem regra",
    };
  }

  if (tx.amount < 0 && /\b(PIX|TED|DOC|TRANSF)/.test(normalized)) {
    return {
      categoryId: "transferencias.pix_enviado",
      source: "heuristica",
      normalizedDescription: normalized,
      merchantKey,
      merchant: friendlyMerchant(core, normalized),
      reason: "Envio via PIX/TED sem regra (confirme: transferência ou pagamento?)",
    };
  }

  // 6. Fallback
  return {
    categoryId: FALLBACK_CATEGORY,
    source: "fallback",
    normalizedDescription: normalized,
    merchantKey,
    merchant: friendlyMerchant(core, normalized),
    reason: "Nenhuma regra encontrada",
  };
}
