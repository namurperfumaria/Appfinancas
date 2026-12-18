/**
 * Tipos de domínio compartilhados por parsers, categorização, métricas e UI.
 * Datas são strings ISO "AAAA-MM-DD" (sem fuso) — a competência é o mês civil
 * no fuso America/Sao_Paulo.
 */

/** Saída normalizada de qualquer parser (OFX, CSV, PDF, Open Finance). */
export interface ParsedTransaction {
  /** Data do lançamento, "AAAA-MM-DD". */
  date: string;
  /** Descrição bruta como veio do extrato. */
  description: string;
  /** Valor com sinal: negativo = saída/débito, positivo = entrada/crédito. */
  amount: number;
  /** Conta à qual o extrato pertence. */
  accountId: string;
  /** Identificador único do banco (OFX FITID, "Identificador" do Nubank). */
  fitId?: string;
}

export type TipoCategoria = "receita" | "despesa" | "transferencia" | "investimento";
export type Grupo503020 = "necessidades" | "desejos" | "poupanca" | "neutro";

export type OrigemCategoria =
  | "usuario" // regra aprendida de correção do usuário/consultor
  | "regra" // regra global (categorias.json)
  | "heuristica"
  | "manual" // editada pontualmente na revisão
  | "fallback"; // "A classificar"

export type TipoConta = "corrente" | "cartao" | "investimento" | "reserva";

export interface Account {
  id: string;
  nome: string;
  banco?: string;
  tipo: TipoConta;
  /** Saldo informado (ex.: LEDGERBAL do OFX ou digitado). Usado na reserva. */
  saldo?: number;
  /** Se true, o saldo conta como reserva de emergência. */
  ehReserva?: boolean;
  /** Cartão de crédito: dia em que a fatura fecha (1–31). Padrão: 7 dias antes do vencimento. */
  diaFechamento?: number;
  /** Cartão de crédito: dia do vencimento da fatura (1–31). */
  diaVencimento?: number;
}

export interface Transaction extends ParsedTransaction {
  id: string;
  /** Descrição normalizada (maiúsculas, sem acentos, sem ruído). */
  normalizedDescription: string;
  /** Chave do estabelecimento (usada nas regras do usuário). */
  merchantKey: string;
  /** Nome amigável do estabelecimento. */
  merchant: string;
  /** Id da subcategoria, ex.: "alimentacao.delivery". */
  categoryId: string;
  categorySource: OrigemCategoria;
  /** Chave de deduplicação. */
  dedupKey: string;
  importId?: string;
  createdAt: string;
  /** Marcado pelo detector de recorrência. */
  recurring?: boolean;
  /** Gasto extraordinário: fora do custo de vida. */
  extraordinary?: boolean;
}

/** Regra aprendida: "sempre que aparecer X, categorize como Y". */
export interface UserRule {
  id: string;
  /** merchantKey a que a regra se aplica. */
  merchantKey: string;
  /** Restringe a créditos ou débitos (PIX enviado x recebido para a mesma pessoa). */
  direction?: "credito" | "debito";
  categoryId: string;
  /** Nome amigável escolhido para o estabelecimento. */
  merchant?: string;
  createdAt: string;
  /** "usuario" ou "consultor" (consultor beneficia toda a carteira na v2). */
  author?: "usuario" | "consultor";
}

export interface Settings {
  /** Nome do titular, para detectar PIX/TED para si mesmo (transferência própria). */
  holderName?: string;
  /** Saldo de reserva informado manualmente (somado às contas marcadas como reserva). */
  reserveBalance?: number;
  /** Meta da reserva de emergência, em meses de custo de vida (3, 6 ou 12 conforme o perfil). Padrão: 6. */
  reserveTargetMonths?: number;
  /** Metas 50/30/20 ajustáveis (percentuais). */
  targets?: { necessidades: number; desejos: number; poupanca: number };
  theme?: "light" | "dark" | "system";
}

/** Tipo de meta (mesmos valores do check de `meta.tipo` em supabase/schema.sql). */
export type TipoMeta = "reserva" | "viagem" | "quitacao" | "compra" | "outra";

/**
 * Meta financeira livre (viagem, entrada do carro, quitar dívida…).
 * Mapeamento para a tabela `meta` do Supabase: nome → nome, tipo → tipo,
 * valorAlvo → valor_alvo, valorAtual → valor_atual, prazo → prazo, criadoEm → criado_em.
 * A reserva de emergência não é uma linha daqui: usa `Settings.reserveBalance` + contas de reserva.
 */
export interface Goal {
  id: string;
  nome: string;
  tipo: TipoMeta;
  /** Valor alvo em R$ (> 0). */
  valorAlvo: number;
  /** Valor já guardado em R$. */
  valorAtual: number;
  /** Data-limite "AAAA-MM-DD" (opcional). */
  prazo?: string;
  criadoEm: string;
}
