import {
  ProviderNotConfiguredError,
  type BankDataProvider,
  type ConsentSession,
  type ProviderAccount,
  type ProviderConnection,
  type ProviderId,
  type ProviderTransaction,
} from "./types";

/**
 * Stub de agregador Open Finance (v2). A implementação real roda SOMENTE no servidor
 * (rota/Edge Function), com client id/secret do agregador em variáveis de ambiente,
 * webhooks para sincronização e gravação no Supabase com RLS.
 *
 * TODO(v2): implementar PluggyProvider e/ou BelvoProvider:
 *  - createConsent → gerar connect token e abrir o widget do agregador
 *  - listConnections/listAccounts/fetchTransactions → APIs do agregador, paginado
 *  - mapear MCC e normalizar para ProviderTransaction (sinal: saída negativa)
 *  - revoke → revogar item/link no agregador e marcar conexão como revogada
 */
export class OpenFinanceAggregatorStub implements BankDataProvider {
  readonly requiresBackend = true;
  constructor(
    readonly id: Exclude<ProviderId, "manual">,
    readonly displayName: string,
  ) {}

  isAvailable(): boolean {
    return false;
  }
  async createConsent(): Promise<ConsentSession> {
    throw new ProviderNotConfiguredError(this.displayName);
  }
  async listConnections(): Promise<ProviderConnection[]> {
    throw new ProviderNotConfiguredError(this.displayName);
  }
  async listAccounts(): Promise<ProviderAccount[]> {
    throw new ProviderNotConfiguredError(this.displayName);
  }
  async fetchTransactions(): Promise<ProviderTransaction[]> {
    throw new ProviderNotConfiguredError(this.displayName);
  }
  async revoke(): Promise<void> {
    throw new ProviderNotConfiguredError(this.displayName);
  }
}
