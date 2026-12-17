import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * WhatsApp Cloud API (Meta): assinatura do webhook, leitura do payload e envio de texto.
 * Documentação: developers.facebook.com/docs/whatsapp/cloud-api
 */

export const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || "v23.0";

/** Confere o cabeçalho X-Hub-Signature-256 ("sha256=<hex>") com o App Secret. */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !appSecret) return false;
  const [algo, sig] = header.split("=");
  if (algo !== "sha256" || !sig || !/^[0-9a-f]{64}$/i.test(sig)) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const got = Buffer.from(sig, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export interface IncomingMessage {
  id: string;
  /** Número de quem mandou, só dígitos com DDI. */
  from: string;
  /** "text", "image", "audio"... */
  type: string;
  text?: string;
  /** Nome do perfil no WhatsApp (só para cumprimentar). */
  profileName?: string;
}

interface WebhookPayload {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<{ id?: string; from?: string; type?: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } } }>;
      };
    }>;
  }>;
}

/** Extrai as mensagens recebidas (ignora status de entrega/leitura). */
export function extractMessages(payload: unknown): IncomingMessage[] {
  const p = payload as WebhookPayload;
  if (!p || p.object !== "whatsapp_business_account" || !Array.isArray(p.entry)) return [];
  const out: IncomingMessage[] = [];
  for (const e of p.entry) {
    for (const c of e.changes ?? []) {
      const v = c.value;
      if (!v?.messages) continue;
      const names = new Map((v.contacts ?? []).map((k) => [k.wa_id ?? "", k.profile?.name ?? ""]));
      for (const m of v.messages) {
        if (!m.id || !m.from) continue;
        const from = m.from.replace(/\D/g, "");
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
        out.push({ id: m.id, from, type: m.type ?? "unknown", text, profileName: names.get(m.from) || undefined });
      }
    }
  }
  return out;
}

export interface MetaConfig {
  token: string;
  phoneNumberId: string;
}

/** Envia uma mensagem de texto. Lança erro se a Meta recusar. */
export async function sendText(cfg: MetaConfig, to: string, body: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const res = await fetchImpl(`https://graph.facebook.com/${GRAPH_VERSION}/${cfg.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { preview_url: false, body: body.slice(0, 4000) } }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Meta recusou o envio (${res.status}): ${detail.slice(0, 300)}`);
  }
}
