import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { extractMessages, sendText, verifySignature } from "@/lib/whatsapp/meta";
import { handleMessage, type WaContexto, type WaDeps, type WaResumo } from "@/lib/whatsapp/handler";

/**
 * Webhook do WhatsApp (Meta Cloud API).
 * GET: verificação da URL no painel da Meta (hub.challenge).
 * POST: mensagens recebidas. Confere a assinatura com o App Secret e lança via funções do
 * Supabase (chave pública + segredo WA_WEBHOOK_SEGREDO; nunca a service_role).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge") ?? "";
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (mode === "subscribe" && expected && token === expected) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

function makeDeps(): WaDeps | null {
  const cfg = getSupabaseConfig();
  const segredo = process.env.WA_WEBHOOK_SEGREDO;
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!cfg || !segredo || !token || !phoneNumberId) return null;
  const db = createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const call = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(fn, { p_segredo: segredo, ...args });
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data as T;
  };
  return {
    vincular: (tel, codigo) => call<string | null>("whatsapp_vincular", { p_telefone: tel, p_codigo: codigo }),
    contexto: (tel) => call<WaContexto | null>("whatsapp_contexto", { p_telefone: tel }),
    lancar: (tel, contaId, lote, itens) => call<number>("whatsapp_lancar", { p_telefone: tel, p_conta_id: contaId, p_lote: lote, p_itens: itens }),
    desfazer: (tel) => call("whatsapp_desfazer", { p_telefone: tel }),
    resumo: async (tel, mes) => {
      const r = await call<WaResumo>("whatsapp_resumo", { p_telefone: tel, p_mes: mes });
      return { entradas: Number(r.entradas), saidas: Number(r.saidas), investido: Number(r.investido), top: (r.top ?? []).map((t) => ({ nome: t.nome, total: Number(t.total) })) };
    },
    send: (to, text) => sendText({ token, phoneNumberId }, to, text),
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "https://nocentavo.vercel.app",
  };
}

export async function POST(request: Request) {
  const raw = await request.text();
  const secret = process.env.WHATSAPP_APP_SECRET ?? "";
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return new Response("Invalid signature", { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const messages = extractMessages(payload);
  if (!messages.length) return new Response("ok");

  const deps = makeDeps();
  if (!deps) {
    console.error("[whatsapp] faltam variáveis: WA_WEBHOOK_SEGREDO, WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID");
    return new Response("ok");
  }
  for (const m of messages) {
    try {
      await handleMessage(m, deps);
    } catch (e) {
      // não devolve erro para a Meta (ela reenviaria em loop); tenta avisar o cliente
      console.error("[whatsapp] falha ao tratar mensagem", m.id, e instanceof Error ? e.message : e);
      await deps.send(m.from, "Tive um problema para lançar agora. Tente de novo em instantes.").catch(() => {});
    }
  }
  return new Response("ok");
}
