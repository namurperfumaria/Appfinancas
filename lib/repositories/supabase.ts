import type { Account, Goal, OrigemCategoria, Settings, TipoConta, TipoMeta, Transaction, UserRule } from "@/lib/domain/types";
import { DEFAULT_TARGETS } from "@/lib/metrics";
import { DEFAULT_RESERVE_TARGET_MONTHS } from "@/lib/goals";
import { stripAccents } from "@/lib/categorization/normalize";
import { toDbId } from "./ids";
import type {
  AccountRepository,
  GoalRepository,
  Repositories,
  SettingsRepository,
  TransactionFilter,
  TransactionRepository,
  UserRuleRepository,
} from "./types";

/**
 * Repositórios sobre o Supabase (PostgREST), com as mesmas interfaces de lib/repositories/types.ts.
 * Tabelas de supabase/schema.sql: conta, transacao, regra_usuario, meta e usuario (configurações).
 * A segurança é do RLS: cada consulta filtra pelo dono (`usuario_id`) também para ficar explícito
 * e para o modo consultor (dono = cliente, leitura liberada por consultor_acesso ativo).
 */

/** Subconjunto do SupabaseClient usado aqui (facilita simular nos testes). */
export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(fn: string, args?: Record<string, unknown>): any;
}

export interface SupabaseRepositoriesOptions {
  /** Id do titular dos dados (auth.uid() do usuário, ou o cliente no modo consultor). */
  ownerId: string | (() => Promise<string>);
  /** Tamanho da página de leitura (o PostgREST limita a 1000 linhas por requisição). */
  pageSize?: number;
  /** Tamanho dos lotes de escrita. */
  batchSize?: number;
}

// ---------------------------------------------------------------------------
// Linhas das tabelas
// ---------------------------------------------------------------------------

export interface ContaRow {
  id: string;
  usuario_id: string;
  nome: string;
  banco: string | null;
  tipo: TipoConta;
  saldo: number | string | null;
  eh_reserva: boolean;
  dia_fechamento?: number | null;
  dia_vencimento?: number | null;
}

export interface TransacaoRow {
  id: string;
  usuario_id: string;
  conta_id: string;
  data: string;
  descricao: string;
  descricao_normalizada: string;
  valor: number | string;
  categoria_id: string;
  origem_categoria: OrigemCategoria | "consultor" | "mcc" | "ia";
  estabelecimento_chave: string;
  estabelecimento_nome: string;
  fit_id: string | null;
  chave_dedup: string;
  importacao_id: string | null;
  recorrente: boolean;
  extraordinaria: boolean;
  criado_em: string;
}

export interface RegraRow {
  id: string;
  usuario_id: string | null;
  consultor_id: string | null;
  estabelecimento_chave: string;
  sentido: "credito" | "debito" | null;
  categoria_id: string;
  nome_estabelecimento: string | null;
  criado_em: string;
}

export interface MetaRow {
  id: string;
  usuario_id: string;
  nome: string;
  tipo: TipoMeta;
  valor_alvo: number | string;
  valor_atual: number | string;
  prazo: string | null;
  criado_em: string;
}

export interface UsuarioConfigRow {
  nome_titular_pix: string | null;
  saldo_reserva: number | string | null;
  meta_reserva_meses: number | null;
  meta_necessidades: number | string | null;
  meta_desejos: number | string | null;
  meta_poupanca: number | string | null;
  tema: "light" | "dark" | "system" | null;
}

const num = (v: number | string | null | undefined): number | undefined =>
  v === null || v === undefined || v === "" ? undefined : Number(v);

// ---------------------------------------------------------------------------
// Mapeamento linha ↔ domínio (exportado para os testes)
// ---------------------------------------------------------------------------

export function accountToRow(a: Account, ownerId: string): ContaRow {
  return {
    id: toDbId(a.id, ownerId),
    usuario_id: ownerId,
    nome: a.nome,
    banco: a.banco ?? null,
    tipo: a.tipo,
    saldo: a.saldo ?? null,
    eh_reserva: Boolean(a.ehReserva),
    dia_fechamento: a.diaFechamento ?? null,
    dia_vencimento: a.diaVencimento ?? null,
  };
}

