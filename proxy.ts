import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/server";

/** Protege as rotas do app no modo nuvem e renova a sessão do Supabase. No modo local é transparente. */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Ignora estáticos, ícones, service worker, manifest e extratos de exemplo.
  matcher: ["/((?!api/whatsapp|api/atalho|_next/static|_next/image|favicon.ico|icons/|brand/|exemplos/|sw.js|manifest.webmanifest|.*\\.(?:png|svg|jpg|jpeg|webp|ico|txt|xml|csv|ofx)$).*)"],
};
