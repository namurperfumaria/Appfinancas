import { ManualUploadProvider } from "./manual-upload";
import { OpenFinanceAggregatorStub } from "./open-finance";
import type { BankDataProvider } from "./types";

export * from "./types";
export { ManualUploadProvider } from "./manual-upload";
export { OpenFinanceAggregatorStub } from "./open-finance";

export const manualUpload = new ManualUploadProvider();

/** Provedores conhecidos; apenas o upload manual está disponível no MVP. */
export const providers: BankDataProvider[] = [
  manualUpload,
  new OpenFinanceAggregatorStub("pluggy", "Pluggy (Open Finance)"),
  new OpenFinanceAggregatorStub("belvo", "Belvo (Open Finance)"),
];
