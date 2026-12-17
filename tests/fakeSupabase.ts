/**
 * Cliente Supabase simulado em memória: implementa o subconjunto do PostgREST usado por
 * lib/repositories/supabase.ts (select/eq/neq/gte/lte/in/is/or/like/order/range/maybeSingle,
 * insert/upsert com onConflict/ignoreDuplicates, update, delete) e rpc.
 * Também simula as restrições relevantes do schema: unique (conta_id, chave_dedup) e FK transacao → conta.
 */

type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;

export interface FakeCall {
  table: string;
  op: string;
  filters: string[];
  range?: [number, number];
}

function likeToRegex(pattern: string) {
  return new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$");
}

export class FakeSupabase {
  tables: Record<string, Row[]> = { conta: [], transacao: [], regra_usuario: [], meta: [], usuario: [] };
  calls: FakeCall[] = [];
  rpcHandlers: Record<string, (args?: Record<string, unknown>) => unknown> = {};

  from(table: string) {
    if (!this.tables[table]) this.tables[table] = [];
    return new Query(this, table);
  }

  rpc(fn: string, args?: Record<string, unknown>) {
    const h = this.rpcHandlers[fn];
    if (!h) return Promise.resolve({ data: null, error: { message: `função ${fn} não existe` } });
    try {
      return Promise.resolve({ data: h(args), error: null });
    } catch (e) {
      return Promise.resolve({ data: null, error: { message: (e as Error).message } });
    }
  }
}

class Query implements PromiseLike<{ data: unknown; error: { message: string } | null }> {
  private op: "select" | "upsert" | "insert" | "update" | "delete" = "select";
  private filters: Filter[] = [];
  private filterDesc: string[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private rangeV?: [number, number];
  private single = false;
  private payload: Row[] = [];
  private patch: Row = {};
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};

  constructor(
    private db: FakeSupabase,
    private table: string,
  ) {}

  select(_cols?: string) {
    return this;
  }
  upsert(rows: Row | Row[], opts: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.upsertOpts = opts;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  private add(desc: string, f: Filter) {
    this.filterDesc.push(desc);
    this.filters.push(f);
    return this;
  }
  eq(col: string, v: unknown) {
    return this.add(`${col}=eq.${v}`, (r) => r[col] === v);
  }
  neq(col: string, v: unknown) {
    return this.add(`${col}=neq.${v}`, (r) => r[col] !== v);
  }
  gte(col: string, v: string) {
    return this.add(`${col}=gte.${v}`, (r) => String(r[col]) >= v);
  }
  lte(col: string, v: string) {
    return this.add(`${col}=lte.${v}`, (r) => String(r[col]) <= v);
  }
  in(col: string, vs: unknown[]) {
    return this.add(`${col}=in.(${vs.length})`, (r) => vs.includes(r[col]));
  }
  is(col: string, v: null) {
    return this.add(`${col}=is.${v}`, (r) => (r[col] ?? null) === v);
  }
  like(col: string, p: string) {
    const re = likeToRegex(p);
    return this.add(`${col}=like.${p}`, (r) => re.test(String(r[col])));
  }
  /** Suporta "col.eq.X,col.like.Y" (o que o repositório usa). */
  or(expr: string) {
    const parts = expr.split(",").map((p) => {
      const [col, op, ...rest] = p.split(".");
      const val = rest.join(".");
      if (op === "eq") return (r: Row) => String(r[col]) === val;
      if (op === "like") return (r: Row) => likeToRegex(val).test(String(r[col]));
      throw new Error(`or: operador ${op} não simulado`);
    });
    return this.add(`or=(${expr})`, (r) => parts.some((f) => f(r)));
  }
  order(col: string, opts: { ascending?: boolean } = {}) {
    this.orders.push({ col, asc: opts.ascending !== false });
    return this;
  }
  range(from: number, to: number) {
    this.rangeV = [from, to];
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }

  then<A, B>(ok?: ((v: { data: unknown; error: { message: string } | null }) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve()
      .then(() => this.exec())
      .then(ok, fail);
  }

  private exec(): { data: unknown; error: { message: string } | null } {
    this.db.calls.push({ table: this.table, op: this.op, filters: this.filterDesc, range: this.rangeV });
    const rows = this.db.tables[this.table];
    const match = (r: Row) => this.filters.every((f) => f(r));
    try {
      if (this.op === "select") {
        let out = rows.filter(match);
        for (const o of [...this.orders].reverse()) {
          out = [...out].sort((a, b) => {
            const x = String(a[o.col] ?? ""), y = String(b[o.col] ?? "");
            return o.asc ? x.localeCompare(y) : y.localeCompare(x);
          });
        }
        if (this.rangeV) out = out.slice(this.rangeV[0], this.rangeV[1] + 1);
        out = out.map((r) => ({ ...r }));
        if (this.single) {
          if (out.length > 1) return { data: null, error: { message: "mais de uma linha" } };
          return { data: out[0] ?? null, error: null };
        }
        return { data: out, error: null };
      }
      if (this.op === "update") {
        rows.filter(match).forEach((r) => Object.assign(r, this.patch));
        return { data: null, error: null };
      }
      if (this.op === "delete") {
        this.db.tables[this.table] = rows.filter((r) => !match(r));
        return { data: null, error: null };
      }
      // insert / upsert
      const conflictCols = (this.upsertOpts.onConflict ?? "id").split(",");
      for (const row of this.payload) {
        this.checkConstraints(row);
        const existing = rows.find((r) => conflictCols.every((c) => r[c] === row[c]));
        if (existing) {
          if (this.op === "insert") throw new Error("duplicate key");
          if (!this.upsertOpts.ignoreDuplicates) Object.assign(existing, row);
          continue;
        }
        // unique (conta_id, chave_dedup) da transacao
        if (this.table === "transacao" && rows.some((r) => r.conta_id === row.conta_id && r.chave_dedup === row.chave_dedup && r.id !== row.id)) {
          if (this.upsertOpts.ignoreDuplicates) continue;
          throw new Error('duplicate key value violates unique constraint "transacao_conta_id_chave_dedup_key"');
        }
        rows.push({ ...row });
      }
      return { data: null, error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message } };
    }
  }

  private checkConstraints(row: Row) {
    if (this.table === "transacao" && !this.db.tables.conta.some((c) => c.id === row.conta_id)) {
      throw new Error('insert or update on table "transacao" violates foreign key constraint "transacao_conta_id_fkey"');
    }
  }
}
