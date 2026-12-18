"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Transaction } from "@/lib/domain/types";
import { getSubcategoria } from "@/lib/categorization/taxonomy";
import { ensureAccount } from "@/lib/services/finance";
import { addManualEntry, deleteEntry, MAX_INSTALLMENTS, suggestCategory, todayISO, type ManualKind } from "@/lib/services/manual";
import { formatBRL, formatSignedBRL } from "@/lib/format/brl";
import { isCard } from "@/lib/metrics/fatura";
import { CartaoBox, PagamentoBotoes, usePagamento } from "@/components/Pagamento";
import { parseMoneyInput } from "@/lib/goals";
import { CategorySelect } from "@/components/CategorySelect";
import { DataLocationNote } from "@/components/DataLocationNote";
import { Icon } from "@/components/Icons";
import { SampleDataButton } from "@/components/SampleDataButton";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { useRepositoriesContext } from "@/components/RepositoriesContext";

type Modo = "avista" | "parcelado" | "fixo";

export default function LancarPage() {
  const { loading, accounts, transactions, rules, settings } = useFinanceData();
  const { repos, readOnly } = useRepositoriesContext();
  const [kind, setKind] = useState<ManualKind>("saida");
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [categoria, setCategoria] = useState("");
  const [categoriaTocada, setCategoriaTocada] = useState(false);
  const [data, setData] = useState(todayISO());
  const [modo, setModo] = useState<Modo>("avista");
  const [parcelas, setParcelas] = useState(2);
  const [meses, setMeses] = useState(12);
  const [lembrar, setLembrar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [feitos, setFeitos] = useState<Transaction[][]>([]);
  const valorRef = useRef<HTMLInputElement>(null);

  // primeira vez: cria a conta padrão para o cliente não precisar pensar nisso
  useEffect(() => {
    if (readOnly || loading || accounts.some((a) => !isCard(a))) return;
    void ensureAccount({ id: "minha-conta", nome: "Minha conta", tipo: "corrente" }, repos).then(() => notifyDataChanged());
  }, [accounts, loading, readOnly, repos]);

  const pg = usePagamento(accounts);
  const credito = kind === "saida" && pg.pagamento === "credito";

  const sugestao = useMemo(
    () => suggestCategory(descricao, kind, { userRules: rules, holderName: settings.holderName }),
    [descricao, kind, rules, settings.holderName],
  );
  const categoriaFinal = categoriaTocada && categoria ? categoria : sugestao.categoryId;
  const valorNum = parseMoneyInput(valor);

  // atalhos: descrições que o cliente já usou, mais recentes primeiro
  const recentes = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of [...transactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      const d = t.description.replace(/\s\(\d+\/\d+\)$/, "");
      const key = d.toUpperCase();
      if ((kind === "saida") !== t.amount < 0 || seen.has(key)) continue;
      seen.add(key);
      out.push(d);
      if (out.length >= 6) break;
    }
    return out;
  }, [transactions, kind]);

  if (readOnly) {
    return (
      <div className="card empty stack">
        <h1>Somente leitura</h1>
        <p className="muted">No modo consultor você vê os lançamentos do cliente, mas não pode lançar por ele.</p>
      </div>
    );
  }

  const trocarTipo = (k: ManualKind) => {
    setKind(k);
    setCategoriaTocada(false);
    if (k === "entrada") setModo("avista");
  };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setBusy(true);
    try {
      const { id: accId, erro: e2 } = await pg.resolver(repos, credito);
      if (!accId) {
        setErro(e2 ?? "Escolha a conta.");
        return;
      }
      const txs = await addManualEntry(
        {
          kind,
          amount: valorNum,
          description: descricao,
          date: data,
          accountId: accId,
          categoryId: categoriaFinal,
          installments: modo === "parcelado" ? parcelas : 1,
          repeatMonths: modo === "fixo" ? meses : 1,
          rememberCategory: categoriaTocada && lembrar,
        },
        repos,
      );
      setFeitos((f) => [txs, ...f].slice(0, 8));
      setValor("");
      setDescricao("");
      setCategoria("");
      setCategoriaTocada(false);
      setModo("avista");
      notifyDataChanged();
      valorRef.current?.focus();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function desfazer(txs: Transaction[]) {
    await deleteEntry(txs[0].id, "all", repos);
    setFeitos((f) => f.filter((x) => x !== txs));
    notifyDataChanged();
  }

  const sub = getSubcategoria(categoriaFinal);

  return (
    <div className="narrow">
      <h1 className="mb">Novo lançamento</h1>

      <form className="card stack" onSubmit={salvar} noValidate>
        <div className="seg seg-full" role="group" aria-label="Tipo de lançamento">
          <button type="button" aria-pressed={kind === "saida"} onClick={() => trocarTipo("saida")}>Gasto</button>
          <button type="button" aria-pressed={kind === "entrada"} onClick={() => trocarTipo("entrada")}>Entrada</button>
        </div>

        <label className="field">
          {modo === "parcelado" ? "Valor total" : "Valor"}
          <input
            ref={valorRef}
            className="valor-grande num"
            inputMode="decimal"
            autoComplete="off"
            placeholder="R$ 0,00"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
          />
        </label>

        <label className="field">
          Descrição
          <input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder={kind === "saida" ? "Mercado, iFood, Aluguel…" : "Salário, Freela, Pix…"}
            autoComplete="off"
            enterKeyHint="next"
          />
        </label>
        {recentes.length > 0 && !descricao && (
          <div className="chips" aria-label="Descrições recentes">
            {recentes.map((d) => (
              <button key={d} type="button" className="pill" onClick={() => setDescricao(d)}>{d}</button>
            ))}
          </div>
        )}

        {kind === "saida" && <PagamentoBotoes p={pg} />}
        {credito && <CartaoBox p={pg} data={data} />}

        {kind === "saida" && (
          <div className="seg seg-full" role="group" aria-label="Forma do gasto">
            <button type="button" aria-pressed={modo === "avista"} onClick={() => setModo("avista")}>À vista</button>
            <button type="button" aria-pressed={modo === "parcelado"} onClick={() => setModo("parcelado")}>Parcelado</button>
            <button type="button" aria-pressed={modo === "fixo"} onClick={() => setModo("fixo")}>Todo mês</button>
          </div>
        )}
        {kind === "saida" && modo === "parcelado" && (
          <label className="field">
            Parcelas
            <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
              {Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>{n}x{Number.isFinite(valorNum) && valorNum > 0 ? ` de ${formatBRL(valorNum / n)}` : ""}</option>
              ))}
            </select>
          </label>
        )}
        {kind === "saida" && modo === "fixo" && (
          <label className="field">
            Repetir por
            <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}>
              {[3, 6, 12, 24, 36].map((n) => (
                <option key={n} value={n}>{n} meses</option>
              ))}
            </select>
          </label>
        )}

        <div className="form-grid">
          <label className="field">
            Categoria{!categoriaTocada && descricao ? " · sugerida" : ""}
            <CategorySelect
              kind={kind}
              value={categoriaFinal}
              label="Categoria"
              onChange={(id) => {
                setCategoria(id);
                setCategoriaTocada(true);
              }}
            />
          </label>
          <label className="field">
            {credito ? "Data da compra" : "Data"}
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>
        {categoriaTocada && descricao.trim() && (
          <label className="check">
            <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
            Sempre usar {sub.nome} para “{descricao.trim()}”
          </label>
        )}

        {!credito && pg.contas.length > 1 && (
          <div className="chips" style={{ marginBottom: 0 }} aria-label={kind === "saida" ? "Pago com" : "Recebido em"}>
            {pg.contas.map((c) => (
              <button key={c.id} type="button" className="pill chip" aria-pressed={pg.contaId === c.id} onClick={() => pg.setContaId(c.id)}>
                <Icon name="wallet" />{c.nome}
              </button>
            ))}
          </div>
        )}

        {erro && (
          <div className="alert cr" role="alert">
            <Icon name="alert" />
            <p>{erro}</p>
          </div>
        )}

        <button type="submit" className="btn btn-p" disabled={busy}>
          <Icon name="plus" />
          {busy ? "Salvando…" : kind === "saida" ? (credito ? "Lançar no crédito" : "Lançar gasto") : "Lançar entrada"}
        </button>
      </form>

      {feitos.length > 0 && (
        <section className="card stack mt" aria-live="polite">
          <h2>Lançados agora</h2>
          {feitos.map((txs) => {
            const t = txs[0];
            return (
              <div key={t.id} className="row" style={{ alignItems: "center" }}>
                <div style={{ minWidth: 0 }}>
                  <div className="ellipsis"><strong>{t.description}</strong></div>
                  <div className="sub">
                    {getSubcategoria(t.categoryId).nome}
                    {txs.length > 1 ? ` · ${txs.length} meses` : ""}
                  </div>
                </div>
                <span className={`num ${t.amount > 0 ? "pos" : ""}`}>{formatSignedBRL(t.amount)}</span>
                <button type="button" className="btn btn-g btn-sm" onClick={() => desfazer(txs)}>Desfazer</button>
              </div>
            );
          })}
          <Link href="/transacoes" className="btn btn-s btn-sm" style={{ alignSelf: "flex-start" }}>Ver lançamentos</Link>
        </section>
      )}

      <Link href="/atalho" className="siri-link mt">
        <Icon name="mic" /> Lançar falando com a Siri
      </Link>

      {transactions.length === 0 && feitos.length === 0 && (
        <div className="card stack mt">
          <div><SampleDataButton className="btn btn-g" /></div>
          <DataLocationNote className="sub" />
        </div>
      )}
    </div>
  );
}
