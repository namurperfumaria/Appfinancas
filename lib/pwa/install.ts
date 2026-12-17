/**
 * Regras para oferecer "instalar na tela de início" (PWA).
 * Funções puras para poder testar sem navegador.
 */

export type InstallPlatform =
  /** Já aberto como app (tela de início). */
  | "instalado"
  /** iPhone/iPad no Safari: instalação manual por Compartilhar → Adicionar à Tela de Início. */
  | "ios-safari"
  /** iPhone/iPad em outro navegador (Chrome, Instagram...): precisa abrir no Safari. */
  | "ios-outro"
  /** Android/desktop com Chrome/Edge: botão nativo via beforeinstallprompt. */
  | "prompt"
  /** Navegador sem suporte conhecido: não mostra nada. */
  | "indisponivel";

export interface InstallEnv {
  userAgent: string;
  /** matchMedia("(display-mode: standalone)").matches */
  standalone: boolean;
  /** navigator.standalone (Safari iOS) */
  iosStandalone?: boolean;
  /** iPadOS se apresenta como Mac: maxTouchPoints > 1 ajuda a detectar. */
  maxTouchPoints?: number;
  /** O evento beforeinstallprompt já chegou. */
  hasPrompt: boolean;
}

export function isIOS(env: Pick<InstallEnv, "userAgent" | "maxTouchPoints">): boolean {
  const ua = env.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && (env.maxTouchPoints ?? 0) > 1;
}

/** Safari "de verdade" no iOS: sem marcas de outros navegadores ou de navegadores embutidos. */
export function isIOSSafari(ua: string): boolean {
  return /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|Line\/|WhatsApp/i.test(ua);
}

export function detectInstallPlatform(env: InstallEnv): InstallPlatform {
  if (env.standalone || env.iosStandalone) return "instalado";
  if (isIOS(env)) return isIOSSafari(env.userAgent) ? "ios-safari" : "ios-outro";
  if (env.hasPrompt) return "prompt";
  return "indisponivel";
}

/** Depois de "Agora não", volta a sugerir só após este intervalo. */
export const DISMISS_DAYS = 14;

export function shouldShowInstall(platform: InstallPlatform, dismissedAt: string | null, now: Date = new Date()): boolean {
  if (platform === "instalado" || platform === "indisponivel") return false;
  if (!dismissedAt) return true;
  const t = Date.parse(dismissedAt);
  if (Number.isNaN(t)) return true;
  return now.getTime() - t >= DISMISS_DAYS * 86_400_000;
}
