import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig, isPublicPath } from "./config";

/** Cliente Supabase para Route Handlers / Server Components (cookies do Next). */
export async function createSupabaseServerClient() {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const cookieStore = await cookies();
  return createServerClient(cfg.url, cfg.anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component: o proxy renova os cookies.
        }
      },
    },
  });
}

/**
 * Proxy (antigo middleware): renova a sessão e protege as rotas do app no modo nuvem.
 * No modo local não faz nada (o app funciona 100% no navegador).
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const cfg = getSupabaseConfig();
  if (!cfg) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(cfg.url, cfg.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims valida o JWT (não confie em getSession no servidor).
  const { data } = await supabase.auth.getClaims();
  const logged = Boolean(data?.claims?.sub);
  const { pathname, search } = request.nextUrl;

  if (!logged && !isPublicPath(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = "";
    url.searchParams.set("proximo", pathname + search);
    return redirectWithCookies(url, response);
  }
  if (logged && (pathname === "/entrar" || pathname === "/cadastro")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return redirectWithCookies(url, response);
  }
  return response;
}

function redirectWithCookies(url: URL, from: NextResponse) {
  const res = NextResponse.redirect(url);
  from.cookies.getAll().forEach((c) => res.cookies.set(c));
  return res;
}