export function rowToAccount(r: ContaRow): Account {
  const a: Account = { id: r.id, nome: r.nome, tipo: r.tipo };
  if (r.banco) a.banco = r.banco;
  const saldo = num(r.saldo);
  if (saldo !== undefined) a.saldo = saldo;
  if (r.eh_reserva) a.ehReserva = true;
  if (r.dia_fechamento) a.diaFechamento = r.dia_fechamento;
  if (r.dia_vencimento) a.diaVencimento = r.dia_vencimento;
  return a;
}

const ORIGENS: OrigemCategoria[] = ["usuario", "regra", "heuristica", "manual", "fallback"];

export function transactionToRow(t: Transaction, ownerId: string): TransacaoRow {
  return {
    id: toDbId(t.id, ownerId),
    usuario_id: ownerId,
    conta_id: toDbId(t.accountId, ownerId),
    data: t.date,
    descricao: t.description,
    descricao_normalizada: t.normalizedDescription,
    valor: Math.round(t.amount * 100) / 100,
    categoria_id: t.categoryId,
    origem_categoria: t.categorySource,
    estabelecimento_chave: t.merchantKey,
    estabelecimento_nome: t.merchant,
    fit_id: t.fitId ?? null,
    chave_dedup: t.dedupKey,
    importacao_id: t.importId ? toDbId(t.importId, ownerId) : null,
    recorrente: Boolean(t.recurring),
    extraordinaria: Boolean(t.extraordinary),
    criado_em: t.createdAt,
  };
}

export function rowToTransaction(r: TransacaoRow): Transaction {
  const source = (ORIGENS as string[]).includes(r.origem_categoria)
    ? (r.origem_categoria as OrigemCategoria)
    : r.origem_categoria === "consultor"
      ? "usuario"
      : "regra";
  const t: Transaction = {
    id: r.id,
    date: r.data,
    description: r.descricao,
    amount: Number(r.valor),
    accountId: r.conta_id,
    normalizedDescription: r.descricao_normalizada,
    merchantKey: r.estabelecimento_chave,
    merchant: r.estabelecimento_nome,
    categoryId: r.categoria_id,
    categorySource: source,
    dedupKey: r.chave_dedup,
    createdAt: r.criado_em,
  };
  if (r.fit_id) t.fitId = r.fit_id;
  if (r.importacao_id) t.importId = r.importacao_id;
  if (r.recorrente) t.recurring = true;
  if (r.extraordinaria) t.extraordinary = true;
  return t;
}

/** Converte um patch parcial de Transaction em colunas (só as presentes). */
export function transactionPatchToRow(patch: Partial<Transaction>, ownerId: string): Partial<TransacaoRow> {
  const out: Partial<TransacaoRow> = {};
  if ("date" in patch && patch.date) out.data = patch.date;
  if ("description" in patch && patch.description !== undefined) out.descricao = patch.description;
  if ("amount" in patch && patch.amount !== undefined) out.valor = Math.round(patch.amount * 100) / 100;
  if ("accountId" in patch && patch.accountId) out.conta_id = toDbId(patch.accountId, ownerId);
  if ("normalizedDescription" in patch && patch.normalizedDescription !== undefined) out.descricao_normalizada = patch.normalizedDescription;
  if ("merchantKey" in patch && patch.merchantKey !== undefined) out.estabelecimento_chave = patch.merchantKey;
  if ("merchant" in patch && patch.merchant !== undefined) out.estabelecimento_nome = patch.merchant;
  if ("categoryId" in patch && patch.categoryId) out.categoria_id = patch.categoryId;
  if ("categorySource" in patch && patch.categorySource) out.origem_categoria = patch.categorySource;
  if ("dedupKey" in patch && patch.dedupKey) out.chave_dedup = patch.dedupKey;
  if ("fitId" in patch) out.fit_id = patch.fitId ?? null;
  if ("importId" in patch) out.importacao_id = patch.importId ? toDbId(patch.importId, ownerId) : null;
  if ("recurring" in patch) out.recorrente = Boolean(patch.recurring);
  if ("extraordinary" in patch) out.extraordinaria = Boolean(patch.extraordinary);
  return out;
}

