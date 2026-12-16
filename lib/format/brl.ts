/**
 * Formatação monetária padronizada (BRL, pt-BR). Espaços não separáveis do Intl são
 * trocados por espaço comum para saída estável entre navegadores/servidor.
 */
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const decimal1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 0 });
const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 0 });

const clean = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

/** "R$ 1.234,56" / "-R$ 1.234,56". */
export function formatBRL(value: number): string {
  return clean(currency.format(Object.is(value, -0) ? 0 : value));
}

/** Compacto: "R$ 950,00", "R$ 1,2 mil", "R$ 3,4 mi", "R$ 1,1 bi". */
export function formatBRLCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs < 1000) return formatBRL(value);
  const [div, suffix] = abs < 1e6 ? [1e3, "mil"] : abs < 1e9 ? [1e6, "mi"] : [1e9, "bi"];
  // trunca para não arredondar 999.950 para "1.000 mil"
  const scaled = Math.floor((abs / div) * 10) / 10;
  return clean(`${sign}R$ ${decimal1.format(scaled)} ${suffix}`);
}

/** Valor com sinal explícito para listas: "+R$ 10,00" / "-R$ 10,00". */
export function formatSignedBRL(value: number): string {
  return value > 0 ? `+${formatBRL(value)}` : formatBRL(value);
}

/** 0.153 → "15,3%". */
export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return clean(`${pct.format(ratio * 100)}%`);
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-11" → "novembro de 2026". */
export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MESES[m - 1]} de ${y}`;
}

/** "2026-11" → "nov/26". */
export function formatMonthShort(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MESES_CURTOS[m - 1]}/${String(y).slice(2)}`;
}

/** "2026-11-05" → "05/11/2026". */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
