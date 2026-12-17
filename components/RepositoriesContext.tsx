"use client";

import { createContext, useContext, useMemo } from "react";
import { getRepositories, type Repositories } from "@/lib/repositories";

/**
 * Qual conjunto de repositórios as telas usam. Padrão: os do usuário atual (Kv ou Supabase).
 * O modo consultor envolve as mesmas telas com repositórios somente leitura de um cliente.
 */
export interface RepositoriesContextValue {
  repos: Repositories;
  readOnly: boolean;
  /** Separa preferências por contexto (ex.: mês selecionado de cada cliente). */
  scope: string;
  /** Prefixo dos links internos ("" = app do usuário; "/consultor/<id>" = painel do cliente). */
  basePath: string;
}

const Ctx = createContext<RepositoriesContextValue | null>(null);

export function RepositoriesProvider({ value, children }: { value: RepositoriesContextValue; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRepositoriesContext(): RepositoriesContextValue {
  const ctx = useContext(Ctx);
  // fora de um provider: repositórios do usuário atual (getRepositories é um singleton)
  return ctx ?? { repos: getRepositories(), readOnly: false, scope: "", basePath: "" };
}

/** Monta links internos respeitando o contexto (no modo consultor ficam dentro do painel do cliente). */
export function useAppHref() {
  const { basePath } = useRepositoriesContext();
  return useMemo(() => (path: string) => (basePath ? (path === "/" ? basePath : basePath + path) : path), [basePath]);
}
