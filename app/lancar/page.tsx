"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TipoConta, Transaction } from "@/lib/domain/types";
import { getSubcategoria } from "@/lib/categorization/taxonomy";
import { ensureAccount } from "@/lib/services/finance";
import { addManualEntry, deleteEntry, MAX_INSTALLMENTS, suggestCategory, todayISO, type ManualKind } from "@/lib/services/manual";
import { formatBRL, formatSignedBRL } from "@/lib/format/brl";
import { parseMoneyInput } from "@/lib/goals";
import { CategorySelect } from "@/components/CategorySelect";
import { DataLocationNote } from "@/components/DataLocationNote";
import { Icon } from "@/components/Icons";
import { SampleDataButton } from "@/components/SampleDataButton";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { useRepositoriesContext } from "@/components/RepositoriesContext";

const TIPO_LABEL: Record<TipoConta, string> = {
  corrente: "Conta / dinheiro",
  cartao: "Cartão de crédito",
  investimento: "Investimento",
  reserva: "Reserva de emergência",
};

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
  const [contaId, setContaId] = useState("");
  const [modo, setModo] = useState<Modo>("avista");
  const [parcelas, setParcelas] = useState(2);
  const [meses, setMeses] = useState(12);
  const [lembrar, setLembrar] = useState(true);
  const [novaConta, setNovaConta] = useState("");
  const [novoTipo, setNovoTipo] = useState<TipoConta>("cartao");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [feitos, setFeitos] = useState<Transaction[][]>([]);
  const valorRef = useRef<HTMLInputElement>(null);

  // primeira vez: cria a conta padrão para o cliente não precisar pensar nisso
  useEffect(() => {
    if (readOnly || loading || accounts.length) return;
    void ensureAccount({ id: "minha-conta", nome: "Minha conta", tipo: "corrente" }, repos).then(() => notifyDataChanged());
  }, [accounts.length, loading, readOnly, repos]);

  useEffect(() => {
    if ((!contaId || !accounts.some((a) => a.id === contaId)) && accounts.length) setContaId(accounts[0].id);
  }, [accounts, contaId]);

  const conta = accounts.find((a) => a.id === contaId);
  const sugestao = useMemo(
    () => suggestCategory(descricao, kind, { userRules: rules, holderName: settings.holderName }),
    [descricao, kind, rules, settings.holderName],
  );
  const categoriaFinal = categoriaTocada && categoria ? categoria : sugestao.categoryId;
  const valorNum = parseMoneyInput(valor);
  const parcelaValor = modo === "parcelado" && Number.isFinite(valorNum) && valorNum > 0 ? valorNum / parcelas : null;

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

  async function criarConta(): Promise<string | null> {
    if (!novaConta.trim()) {
      setErro("Dê um nome para a conta ou cartão.");
      return null;
    }
    const acc = await ensureAccount({ nome: novaConta.trim(), tipo: novoTipo }, repos);
    setNovaConta("");
    setContaId(acc.id);
    notifyDataChanged();
    return acc.id;
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setBusy(true);
    try {
      const accId = contaId === "__nova__" ? await criarConta() : contaId;
      if (!accId) return;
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
      <div className="head">
        <div>
          <div className="eyebrow">Lançar</div>
          <h1>Novo lançamento</h1>
          <p className="muted">Anote cada gasto ou entrada. Leva 10 segundos e o painel se atualiza na hora.</p>
        </div>
      </div>

      <form className="card stack" onSubmit={salvar} noValidate>
        <div className="seg" role="group" aria-label="Tipo de lançamento" style={{ alignSelf: "flex-start" }}>
          <button type="button" aria-pressed={kind === "saida"} onClick={() => trocarTipo("saida")}>Gasto (saída)</button>
          <button type="button" aria-pressed={kind === "entrada"} onClick={() => trocarTipo("entrada")}>Entrada</button>
        </div>

        <label className="field">
          Valor (R$){modo === "parcelado" ? " total da compra" : ""}
          <input
            ref={valorRef}
            className="valor-grande num"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            aria-describedby={parcelaValor ? "parcela-info" : undefined}
          />
        </label>

        <label className="field">
          Descrição
          <input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder={kind === "saida" ? "Ex.: Mercado, iFood, Aluguel, Uber" : "Ex.: Salário, Pix do João, Freela"}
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

        <div className="form-grid">
          <label className="field">
            Categoria{!categoriaTocada && descricao ? " (sugerida)" : ""}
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
            Data
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>
        {categoriaTocada && descricao.trim() && (
          <label className="check">
            <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
            Usar {sub.nome} sempre que eu escrever “{descricao.trim()}”
          </label>
        )}

        <label className="field">
          {kind === "saida" ? "Pago com" : "Recebido em"}
          <select value={contaId || (accounts.length ? accounts[0].id : "__nova__")} onChange={(e) => setContaId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.nome} · {TIPO_LABEL[a.tipo]}</option>
            ))}
            <option value="__nova__">+ Nova conta ou cartão…</option>
          </select>
        </label>
        {contaId === "__nova__" && (
          <div className="form-grid">
            <label className="field">
              Nome
              <input value={novaConta} onChange={(e) => setNovaConta(e.target.value)} placeholder="Ex.: Nubank, Cartão Itaú, Dinheiro" />
            </label>
            <label className="field">
              Tipo
              <select value={novoTipo} onChange={(e) => setNovoTipo(e.target.value as TipoConta)}>
                <option value="cartao">Cartão de crédito</option>
                <option value="corrente">Conta / dinheiro</option>
                <option value="investimento">Investimento</option>
                <option value="reserva">Reserva de emergência</option>
              </select>
            </label>
          </div>
        )}

        {kind === "saida" && (
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field" style={{ marginBottom: 6 }}>Como foi</legend>
            <div className="seg" role="group" aria-label="Forma do gasto">
              <button type="button" aria-pressed={modo === "avista"} onClick={() => setModo("avista")}>À vista</button>
              <button type="button" aria-pressed={modo === "parcelado"} onClick={() => setModo("parcelado")}>Parcelado</button>
              <button type="button" aria-pressed={modo === "fixo"} onClick={() => setModo("fixo")}>Fixo todo mês</button>
            </div>
            {modo === "parcelado" && (
              <label className="field">
                Parcelas
                <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                  {Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, i) => i + 2).map((n) => (
                    <option key={n} value={n}>{n}x</option>
                  ))}
                </select>
                {parcelaValor !== null && (
                  <span id="parcela-info" className="sub">{parcelas}x de {formatBRL(parcelaValor)}, uma em cada mês a partir da data escolhida.</span>
                )}
              </label>
            )}
            {modo === "fixo" && (
              <label className="field">
                Repetir por
                <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}>
                  {[3, 6, 12, 24, 36].map((n) => (
                    <option key={n} value={n}>{n} meses</option>
                  ))}
                </select>
                <span className="sub">Para aluguel, escola, academia, assinaturas. Dá para mudar ou parar depois em Lançamentos.</span>
              </label>
            )}
          </fieldset>
        )}

        {conta?.tipo === "cartao" && kind === "saida" && (
          <p className="sub">Gasto no cartão conta no mês da compra (ou de cada parcela). Não lance o pagamento da fatura, senão o gasto conta duas vezes.</p>
        )}

        {erro && (
          <div className="alert cr" role="alert">
            <Icon name="alert" />
            <p>{erro}</p>
          </div>
        )}

        <button type="submit" className="btn btn-p" disabled={busy}>
          <Icon name="plus" />
          {busy ? "Salvando…" : kind === "saida" ? "Lançar gasto" : "Lançar entrada"}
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

      <p className="sub mt">
        <Icon name="spark" /> Dica: lance pela Siri ou por um ícone na tela de início, sem abrir o app.{" "}
        <Link href="/configuracoes#atalho">Configurar atalho do iPhone</Link>
      </p>

      {transactions.length === 0 && feitos.length === 0 && (
        <div className="card stack mt">
          <p className="muted">Quer ver como fica antes de começar?</p>
          <div><SampleDataButton className="btn btn-g" /></div>
          <DataLocationNote className="sub" />
        </div>
      )}
    </div>
  );
}
