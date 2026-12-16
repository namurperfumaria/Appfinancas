import data from "@/docs/categorias.json";
import type { Grupo503020, TipoCategoria } from "@/lib/domain/types";

export interface RegraGlobal {
  padrao: string;
  tipo: "contem" | "comeca";
  categoria: string;
  estabelecimento: string;
}

export interface CategoriaRaiz {
  id: string;
  nome: string;
  tipo: TipoCategoria;
  grupo503020: Grupo503020;
  cor: string;
  icone: string;
  subcategorias: { id: string; nome: string }[];
}

export interface SubcategoriaInfo {
  id: string;
  nome: string;
  categoriaId: string;
  categoriaNome: string;
  tipo: TipoCategoria;
  grupo503020: Grupo503020;
  cor: string;
}

interface CategoriasJson {
  versao: string;
  observacoes: string;
  categorias: CategoriaRaiz[];
  regras: RegraGlobal[];
}

const json = data as unknown as CategoriasJson;

export const CATEGORIAS: CategoriaRaiz[] = json.categorias;
export const REGRAS_GLOBAIS: RegraGlobal[] = json.regras;
export const FALLBACK_CATEGORY = "a_classificar.geral";

const SUB_MAP = new Map<string, SubcategoriaInfo>();
for (const c of CATEGORIAS) {
  for (const s of c.subcategorias) {
    SUB_MAP.set(s.id, {
      id: s.id,
      nome: s.nome,
      categoriaId: c.id,
      categoriaNome: c.nome,
      tipo: c.tipo,
      grupo503020: c.grupo503020,
      cor: c.cor,
    });
  }
}

export function getSubcategoria(id: string): SubcategoriaInfo {
  return SUB_MAP.get(id) ?? SUB_MAP.get(FALLBACK_CATEGORY)!;
}

export function getCategoriaRaiz(id: string): CategoriaRaiz | undefined {
  return CATEGORIAS.find((c) => c.id === id);
}

export function allSubcategorias(): SubcategoriaInfo[] {
  return [...SUB_MAP.values()];
}

/** Transferências próprias, PIX não identificado, saque e pagamento de fatura: não contam como receita nem despesa. */
export function isNeutral(categoryId: string): boolean {
  return getSubcategoria(categoryId).tipo === "transferencia";
}

export function categoryLabel(id: string): string {
  const s = getSubcategoria(id);
  return s.categoriaId === "a_classificar" ? "A classificar" : `${s.categoriaNome} › ${s.nome}`;
}
