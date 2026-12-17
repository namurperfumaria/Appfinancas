import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

let browserClient: SupabaseClient | null = null;

/** Cliente Supabase do navegador (sessão em cookies, compartilhada com o proxy). null no modo local. */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  if (!browserClient) browserClient = createBrowserClient(cfg.url, cfg.anonKey);
  return browserClient;
}

/** Igual a getSupabaseBrowserClient, mas falha com mensagem clara no modo local. */
export function requireSupabaseBrowserClient(): SupabaseClient {
  const c = getSupabaseBrowserClient();
  if (!c) throw new Error("A nuvem ainda não foi configurada (variáveis NEXT_PUBLIC_SUPABASE_* ausentes).");
  return c;
}

/** URL absoluta de retorno dos e-mails de autenticação (link mágico, confirmação, recuperação). */
export function authRedirectUrl(next = "/"): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/auth/confirm?next=${encodeURIComponent(next)}`;
}