export function ruleToRow(r: UserRule, ownerId: string): RegraRow {
  return {
    id: toDbId(r.id, ownerId),
    usuario_id: ownerId,
    consultor_id: null,
    estabelecimento_chave: r.merchantKey,
    sentido: r.direction ?? null,
    categoria_id: r.categoryId,
    nome_estabelecimento: r.merchant ?? null,
    criado_em: r.createdAt,
  };
}

export function rowToRule(r: RegraRow): UserRule {
  const rule: UserRule = {
    id: r.id,
    merchantKey: r.estabelecimento_chave,
    categoryId: r.categoria_id,
    createdAt: r.criado_em,
    author: r.consultor_id && !r.usuario_id ? "consultor" : "usuario",
  };
  if (r.sentido) rule.direction = r.sentido;
  if (r.nome_estabelecimento) rule.merchant = r.nome_estabelecimento;
  return rule;
}

export function goalToRow(g: Goal, ownerId: string): MetaRow {
  return {
    id: toDbId(g.id, ownerId),
    usuario_id: ownerId,
    nome: g.nome,
    tipo: g.tipo,
    valor_alvo: g.valorAlvo,
    valor_atual: g.valorAtual,
    prazo: g.prazo ?? null,
    criado_em: g.criadoEm,
  };
}

export function rowToGoal(r: MetaRow): Goal {
  const g: Goal = {
    id: r.id,
    nome: r.nome,
    tipo: r.tipo,
    valorAlvo: Number(r.valor_alvo),
    valorAtual: Number(r.valor_atual),
    criadoEm: r.criado_em,
  };
  if (r.prazo) g.prazo = r.prazo;
  return g;
}

export const DEFAULT_SETTINGS_ROW: UsuarioConfigRow = {
  nome_titular_pix: null,
  saldo_reserva: null,
  meta_reserva_meses: DEFAULT_RESERVE_TARGET_MONTHS,
  meta_necessidades: DEFAULT_TARGETS.necessidades,
  meta_desejos: DEFAULT_TARGETS.desejos,
  meta_poupanca: DEFAULT_TARGETS.poupanca,
  tema: null,
};

export function rowToSettings(r: Partial<UsuarioConfigRow> | null | undefined): Settings {
  const s: Settings = {};
  if (!r) return s;
  if (r.nome_titular_pix) s.holderName = r.nome_titular_pix;
  const reserva = num(r.saldo_reserva);
  if (reserva !== undefined) s.reserveBalance = reserva;
  if (r.meta_reserva_meses) s.reserveTargetMonths = Number(r.meta_reserva_meses);
  const n = num(r.meta_necessidades), d = num(r.meta_desejos), p = num(r.meta_poupanca);
  if (n !== undefined && d !== undefined && p !== undefined) s.targets = { necessidades: n, desejos: d, poupanca: p };
  if (r.tema) s.theme = r.tema;
  return s;
}

/** Patch de Settings → colunas de `usuario` (chave presente com undefined limpa o campo). */
export function settingsPatchToRow(patch: Partial<Settings>): Partial<UsuarioConfigRow> {
  const out: Partial<UsuarioConfigRow> = {};
  if ("holderName" in patch) out.nome_titular_pix = patch.holderName?.trim() || null;
  if ("reserveBalance" in patch) out.saldo_reserva = patch.reserveBalance ?? null;
  if ("reserveTargetMonths" in patch) out.meta_reserva_meses = patch.reserveTargetMonths ?? DEFAULT_RESERVE_TARGET_MONTHS;
  if ("targets" in patch) {
    const t = patch.targets ?? DEFAULT_TARGETS;
    out.meta_necessidades = t.necessidades;
    out.meta_desejos = t.desejos;
    out.meta_poupanca = t.poupanca;
  }
  if ("theme" in patch) out.tema = patch.theme ?? null;
  return out;
}

