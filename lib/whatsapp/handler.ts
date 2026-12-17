import type { UserRule } from "@/lib/domain/types";
import { getSubcategoria } from "@/lib/categorization";
import { buildManualEntries, todayISO, addMonths } from "@/lib/services/manual";
import { formatBRL } from "@/lib/format/brl";
import { newId } from "@/lib/id";
import { parseMessage, pickAccount, type AccountRef, type ParsedEntry, type ParseError } from "./parse";
import type { IncomingMessage } from "./meta";

/**
 * Regras da conversa no WhatsApp. Não fala com rede diretamente: recebe `rpc` (funções do
 * Supabase, já com o segredo) e `send` (resposta pela Meta), o que permite testar com
 * mensagens simuladas.
 */

export interface WaContexto {
  usuario_id: string;
  nome: string | null;
  titular: string | null;
  contas: AccountRef[];
  regras: Array<{ chave: string; sentido: "credito" | "debito" | null; categoria: string }>;
}

export interface WaResumo {
  entradas: number;
  saidas: number;
  investido: number;
  top: Array<{ nome: string; total: number }>;
}

export interface WaItem {
  data: string;
  descricao: string;
  descricao_normalizada: string;
  valor: number;
  categoria_id: string;
  origem_categoria: string;
  estabelecimento_chave: string;
  estabelecimento_nome: string;
  chave_dedup: string;
  recorrente: boolean;
}

export interface WaDeps {
  vincular(telefone: string, codigo: string): Promise<string | null>;
  contexto(telefone: string): Promise<WaContexto | null>;
  lancar(telefone: string, contaId: string | null, lote: string, itens: WaItem[]): Promise<number>;
  desfazer(telefone: string): Promise<{ removidos: number; descricao?: string | null; valor?: number | null }>;
  resumo(telefone: string, mes: string): Promise<WaResumo>;
  send(to: string, text: string): Promise<void>;
  now?: () => Date;
  appUrl?: string;
  /** "atalho": atalho do iPhone/Siri (respostas curtas, sem link). Padrão: WhatsApp. */
  canal?: "whatsapp" | "atalho";
}

const APP_URL_PADRAO = "https://nocentavo.vercel.app";

export const AJUDA = [
  "*No Centavo pelo WhatsApp* 💰",
  "",
  "Mande o gasto do jeito que falaria:",
  "• mercado 45,90",
  "• uber 23 ontem",
  "• almoço 32 dia 15",
  "• geladeira 1200 em 10x",
  "• academia 99 fixo",
  "• farmácia 37 no cartão",
  "",
  "Entradas: *recebi 3500 salário* ou *+200 freela*",
  "Vários de uma vez: um por linha.",
  "",
  "*RESUMO* mostra o mês.",
  "*DESFAZER* apaga o último lançamento.",
].join("\n");

export const AJUDA_ATALHO = [
  "Diga ou digite o gasto do jeito que falaria:",
  "mercado 45,90 · uber 23 ontem · geladeira 1200 em 10x · academia 99 fixo",
  "Entradas: recebi 3500 salário.",
  "Diga resumo para ver o mês, ou desfazer para apagar o último.",
].join("\n");

/** Texto sem marcação do WhatsApp (*negrito*) nem emojis, para o atalho mostrar ou a Siri falar. */
export function plainText(s: string): string {
  return s
    .replace(/\*/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/^ +/gm, "")
    .trim();
}

function primeiroNome(nome: string | null | undefined): string {
  const n = (nome ?? "").trim().split(/\s+/)[0];
  return n && n !== "você" ? n : "";
}

function quando(date: string, today: string): string {
  if (date === today) return "hoje";
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  if (date === d.toISOString().slice(0, 10)) return "ontem";
  const [y, m, dd] = date.split("-");
  return y === today.slice(0, 4) ? `${dd}/${m}` : `${dd}/${m}/${y}`;
}

function nomeCategoria(id: string): string {
  const s = getSubcategoria(id);
  return s.categoriaNome === s.nome ? s.nome : `${s.categoriaNome} › ${s.nome}`;
}

