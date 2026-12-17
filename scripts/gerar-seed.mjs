// Gera supabase/seed.sql (tabela categoria) a partir de docs/categorias.json.
// Uso: npm run gerar-seed
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const json = JSON.parse(readFileSync(join(root, "docs/categorias.json"), "utf8"));
const q = (v) => (v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`);

const rows = [];
for (const c of json.categorias) {
  for (const s of c.subcategorias) {
    rows.push(`  (${[s.id, c.id, s.nome, c.nome, c.tipo, c.grupo503020, c.cor, c.icone].map(q).join(", ")})`);
  }
}

const sql = `-- Gerado por scripts/gerar-seed.mjs a partir de docs/categorias.json (versão ${json.versao}). Não edite à mão.
-- Aplicar depois de supabase/schema.sql. Idempotente (atualiza nomes/cores se mudarem).
insert into public.categoria (id, categoria_pai, nome, nome_pai, tipo, grupo503020, cor, icone) values
${rows.join(",\n")}
on conflict (id) do update set
  categoria_pai = excluded.categoria_pai, nome = excluded.nome, nome_pai = excluded.nome_pai,
  tipo = excluded.tipo, grupo503020 = excluded.grupo503020, cor = excluded.cor, icone = excluded.icone, ativo = true;
`;
writeFileSync(join(root, "supabase/seed.sql"), sql);
console.log(`supabase/seed.sql: ${rows.length} subcategorias`);
