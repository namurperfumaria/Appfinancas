import type { SupabaseLike } from "@/lib/repositories/supabase";

/**
 * Convites e acessos do modo consultor (tabelas consultor_acesso e log_acesso).
 * Toda escrita passa por funções security definer do schema (convidar_consultor, aceitar_convite,
 * recusar_convite, revogar_consultor, registrar_acesso), que validam auth.uid() no banco.
 */

export type StatusAcesso = "pendente" | "ativo" | "revogado";

export interface AcessoConsultor {
  id: string;
  consultorId: string;
  nome: string;
  email: string;
  status: StatusAcesso;
  convidadoEm: string;
  aceitoEm: string | null;
  revogadoEm: string | null;
}

export interface AcessoCliente {
  id: string;
  clienteId: string;
  nome: string;
  email: string;
  status: StatusAcesso;
  convidadoEm: string;
  aceitoEm: string | null;
}

export interface RegistroAcesso {
  id: number;
  criadoEm: string;
  acao: string;
  atorNome: string;
  atorEmail: string;
}

export const ROTULO_STATUS: Record<StatusAcesso, string> = { pendente: "Aguardando aceite", ativo: "Ativo", revogado: "Revogado" };

export const ROTULO_ACAO: Record<string, string> = {
  abertura_painel: "Abriu o painel",
  leitura_resumo: "Viu o resumo na carteira",
};

async function call<T>(db: SupabaseLike, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(traduzirErro(error.message));
  return data as T;
}

/** Mensagens das funções SQL → texto para a interface. */
export function traduzirErro(msg: string): string {
  if (/consultor_nao_encontrado/.test(msg)) return "Não encontramos um consultor cadastrado com esse e-mail. Confira o endereço ou peça para ele criar a conta.";
  if (/convite_proprio/.test(msg)) return "Você não pode convidar a si mesmo.";
  if (/acesso negado|nao_autorizado/.test(msg)) return "Acesso não autorizado (o cliente pode ter revogado).";
  if (/nao_encontrado/.test(msg)) return "Convite não encontrado ou já respondido.";
  return msg;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export async function convidarConsultor(db: SupabaseLike, email: string): Promise<string> {
  return call<string>(db, "convidar_consultor", { email_consultor: email.trim().toLowerCase() });
}

export async function revogarConsultor(db: SupabaseLike, acessoId: string): Promise<void> {
  await call(db, "revogar_consultor", { acesso: acessoId });
}

export async function aceitarConvite(db: SupabaseLike, acessoId: string): Promise<void> {
  await call(db, "aceitar_convite", { acesso: acessoId });
}

export async function recusarConvite(db: SupabaseLike, acessoId: string): Promise<void> {
  await call(db, "recusar_convite", { acesso: acessoId });
}

export async function registrarAcesso(db: SupabaseLike, clienteId: string, acao: string, detalhe?: Record<string, unknown>): Promise<void> {
  await call(db, "registrar_acesso", { titular: clienteId, acao, detalhe: detalhe ?? null });
}

export async function meusConsultores(db: SupabaseLike): Promise<AcessoConsultor[]> {
  const rows = await call<Row[]>(db, "meus_consultores");
  return (rows ?? []).map((r) => ({
    id: r.id,
    consultorId: r.consultor_id,
    nome: r.nome,
    email: r.email,
    status: r.status,
    convidadoEm: r.convidado_em,
    aceitoEm: r.aceito_em,
    revogadoEm: r.revogado_em,
  }));
}

export async function meusClientes(db: SupabaseLike): Promise<AcessoCliente[]> {
  const rows = await call<Row[]>(db, "meus_clientes");
  return (rows ?? []).map((r) => ({
    id: r.id,
    clienteId: r.cliente_id,
    nome: r.nome,
    email: r.email,
    status: r.status,
    convidadoEm: r.convidado_em,
    aceitoEm: r.aceito_em,
  }));
}

export async function meuLogAcesso(db: SupabaseLike, limite = 100): Promise<RegistroAcesso[]> {
  const rows = await call<Row[]>(db, "meu_log_acesso", { limite });
  return (rows ?? []).map((r) => ({ id: Number(r.id), criadoEm: r.criado_em, acao: r.acao, atorNome: r.ator_nome, atorEmail: r.ator_email }));
}
