/**
 * Ids do domínio x ids do Postgres (uuid).
 * No navegador os ids normalmente já são UUID v4 (crypto.randomUUID), mas há ids legíveis
 * (ex.: "exemplo-nubank" dos dados de exemplo) e o fallback "id-…". Esses viram um UUID
 * determinístico derivado de (dono + id) — estilo UUID v5 com SHA-1 —, então o mesmo id local
 * sempre aponta para a mesma linha do mesmo usuário (sem colisão entre usuários).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (s: string | undefined | null): s is string => !!s && UUID_RE.test(s);

/** SHA-1 síncrono (suficiente para derivar ids; não é uso criptográfico). */
export function sha1Bytes(input: string): Uint8Array {
  const msg = new TextEncoder().encode(input);
  const len = msg.length;
  const words = ((len + 8) >> 6) + 1;
  const w = new Uint32Array(words * 16);
  for (let i = 0; i < len; i++) w[i >> 2] |= msg[i] << (24 - (i % 4) * 8);
  w[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
  w[words * 16 - 1] = len * 8;
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const x = new Uint32Array(80);
  for (let b = 0; b < w.length; b += 16) {
    for (let t = 0; t < 16; t++) x[t] = w[b + t];
    for (let t = 16; t < 80; t++) {
      const v = x[t - 3] ^ x[t - 8] ^ x[t - 14] ^ x[t - 16];
      x[t] = (v << 1) | (v >>> 31);
    }
    let a = h0, bb = h1, c = h2, d = h3, e = h4;
    for (let t = 0; t < 80; t++) {
      const f = t < 20 ? (bb & c) | (~bb & d) : t < 40 ? bb ^ c ^ d : t < 60 ? (bb & c) | (bb & d) | (c & d) : bb ^ c ^ d;
      const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const tmp = (((a << 5) | (a >>> 27)) + f + e + k + x[t]) >>> 0;
      e = d; d = c; c = (bb << 30) | (bb >>> 2); bb = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  const out = new Uint8Array(20);
  [h0, h1, h2, h3, h4].forEach((h, i) => {
    out[i * 4] = h >>> 24; out[i * 4 + 1] = (h >>> 16) & 255; out[i * 4 + 2] = (h >>> 8) & 255; out[i * 4 + 3] = h & 255;
  });
  return out;
}

export function sha1Hex(input: string): string {
  return [...sha1Bytes(input)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** UUID determinístico (versão 5, variante RFC 4122) a partir de um texto. */
export function deterministicUuid(input: string): string {
  const b = sha1Bytes(input).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Id do domínio → uuid da linha no Postgres (UUIDs passam direto). */
export function toDbId(id: string, ownerId: string): string {
  return isUuid(id) ? id.toLowerCase() : deterministicUuid(`${ownerId}:${id}`);
}
