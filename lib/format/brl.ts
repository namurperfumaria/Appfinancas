/**
 * Formatação numérica padronizada (docs/02-design-system.md §6). BRL, pt-BR.
 * - Completo (listas, revisão, detalhes): "R$ 1.234,56".
 * - Compacto (KPIs, gráficos, calendário): "R$ 980", "R$ 1,2 mil", "R$ 12,0 mil", "R$ 3,4 mi", "R$ 1,2 bi".
 * - Negativo com sinal de menos tipográfico (U+2212) antes do símbolo: "−R$ 1,2 mil".
 * Espaços não separáveis do Intl são trocados por espaço comum para saída estável entre navegador e servidor.
 */
export const MINUS = "\u2212";

const number2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

const clean = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
/** Arredondamento half-up com 1 casa (evita 1,25 → 1,2 por erro de ponto flutuante). */
const round1 = (x: number) => Math.round(x * 10 + 1e-9) / 10;
const dec1 = (x: number) => round1(x).toFixed(1).replace(".", ",");

/** "R$ 1.234,56" / "−R$ 1.234,56". */
export function formatBRL(value: number): string {
  const v = Math.round(value * 100) / 100;
  const s = `R$ ${clean(number2.format(Math.abs(v)))}`;
  return v < 0 ? MINUS + s : s;
}

/** Valor com sinal explícito para listas: "+R$ 10,00" / "−R$ 10,00". */
export function formatSignedBRL(value: number): string {
  return Math.round(value * 100) > 0 ? `+${formatBRL(value)}` : formatBRL(value);
}

/** Compacto: "R$ 980", "R$ 1,2 mil", "R$ 12,0 mil", "R$ 3,4 mi", "R$ 1,2 bi" (half-up). */
export function formatBRLCompact(value: number): string {
  const abs = Math.abs(value);
  let s: string;
  if (Math.round(abs) < 1000) s = `R$ ${clean(integer.format(Math.round(abs)))}`;
  else if (round1(abs / 1e3) < 1000) s = `R$ ${dec1(abs / 1e3)} mil`;
  else if (round1(abs / 1e6) < 1000) s = `R$ ${dec1(abs / 1e6)} mi`;
  else s = `R$ ${clean(dec1(abs / 1e9))} bi`;
  return value < 0 && Math.round(abs) > 0 ? MINUS + s : s;
}

/** Compacto sem o símbolo (para rótulos de gráfico/calendário): "1,2 mil", "980". */
export function formatCompactNumber(value: number): string {
  return formatBRLCompact(value).replace("R$ ", "");
}

/** 0.153 → "15,3%" (sempre 1 casa). */
export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  const v = round1(Math.abs(ratio) * 100);
  return `${ratio < 0 && v > 0 ? MINUS : ""}${v.toFixed(1).replace(".", ",")}%`;
}

/** Delta percentual com seta: "▲ 12,0%" / "▼ 3,4%". */
export function formatDelta(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return `${ratio >= 0 ? "▲" : "▼"} ${formatPercent(Math.abs(ratio))}`;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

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

/** "2026-11-05" → "05/11/2026" (tabelas). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** "2026-12-16" → "16 dez" (listas). */
export function formatDateShort(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MESES_CURTOS[m - 1]}`;
}

/** "2026-12-16" → "Quarta, 16 de dezembro" (cabeçalhos). */
export function formatDayHeader(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DIAS_SEMANA[wd]}, ${d} de ${MESES[m - 1]}`;
}
