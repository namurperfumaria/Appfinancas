import type { ParsedTransaction, TipoConta } from "@/lib/domain/types";

/**
 * Contrato para fontes de dados bancários. O MVP usa apenas "upload manual";
 * a v2 adiciona Open Finance Brasil via agregador regulado (Pluggy, Belvo ou Klavi),
 * evitando certificação própria como instituição receptora.
 */

export type ProviderId = "manual" | "pluggy" | "belvo";

export interface ConsentRequest {
  userId: string;
  /** Finalidade exibida ao titular (LGPD + regras do BCB). */
  purpose: string;
  /** Prazo do consentimento em meses (Open Finance: até 12). */
  durationMonths: number;
  /** Instituição escolhida pelo usuário, quando o agregador permite pré-seleção. */
  institutionId?: string;
}

export interface ConsentSession {
  /** URL/token do widget do agregador (Pluggy Connect, Belvo Widget). */
  connectUrl?: string;
  connectToken?: string;
  expiresAt?: string;
}

export interface ProviderConnection {
  id: string;
  provider: ProviderId;
  institutionName: string;
  status: "ativa" | "expirada" | "revogada" | "erro";
  consentExpiresAt?: string;
  lastSyncAt?: string;
}

export interface ProviderAccount {
  externalId: string;
  connectionId: string;
  name: string;
  type: TipoConta;
  /** Número mascarado (••••1234). */
  maskedNumber?: string;
  balance?: number;
}

export interface ProviderTransaction extends ParsedTransaction {
  /** MCC quando disponível (cartão/Open Finance) — passo 4 do pipeline de categorização. */
  mcc?: string;
  /** Categoria sugerida pelo agregador (usada só como dica). */
  providerCategory?: string;
}

export interface FetchRange {
  from: string; // AAAA-MM-DD
  to: string; // AAAA-MM-DD
}

export interface BankDataProvider {
  readonly id: ProviderId;
  readonly displayName: string;
  /** true se o provedor depende de backend/credenciais configuradas. */
  readonly requiresBackend: boolean;
  isAvailable(): boolean;
  /** Inicia o fluxo de consentimento (Open Finance). Upload manual não precisa. */
  createConsent(req: ConsentRequest): Promise<ConsentSession>;
  listConnections(userId: string): Promise<ProviderConnection[]>;
  listAccounts(connectionId: string): Promise<ProviderAccount[]>;
  fetchTransactions(accountExternalId: string, range: FetchRange): Promise<ProviderTransaction[]>;
  /** Revoga o consentimento (direito do titular — LGPD art. 18). */
  revoke(connectionId: string): Promise<void>;
}

export class ProviderNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`Provedor ${provider} não configurado (previsto para a v2).`);
    this.name = "ProviderNotConfiguredError";
  }
}