function motivoErro(e: ParseError): string {
  if (e.motivo === "sem_valor") return `Não achei o valor em "${e.linha}". Ex.: *mercado 45,90*`;
  if (e.motivo === "sem_descricao") return `Faltou dizer o que foi em "${e.linha}". Ex.: *mercado 45,90*`;
  return `O valor de "${e.linha}" não parece certo. Confira e mande de novo.`;
}

export function mesAtual(now: Date): string {
  return todayISO(now).slice(0, 7);
}

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function formatResumo(r: WaResumo, mes: string): string {
  const nomeMes = NOMES_MES[Number(mes.slice(5, 7)) - 1];
  const sobra = r.entradas - r.saidas - r.investido;
  const linhas = [
    `*Resumo de ${nomeMes}*`,
    `Entradas: ${formatBRL(r.entradas)}`,
    `Gastos: ${formatBRL(r.saidas)}`,
  ];
  if (r.investido > 0) linhas.push(`Investido: ${formatBRL(r.investido)}`);
  linhas.push(`Sobra: ${formatBRL(sobra)}`);
  if (r.top.length) {
    linhas.push("", "Onde mais gastou:");
    r.top.forEach((t, i) => linhas.push(`${i + 1}. ${t.nome}: ${formatBRL(t.total)}`));
  }
  return linhas.join("\n");
}

/** Converte um lançamento entendido em linhas para o banco (mesma lógica da tela Lançar). */
export function buildItems(entry: ParsedEntry, ctx: WaContexto, contaId: string | null, messageId: string, line: number, nowIso: string): { itens: WaItem[]; categoria: string } {
  const userRules: UserRule[] = ctx.regras.map((r, i) => ({
    id: `r${i}`,
    merchantKey: r.chave,
    direction: r.sentido ?? undefined,
    categoryId: r.categoria,
    createdAt: nowIso,
  }));
  const txs = buildManualEntries(
    {
      kind: entry.kind,
      amount: entry.amount,
      description: entry.description,
      date: entry.date,
      accountId: contaId ?? "auto",
      installments: entry.installments,
      repeatMonths: entry.repeatMonths,
    },
    { userRules, holderName: ctx.titular ?? undefined },
    nowIso,
  );
  const itens = txs.map((t, i) => ({
    data: t.date,
    descricao: t.description,
    descricao_normalizada: t.normalizedDescription,
    valor: t.amount,
    categoria_id: t.categoryId,
    origem_categoria: t.categorySource,
    estabelecimento_chave: t.merchantKey,
    estabelecimento_nome: t.merchant,
    // id da mensagem da Meta: se ela reenviar o mesmo webhook, nada é lançado duas vezes
    chave_dedup: `wa|${messageId}|${line}|${i}`,
    recorrente: Boolean(t.recurring),
  }));
  return { itens, categoria: txs[0].categoryId };
}

function confirmacao(entry: ParsedEntry, categoria: string, conta: AccountRef | undefined, today: string): string {
  const sinal = entry.kind === "entrada" ? "Entrada" : "Gasto";
  let valor = formatBRL(entry.amount);
  if (entry.installments > 1) {
    const parcela = Math.floor((entry.amount * 100) / entry.installments) / 100;
    valor = `${formatBRL(entry.amount)} em ${entry.installments}x de ${formatBRL(parcela)}`;
  }
  const partes = [`✅ ${sinal}: *${entry.description}* · ${valor}`, `${nomeCategoria(categoria)} · ${quando(entry.date, today)}`];
  if (entry.repeatMonths > 1) partes.push(`Fixo: repete todo mês até ${quando(addMonths(entry.date, entry.repeatMonths - 1), today)}`);
  if (conta) partes.push(`Conta: ${conta.nome}`);
  return partes.join("\n");
}

