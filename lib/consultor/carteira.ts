import type { Repositories } from "@/lib/repositories/types";
import { createSupabaseRepositories, type SupabaseLike } from "@/lib/repositories/supabase";
import { readOnlyRepositories } from "@/lib/repositories/readonly";
import { resumoCliente, PRIORIDADE_SEMAFORO, type ResumoCliente } from "./semaforo";
import { DEMO_CLIENTS, demoData } from "./demo";
import { meusClientes, registrarAcesso, type AcessoCliente } from "./acesso";

export interface ClienteCarteira {
  id: string;
  nome: string;
  email: string;
  exemplo: boolean;
  resumo: ResumoCliente | null;
  erro?: string;
}

export function ordenarCarteira(list: ClienteCarteira[]): ClienteCarteira[] {
  const p = (c: ClienteCarteira) => PRIORIDADE_SEMAFORO[c.resumo?.semaforo.cor ?? "sem_dados"];
  return [...list].sort((a, b) => p(a) - p(b) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Carteira de demonstração (modo local): 3 clientes fictícios. */
export function carteiraDemo(today: string): ClienteCarteira[] {
  return ordenarCarteira(
    DEMO_CLIENTS.map((c) => ({ id: c.id, nome: c.nome, email: c.email, exemplo: true, resumo: resumoCliente(demoData(c.id, today)) })),
  );
}

/** Repositórios somente leitura de um cliente (o RLS só libera se o acesso estiver ativo). */
export function clienteRepositories(db: SupabaseLike, clienteId: string): Repositories {
  return readOnlyRepositories(createSupabaseRepositories(db, { ownerId: clienteId }));
}

/** Carteira real (modo nuvem): convites pendentes + clientes ativos com semáforo. */
export async function carregarCarteira(
  db: SupabaseLike,
  opts: { registrar?: (clienteId: string) => boolean } = {},
): Promise<{ pendentes: AcessoCliente[]; clientes: ClienteCarteira[] }> {
  const acessos = await meusClientes(db);
  const pendentes = acessos.filter((a) => a.status === "pendente");
  const ativos = acessos.filter((a) => a.status === "ativo");
  const clientes = await Promise.all(
    ativos.map(async (a): Promise<ClienteCarteira> => {
      try {
        // ler os dados para o semáforo também é acesso: registra (uma vez por sessão, ver opts.registrar)
        if (opts.registrar?.(a.clienteId) ?? true) await registrarAcesso(db, a.clienteId, "leitura_resumo");
        const r = clienteRepositories(db, a.clienteId);
        const [transactions, accounts, settings] = await Promise.all([r.transactions.list(), r.accounts.list(), r.settings.get()]);
        return { id: a.clienteId, nome: a.nome, email: a.email, exemplo: false, resumo: resumoCliente({ transactions, accounts, settings }) };
      } catch (e) {
        return { id: a.clienteId, nome: a.nome, email: a.email, exemplo: false, resumo: null, erro: e instanceof Error ? e.message : "Falha ao carregar" };
      }
    }),
  );
  return { pendentes, clientes: ordenarCarteira(clientes) };
}
