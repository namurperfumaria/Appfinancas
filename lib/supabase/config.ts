/**
 * Detecta o modo de dados do app:
 * - "local": sem NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY → tudo no localStorage, sem login;
 * - "nuvem": com as duas variáveis → Supabase (Auth + Postgres com RLS).
 *
 * As variáveis NEXT_PUBLIC_* são embutidas no bundle no build (precisam ser lidas por nome literal).
 * A anon key é pública por definição (a segurança vem do RLS); a service_role NUNCA vai para o navegador.
 */

export type DataMode = "local" | "nuvem";

export interface PublicEnv {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function readPublicEnv(): PublicEnv {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

/** Configuração do Supabase, ou null quando faltar alguma variável (ou a URL for inválida). */
export function getSupabaseConfig(env: PublicEnv = readPublicEnv()): SupabaseConfig | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  if (!/^https?:\/\/[^\s/]+/i.test(url)) return null;
  return { url: url.replace(/\/+$/, ""), anonKey };
}

export function getDataMode(env: PublicEnv = readPublicEnv()): DataMode {
  return getSupabaseConfig(env) ? "nuvem" : "local";
}

export const isCloudMode = (env: PublicEnv = readPublicEnv()) => getDataMode(env) === "nuvem";

/** Rotas acessíveis sem login no modo nuvem. */
export const PUBLIC_PATHS = ["/entrar", "/cadastro", "/recuperar-senha", "/redefinir-senha", "/sair", "/auth", "/termos", "/privacidade"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Rotas de autenticação (renderizadas sem a navegação do app). */
export const AUTH_PATHS = ["/entrar", "/cadastro", "/recuperar-senha", "/redefinir-senha", "/sair"];

export function isAuthPath(pathname: string): boolean {
  return AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** Aceita só caminhos internos ("/x"), evitando open redirect ("//site", "https://…"). */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
