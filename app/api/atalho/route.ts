import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { handleMessage, plainText, type WaContexto, type WaDeps, type WaResumo } from "@/lib/whatsapp/handler";
import { newId } from "@/lib/id";

/**
 * Atalho do iPhone / Siri: POST { chave: "nc_…", texto: "mercado 45,90" } → resposta em texto puro.
 * A chave é pessoal (gerada em Configurações). Usa as mesmas funções do WhatsApp com
 * "tk:<sha256 da chave>" no lugar do telefone; nunca a service_role.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const CHAVE_RE = /^nc_[0-9a-f]{48}$/;

const texto = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

async function lerPedido(request: Request): Promise<{ chave: string; texto: string }> {
  const auth = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(\S+)$/i.exec(auth)?.[1] ?? "";
  const tipo = request.headers.get("content-type") ?? "";
  let chave = bearer;
  let msg = "";
  if (tipo.includes("application/json")) {
    const bruto = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    // aceita "Chave"/"Texto" com maiúscula ou espaço sobrando (o app Atalhos facilita esse erro)
    const j = Object.fromEntries(Object.entries(bruto ?? {}).map(([k, v]) => [k.trim().toLowerCase(), v]));
    chave = String(j.chave ?? chave ?? "");
    msg = String(j.texto ?? j.text ?? "");
  } else if (tipo.includes("form")) {
    const f = await request.formData().catch(() => null);
    chave = String(f?.get("chave") ?? chave ?? "");
    msg = String(f?.get("texto") ?? "");
  } else {
    msg = await request.text();
  }
  return { chave: chave.trim(), texto: msg.slice(0, 2000) };
}

export async function POST(request: Request) {
  const cfg = getSupabaseConfig();
  const segredo = process.env.WA_WEBHOOK_SEGREDO;
  if (!cfg || !segredo) return texto("O lançamento pelo atalho ainda não está ativo.", 503);

  const { chave, texto: msg } = await lerPedido(request);
  if (!CHAVE_RE.test(chave)) return texto("Atalho ainda sem chave. No app No Centavo, vá em Conta > Atalho do iPhone, toque em Gerar chave (ela já fica copiada) e rode o atalho de novo.", 401);
  const tk = "tk:" + createHash("sha256").update(chave).digest("hex");

  const db = createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const call = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(fn, { p_segredo: segredo, p_telefone: tk, ...args });
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data as T;
  };

  try {
    const ctx = await call<WaContexto | null>("whatsapp_contexto", {});
    if (!ctx) return texto("Chave do atalho trocada ou desligada. No app, vá em Conta > Atalho do iPhone, toque em Gerar chave nova (ela já fica copiada) e rode o atalho de novo.", 401);
    let resposta = "";
    const deps: WaDeps = {
      canal: "atalho",
      vincular: async () => null,
      contexto: async () => ctx,
      lancar: (_t, contaId, lote, itens) => call<number>("whatsapp_lancar", { p_conta_id: contaId, p_lote: lote, p_itens: itens }),
      desfazer: () => call("whatsapp_desfazer", {}),
      resumo: async (_t, mes) => {
        const r = await call<WaResumo>("whatsapp_resumo", { p_mes: mes });
        return { entradas: Number(r.entradas), saidas: Number(r.saidas), investido: Number(r.investido), top: (r.top ?? []).map((t) => ({ nome: t.nome, total: Number(t.total) })) };
      },
      send: async (_to, t) => {
        resposta = t;
      },
    };
    await handleMessage({ id: `at-${newId()}`, from: "atalho", type: "text", text: msg }, deps);
    return texto(plainText(resposta) || "Pronto.");
  } catch (e) {
    console.error("[atalho] falha", e instanceof Error ? e.message : e);
    return texto("Não consegui lançar agora. Tente de novo em instantes.", 500);
  }
}