/** Trata uma mensagem recebida. Devolve o texto respondido (ou null quando não responde). */
export async function handleMessage(msg: IncomingMessage, deps: WaDeps): Promise<string | null> {
  const now = deps.now?.() ?? new Date();
  const today = todayISO(now);
  const appUrl = deps.appUrl || APP_URL_PADRAO;
  const reply = async (text: string) => {
    await deps.send(msg.from, text);
    return text;
  };

  if (msg.type !== "text" && msg.type !== "button" && msg.type !== "interactive") {
    return reply("Por enquanto eu entendo só mensagens de texto. Escreva assim: *mercado 45,90*");
  }

  const ctx0 = await deps.contexto(msg.from);
  const parsed = parseMessage(msg.text ?? "", ctx0?.contas ?? [], now);

  if (parsed.type === "vincular") {
    const nome = await deps.vincular(msg.from, parsed.codigo);
    if (!nome) {
      return reply(`Código inválido ou vencido (vale 15 minutos). Gere outro no app: ${appUrl}/configuracoes#whatsapp`);
    }
    const pn = primeiroNome(nome);
    return reply(`Pronto${pn ? `, ${pn}` : ""}! Seu WhatsApp está ligado ao No Centavo. 🎉\n\n${AJUDA}`);
  }

  if (!ctx0) {
    return reply(
      [
        "Olá! Sou o No Centavo, do Thierry Finanças.",
        "Para lançar seus gastos por aqui, ligue seu número à sua conta:",
        `1. Abra ${appUrl}/configuracoes#whatsapp`,
        "2. Toque em *Gerar código*",
        "3. Mande aqui: *VINCULAR* e o código",
      ].join("\n"),
    );
  }

  if (parsed.type === "vazio" || parsed.type === "ajuda") {
    const pn = primeiroNome(ctx0.nome);
    const ajuda = deps.canal === "atalho" ? AJUDA_ATALHO : AJUDA;
    return reply(parsed.type === "ajuda" && pn ? `Oi, ${pn}!\n\n${ajuda}` : ajuda);
  }

  if (parsed.type === "resumo") {
    const mes = mesAtual(now);
    return reply(formatResumo(await deps.resumo(msg.from, mes), mes));
  }

  if (parsed.type === "desfazer") {
    const r = await deps.desfazer(msg.from);
    if (!r.removidos) return reply("Não há lançamento recente para desfazer.");
    const desc = r.descricao ? ` *${r.descricao.replace(/\s\(\d+\/\d+\)$/, "")}*` : "";
    const qtd = r.removidos > 1 ? ` (${r.removidos} lançamentos da série)` : "";
    return reply(`🗑️ Apaguei o último lançamento${desc}${qtd}.`);
  }

  // lançamentos
  const respostas: string[] = [];
  let inseridosTotal = 0;
  let algumOk = false;
  const nowIso = now.toISOString();
  for (let i = 0; i < parsed.itens.length; i++) {
    const item = parsed.itens[i];
    if (item.type === "erro") {
      respostas.push(`⚠️ ${motivoErro(item)}`);
      continue;
    }
    const conta = pickAccount(item.accountHint, ctx0.contas);
    try {
      const { itens, categoria } = buildItems(item, ctx0, conta?.id ?? null, msg.id, i, nowIso);
      const n = await deps.lancar(msg.from, conta?.id ?? null, newId(), itens);
      inseridosTotal += n;
      algumOk = true;
      respostas.push(confirmacao(item, categoria, conta, today));
    } catch (e) {
      respostas.push(`⚠️ Não consegui lançar "${item.description}": ${e instanceof Error ? e.message : "erro"}`);
    }
  }
  // reenvio do mesmo webhook pela Meta: já lançado antes, não responde de novo
  if (algumOk && inseridosTotal === 0) return null;
  if (algumOk) respostas.push("", deps.canal === "atalho" ? "Errou? Use o atalho e diga desfazer." : "Errou? Mande *DESFAZER*. Ver tudo: " + `${appUrl}/transacoes`);
  if (!algumOk && parsed.itens.length === 1) respostas.push("", "Mande *AJUDA* para ver exemplos.");
  return reply(respostas.join("\n"));
}
