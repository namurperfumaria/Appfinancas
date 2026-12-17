import { parseStatement, type ParseResult } from "@/lib/parsers";
import type {
  BankDataProvider,
  ConsentSession,
  ProviderAccount,
  ProviderConnection,
  ProviderTransaction,
} from "./types";

/**
 * "Provedor" de upload manual: os dados vêm de arquivos OFX/CSV enviados pelo usuário.
 * Não há consentimento externo nem conexões; `importFile` é o ponto de entrada real.
 */
export class ManualUploadProvider implements BankDataProvider {
  readonly id = "manual" as const;
  readonly displayName = "Upload de extrato (OFX/CSV/PDF)";
  readonly requiresBackend = false;

  isAvailable(): boolean {
    return true;
  }

  importFile(fileName: string, content: string, accountId: string, creditCard?: boolean): ParseResult {
    return parseStatement(fileName, content, { accountId, creditCard });
  }

  async createConsent(): Promise<ConsentSession> {
    return {};
  }
  async listConnections(): Promise<ProviderConnection[]> {
    return [];
  }
  async listAccounts(): Promise<ProviderAccount[]> {
    return [];
  }
  async fetchTransactions(): Promise<ProviderTransaction[]> {
    return [];
  }
  async revoke(): Promise<void> {}
}