// ---------------------------------------------------------------------------
// Utilitários de consulta
// ---------------------------------------------------------------------------

export class SupabaseRepositoryError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "SupabaseRepositoryError";
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function run<T = any>(query: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await query;
  if (error) throw new SupabaseRepositoryError(`Não foi possível ${what}: ${error.message}`, error);
  return data;
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const lastDayOfMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

class Base {
  protected readonly pageSize: number;
  protected readonly batchSize: number;
  constructor(
    protected readonly db: SupabaseLike,
    private readonly owner: SupabaseRepositoriesOptions["ownerId"],
    opts: { pageSize?: number; batchSize?: number },
  ) {
    this.pageSize = opts.pageSize ?? 1000;
    this.batchSize = opts.batchSize ?? 500;
  }
  protected ownerId(): Promise<string> {
    if (typeof this.owner === "string") return Promise.resolve(this.owner);
    // resolvido a cada chamada (a sessão pode mudar entre login/logout)
    return this.owner();
  }
  /** Lê todas as páginas de uma consulta (build recebe from..select e devolve a consulta com filtros). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  protected async selectAll<T>(table: string, columns: string, build: (q: any) => any, what: string): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += this.pageSize) {
      const page = await run<T[]>(build(this.db.from(table).select(columns)).range(from, from + this.pageSize - 1), what);
      out.push(...(page ?? []));
      if (!page || page.length < this.pageSize) break;
    }
    return out;
  }
}

const TX_COLS =
  "id,usuario_id,conta_id,data,descricao,descricao_normalizada,valor,categoria_id,origem_categoria,estabelecimento_chave,estabelecimento_nome,fit_id,chave_dedup,importacao_id,recorrente,extraordinaria,criado_em";

function sortTx(list: Transaction[]) {
  return list.sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
}

export class SupabaseTransactionRepository extends Base implements TransactionRepository {
  async list(filter: TransactionFilter = {}) {
    const owner = await this.ownerId();
    const rows = await this.selectAll<TransacaoRow>(
      "transacao",
      TX_COLS,
      (q) => {
        let query = q.eq("usuario_id", owner);
        if (filter.month) query = query.gte("data", `${filter.month}-01`).lte("data", lastDayOfMonth(filter.month));
        if (filter.accountId) query = query.eq("conta_id", toDbId(filter.accountId, owner));
        if (filter.categoryId) query = query.or(`categoria_id.eq.${filter.categoryId},categoria_id.like.${filter.categoryId}.%`);
        return query.order("data", { ascending: false }).order("id", { ascending: true });
      },
      "carregar os lançamentos",
    );
    let list = rows.map(rowToTransaction);
    if (filter.search) {
      const q = stripAccents(filter.search).toUpperCase();
      list = list.filter((t) => `${t.normalizedDescription} ${t.merchant.toUpperCase()}`.includes(q));
    }
    return sortTx(list);
  }
  async get(id: string) {
    const owner = await this.ownerId();
    const row = await run<TransacaoRow | null>(
      this.db.from("transacao").select(TX_COLS).eq("usuario_id", owner).eq("id", toDbId(id, owner)).maybeSingle(),
      "carregar o lançamento",
    );
    return row ? rowToTransaction(row) : undefined;
  }
  async dedupKeys(accountId?: string) {
    const owner = await this.ownerId();
    const rows = await this.selectAll<{ chave_dedup: string }>(
      "transacao",
      "chave_dedup",
      (q) => {
        let query = q.eq("usuario_id", owner);
        if (accountId) query = query.eq("conta_id", toDbId(accountId, owner));
        return query.order("id", { ascending: true });
      },
      "carregar as chaves de deduplicação",
    );
    return new Set(rows.map((r) => r.chave_dedup));
  }
  async addMany(txs: Transaction[]) {
    if (!txs.length) return;
    const owner = await this.ownerId();
    for (const batch of chunks(txs.map((t) => transactionToRow(t, owner)), this.batchSize)) {
      // dedup garantida no banco: unique (conta_id, chave_dedup) → ignora repetidos
      await run(this.db.from("transacao").upsert(batch, { onConflict: "conta_id,chave_dedup", ignoreDuplicates: true }), "salvar os lançamentos");
    }
  }
  async update(id: string, patch: Partial<Transaction>) {
    const owner = await this.ownerId();
    const cols = transactionPatchToRow(patch, owner);
    if (Object.keys(cols).length) {
      await run(this.db.from("transacao").update(cols).eq("usuario_id", owner).eq("id", toDbId(id, owner)), "atualizar o lançamento");
    }
    return this.get(id);
  }
  async saveAll(txs: Transaction[]) {
    const owner = await this.ownerId();
    const rows = txs.map((t) => transactionToRow(t, owner));
    const keep = new Set(rows.map((r) => r.id));
    const existing = await this.selectAll<{ id: string }>("transacao", "id", (q) => q.eq("usuario_id", owner).order("id", { ascending: true }), "carregar os lançamentos");
    const toDelete = existing.map((r) => r.id).filter((id) => !keep.has(id));
    for (const batch of chunks(toDelete, this.batchSize)) {
      await run(this.db.from("transacao").delete().eq("usuario_id", owner).in("id", batch), "remover lançamentos");
    }
    for (const batch of chunks(rows, this.batchSize)) {
      await run(this.db.from("transacao").upsert(batch, { onConflict: "id" }), "salvar os lançamentos");
    }
  }
  async remove(id: string) {
    const owner = await this.ownerId();
    await run(this.db.from("transacao").delete().eq("usuario_id", owner).eq("id", toDbId(id, owner)), "remover o lançamento");
  }
  async clear() {
    const owner = await this.ownerId();
    await run(this.db.from("transacao").delete().eq("usuario_id", owner), "apagar os lançamentos");
  }
}

const CONTA_COLS = "id,usuario_id,nome,banco,tipo,saldo,eh_reserva,dia_fechamento,dia_vencimento";

export class SupabaseAccountRepository extends Base implements AccountRepository {
  async list() {
    const owner = await this.ownerId();
    const rows = await this.selectAll<ContaRow>("conta", CONTA_COLS, (q) => q.eq("usuario_id", owner).order("criado_em", { ascending: true }), "carregar as contas");
    return rows.map(rowToAccount);
  }
  async get(id: string) {
    const owner = await this.ownerId();
    const row = await run<ContaRow | null>(
      this.db.from("conta").select(CONTA_COLS).eq("usuario_id", owner).eq("id", toDbId(id, owner)).maybeSingle(),
      "carregar a conta",
    );
    return row ? rowToAccount(row) : undefined;
  }
  async upsert(account: Account) {
    const owner = await this.ownerId();
    const row = accountToRow(account, owner);
    await run(this.db.from("conta").upsert(row, { onConflict: "id" }), "salvar a conta");
    return rowToAccount(row);
  }
  async remove(id: string) {
    const owner = await this.ownerId();
    await run(this.db.from("conta").delete().eq("usuario_id", owner).eq("id", toDbId(id, owner)), "remover a conta");
  }
  async clear() {
    const owner = await this.ownerId();
    await run(this.db.from("conta").delete().eq("usuario_id", owner), "apagar as contas");
  }
}

const REGRA_COLS = "id,usuario_id,consultor_id,estabelecimento_chave,sentido,categoria_id,nome_estabelecimento,criado_em";

export class SupabaseUserRuleRepository extends Base implements UserRuleRepository {
  async list() {
    const owner = await this.ownerId();
    const rows = await this.selectAll<RegraRow>("regra_usuario", REGRA_COLS, (q) => q.eq("usuario_id", owner).order("criado_em", { ascending: true }), "carregar as regras");
    return rows.map(rowToRule);
  }
  async upsert(rule: UserRule) {
    const owner = await this.ownerId();
    const row = ruleToRow(rule, owner);
    // mesma semântica do Kv: substitui a regra do mesmo estabelecimento + sentido
    let del = this.db.from("regra_usuario").delete().eq("usuario_id", owner).eq("estabelecimento_chave", row.estabelecimento_chave).neq("id", row.id);
    del = row.sentido ? del.eq("sentido", row.sentido) : del.is("sentido", null);
    await run(del, "substituir a regra");
    await run(this.db.from("regra_usuario").upsert(row, { onConflict: "id" }), "salvar a regra");
    return rowToRule(row);
  }
  async remove(id: string) {
    const owner = await this.ownerId();
    await run(this.db.from("regra_usuario").delete().eq("usuario_id", owner).eq("id", toDbId(id, owner)), "remover a regra");
  }
  async clear() {
    const owner = await this.ownerId();
    await run(this.db.from("regra_usuario").delete().eq("usuario_id", owner), "apagar as regras");
  }
}

const CONFIG_COLS = "nome_titular_pix,saldo_reserva,meta_reserva_meses,meta_necessidades,meta_desejos,meta_poupanca,tema";

export class SupabaseSettingsRepository extends Base implements SettingsRepository {
  async get() {
    const owner = await this.ownerId();
    const row = await run<UsuarioConfigRow | null>(this.db.from("usuario").select(CONFIG_COLS).eq("id", owner).maybeSingle(), "carregar as configurações");
    return rowToSettings(row);
  }
  async update(patch: Partial<Settings>) {
    const owner = await this.ownerId();
    const cols = settingsPatchToRow(patch);
    if (Object.keys(cols).length) await run(this.db.from("usuario").update(cols).eq("id", owner), "salvar as configurações");
    return this.get();
  }
  async clear() {
    const owner = await this.ownerId();
    await run(this.db.from("usuario").update(DEFAULT_SETTINGS_ROW).eq("id", owner), "limpar as configurações");
  }
}

const META_COLS = "id,usuario_id,nome,tipo,valor_alvo,valor_atual,prazo,criado_em";

export class SupabaseGoalRepository extends Base implements GoalRepository {
  async list() {
    const owner = await this.ownerId();
    const rows = await this.selectAll<MetaRow>("meta", META_COLS, (q) => q.eq("usuario_id", owner).order("criado_em", { ascending: true }), "carregar as metas");
    return rows
      .map(rowToGoal)
      .sort((a, b) => (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999") || a.criadoEm.localeCompare(b.criadoEm));
  }
  async get(id: string) {
    const owner = await this.ownerId();
    const row = await run<MetaRow | null>(this.db.from("meta").select(META_COLS).eq("usuario_id", owner).eq("id", toDbId(id, owner)).maybeSingle(), "carregar a meta");
    return row ? rowToGoal(row) : undefined;
  }
  async upsert(goal: Goal) {
    if (!(goal.valorAlvo > 0)) throw new Error("O valor alvo da meta deve ser maior que zero.");
    const owner = await this.ownerId();
    const row = goalToRow(goal, owner);
    await run(this.db.from("meta").upsert(row, { onConflict: "id" }), "salvar a meta");
    return rowToGoal(row);
  }
  async remove(id: string) {
    const owner = await this.ownerId();
    await run(this.db.from("meta").delete().eq("usuario_id", owner).eq("id", toDbId(id, owner)), "remover a meta");
  }
  async clear() {
    const owner = await this.ownerId();
    await run(this.db.from("meta").delete().eq("usuario_id", owner), "apagar as metas");
  }
}

export function createSupabaseRepositories(db: SupabaseLike, opts: SupabaseRepositoriesOptions): Repositories {
  const o = { pageSize: opts.pageSize, batchSize: opts.batchSize };
  return {
    transactions: new SupabaseTransactionRepository(db, opts.ownerId, o),
    accounts: new SupabaseAccountRepository(db, opts.ownerId, o),
    rules: new SupabaseUserRuleRepository(db, opts.ownerId, o),
    settings: new SupabaseSettingsRepository(db, opts.ownerId, o),
    goals: new SupabaseGoalRepository(db, opts.ownerId, o),
  };
}
