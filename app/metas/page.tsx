"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Goal, TipoMeta } from "@/lib/domain/types";
import { costOfLiving, monthlyCashFlow } from "@/lib/metrics";
import {
  DEFAULT_RESERVE_TARGET_MONTHS,
  RESERVE_TARGET_OPTIONS,
  emergencyReservePlan,
  goalProgress,
  parseMoneyInput,
  totalMonthlyContribution,
  type GoalProgress,
} from "@/lib/goals";
import { newId } from "@/lib/id";
import { formatBRL, formatBRLCompact, formatDate, formatMonth, formatPercent } from "@/lib/format/brl";
import { Icon } from "@/components/Icons";
import { Bar } from "@/components/ui";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { useRepositoriesContext } from "@/components/RepositoriesContext";
import { DataError } from "@/components/DataError";

const TIPOS: { id: Exclude<TipoMeta, "reserva">; label: string; cor: string }[] = [
  { id: "viagem", label: "Viagem", cor: "#0EA5E9" },
  { id: "compra", label: "Compra", cor: "#7C3AED" },
  { id: "quitacao", label: "Quitar dívida", cor: "#B91C1C" },
  { id: "outra", label: "Outra", cor: "#14B8A6" },
];
const tipoInfo = (t: TipoMeta) => TIPOS.find((x) => x.id === t) ?? TIPOS[TIPOS.length - 1];

const PROFILE_LABEL: Record<number, string> = { 3: "CLT sem dependentes", 6: "CLT com dependentes", 12: "Autônomo / PJ" };

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const toInput = (n: number) => (n ? formatBRL(n).replace("R$ ", "") : "");

export default function GoalsPage() {
  const { loading, error, transactions, accounts, settings, months } = useFinanceData();
  const { repos, readOnly } = useRepositoriesContext();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const today = todayIso();

  const loadGoals = useCallback(async () => {
    try {
      setGoals(await repos.goals.list());
    } catch {
      setGoals([]);
    }
  }, [repos]);
  useEffect(() => {
    void loadGoals();
  }, [loadGoals]);

  const refMonth = months[months.length - 1] ?? today.slice(0, 7);
  const accountsReserve = accounts.filter((a) => a.ehReserva).reduce((s, a) => s + (a.saldo ?? 0), 0);
  const targetMonths = settings.reserveTargetMonths ?? DEFAULT_RESERVE_TARGET_MONTHS;

  const data = useMemo(() => {
    const cv = costOfLiving(transactions, refMonth, 6);
    const reserve = emergencyReservePlan((settings.reserveBalance ?? 0) + accountsReserve, cv, targetMonths);
    const items = goals.map((g) => goalProgress(g, today));
    const last3 = monthlyCashFlow(transactions, months.slice(-3));
    const avgAvailable = last3.length ? last3.reduce((s, m) => s + m.cashFlow, 0) / last3.length : null;
    return { cv, reserve, items, totalNeeded: totalMonthlyContribution(items), avgAvailable };
  }, [transactions, refMonth, settings.reserveBalance, accountsReserve, targetMonths, goals, today, months]);

  if (loading) return <p className="muted">Carregando…</p>;
  if (error) return <DataError message={error} />;

  const saveGoal = async (g: Goal) => {
    await repos.goals.upsert(g);
    setEditing(null);
    await loadGoals();
    notifyDataChanged();
  };
  const removeGoal = async (g: Goal) => {
    if (!window.confirm(`Excluir a meta "${g.nome}"? Esta ação não pode ser desfeita.`)) return;
    await repos.goals.remove(g.id);
    await loadGoals();
    notifyDataChanged();
  };

  return (
    <div>
      <div className="head">
        <div>
          <div className="eyebrow">Metas</div>
          <h1>{readOnly ? "Metas do cliente" : "Suas metas"}</h1>
          <p className="muted">Primeiro a reserva de emergência; depois os objetivos, com o aporte mensal que cada um pede.</p>
        </div>
        {!readOnly && (
          <button type="button" className="btn btn-p btn-sm" onClick={() => setEditing("new")}>
            <Icon name="plus" />Nova meta
          </button>
        )}
      </div>

      <ReserveCard
        plan={data.reserve}
        manualBalance={settings.reserveBalance ?? 0}
        accountsBalance={accountsReserve}
        hasData={transactions.length > 0}
        readOnly={readOnly}
      />

      {(data.items.length > 0 || data.avgAvailable !== null) && (
        <section className="grid g3k mt" aria-label="Resumo das metas">
          <div className="card kpi">
            <div className="label">Aportes necessários</div>
            <div className="value">{formatBRLCompact(data.totalNeeded)}<span className="sub">/mês</span></div>
            <div className="delta"><span className="sub">soma das metas com prazo</span></div>
          </div>
          <div className="card kpi">
            <div className="label">Sobra média (3 meses)</div>
            <div className={`value ${data.avgAvailable !== null && data.avgAvailable < 0 ? "neg" : ""}`}>
              {data.avgAvailable === null ? "—" : formatBRLCompact(data.avgAvailable)}
            </div>
            <div className="delta">
              {data.avgAvailable !== null && data.totalNeeded > 0 && (
                data.avgAvailable >= data.totalNeeded
                  ? <span className="pill ok sm">cabe no orçamento</span>
                  : <span className="pill at sm">acima da sobra média</span>
              )}
              <span className="sub">receitas − despesas</span>
            </div>
          </div>
          <div className="card kpi">
            <div className="label">Metas ativas</div>
            <div className="value">{data.items.filter((i) => i.status !== "concluida").length}</div>
            <div className="delta"><span className="sub">{data.items.filter((i) => i.status === "concluida").length} concluída(s)</span></div>
          </div>
        </section>
      )}

      {editing && !readOnly && (
        <div className="mt">
          <GoalForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? null : editing} today={today} onSave={saveGoal} onCancel={() => setEditing(null)} />
        </div>
      )}

      <div className="mt">
        {data.items.length === 0 && !editing ? (
          <div className="card empty stack">
            <h2>Nenhuma meta ainda</h2>
            {readOnly ? (
              <p className="muted">O cliente ainda não cadastrou metas.</p>
            ) : (
              <>
                <p className="muted">Viagem, entrada do carro, quitar um empréstimo… Defina o valor e o prazo e o app calcula quanto guardar por mês.</p>
                <div className="row-wrap"><button type="button" className="btn btn-p" onClick={() => setEditing("new")}><Icon name="plus" />Criar primeira meta</button></div>
              </>
            )}
          </div>
        ) : (
          <div className="grid g2">
            {data.items.map((p) => (
              <GoalCard key={p.goal.id} item={p} onEdit={readOnly ? undefined : () => setEditing(p.goal)} onRemove={readOnly ? undefined : () => removeGoal(p.goal)} />
            ))}
          </div>
        )}
      </div>

      <p className="sub mt">
        O No Centavo é uma ferramenta educacional de organização financeira e não recomenda produtos de investimento.
      </p>
    </div>
  );
}

function ReserveCard({ plan, manualBalance, accountsBalance, hasData, readOnly }: { plan: ReturnType<typeof emergencyReservePlan>; manualBalance: number; accountsBalance: number; hasData: boolean; readOnly: boolean }) {
  const { repos } = useRepositoriesContext();
  const [balance, setBalance] = useState(toInput(manualBalance));
  const [saved, setSaved] = useState(false);
  useEffect(() => setBalance(toInput(manualBalance)), [manualBalance]);

  const setTarget = async (n: number) => {
    await repos.settings.update({ reserveTargetMonths: n });
    notifyDataChanged();
  };
  const saveBalance = async () => {
    const v = parseMoneyInput(balance);
    await repos.settings.update({ reserveBalance: Number.isFinite(v) && v >= 0 ? v : 0 });
    setSaved(true);
    notifyDataChanged();
    setTimeout(() => setSaved(false), 2000);
  };

  const statusPill =
    plan.status === "completa" ? <span className="pill ok"><Icon name="check" />Meta atingida</span>
    : plan.status === "critica" ? <span className="pill cr">Menos de 1 mês</span>
    : plan.status === "parcial" ? <span className="pill at">Em construção</span>
    : <span className="pill">Sem dados</span>;

  return (
    <section className="card" aria-labelledby="reserva-h">
      <div className="goal-head">
        <div>
          <div className="eyebrow">Prioridade 1</div>
          <h2 id="reserva-h" style={{ marginTop: 2 }}>Reserva de emergência</h2>
        </div>
        {statusPill}
      </div>

      <div className="goal-figs three">
        <div className="kpi">
          <div className="label">Meses cobertos</div>
          <div className="value">
            {plan.monthsCovered === null ? "—" : plan.monthsCovered.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            <span className="sub"> de {plan.targetMonths}</span>
          </div>
        </div>
        <div>
          <div className="sub">Saldo atual</div>
          <div className="stat">{formatBRLCompact(plan.balance)}</div>
          <div className="sub">alvo {plan.target > 0 ? formatBRLCompact(plan.target) : "—"}</div>
        </div>
        <div>
          <div className="sub">Para completar em {plan.horizonMonths} meses</div>
          <div className="stat">{plan.status === "completa" ? "R$ 0" : formatBRLCompact(plan.suggestedMonthly)}<span className="sub">/mês</span></div>
          <div className="sub">faltam {formatBRLCompact(plan.remaining)}</div>
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <Bar value={plan.progress} className="acc lg" label="Progresso da reserva de emergência" />
        <div className="row" style={{ marginTop: 6 }}>
          <span className="sub num">{formatPercent(plan.progress)} da meta</span>
          <span className="sub num">custo de vida {plan.monthlyCost > 0 ? formatBRL(plan.monthlyCost) : "—"}/mês</span>
        </div>
      </div>

      {!readOnly && <hr className="divider" />}

      {!readOnly && (
      <div className="form-grid">
        <div className="field">
          <span id="meta-meses">Meta (meses de custo de vida)</span>
          <div className="seg" role="group" aria-labelledby="meta-meses">
            {RESERVE_TARGET_OPTIONS.map((n) => (
              <button key={n} type="button" aria-pressed={plan.targetMonths === n} onClick={() => setTarget(n)} title={PROFILE_LABEL[n]}>
                {n} meses
              </button>
            ))}
          </div>
          <span className="sub" style={{ fontWeight: 500 }}>{PROFILE_LABEL[plan.targetMonths] ?? "Personalizada"}</span>
        </div>
        <label className="field">
          Saldo guardado na reserva (R$)
          <input inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="0,00" />
          {accountsBalance > 0 && <span className="sub" style={{ fontWeight: 500 }}>+ {formatBRL(accountsBalance)} de contas marcadas como reserva</span>}
        </label>
        <div className="row-wrap">
          <button type="button" className="btn btn-s" onClick={saveBalance}>Atualizar saldo</button>
          {saved && <span className="small muted" role="status">Salvo.</span>}
        </div>
      </div>
      )}
      {!hasData && !readOnly && (
        <p className="sub" style={{ marginTop: 12 }}>
          O custo de vida vem da média das despesas dos últimos 6 meses. <Link href="/importar">Importe um extrato</Link> para calcular.
        </p>
      )}
    </section>
  );
}

function GoalCard({ item, onEdit, onRemove }: { item: GoalProgress; onEdit?: () => void; onRemove?: () => void }) {
  const { goal, status } = item;
  const info = tipoInfo(goal.tipo);
  const pill =
    status === "concluida" ? <span className="pill ok sm"><Icon name="check" />Concluída</span>
    : status === "vencida" ? <span className="pill cr sm">Prazo vencido</span>
    : status === "sem_prazo" ? <span className="pill sm">Sem prazo</span>
    : <span className="pill in sm">{item.monthsLeft} {item.monthsLeft === 1 ? "mês" : "meses"}</span>;
  return (
    <article className="card cat" style={{ ["--cat" as string]: info.cor }}>
      <div className="goal-head">
        <div style={{ minWidth: 0 }}>
          <div className="row-wrap">
            <span className="chip cat" style={{ ["--cat" as string]: info.cor }}><span className="dot" />{info.label}</span>
            {pill}
          </div>
          <h3 style={{ marginTop: 8, overflowWrap: "anywhere" }}>{goal.nome}</h3>
        </div>
        {onEdit && onRemove && (
          <div className="row-wrap" style={{ flexWrap: "nowrap", gap: 4 }}>
            <button type="button" className="icon-btn" style={{ width: 36, height: 36 }} onClick={onEdit} aria-label={`Editar meta ${goal.nome}`}><Icon name="edit" /></button>
            <button type="button" className="icon-btn" style={{ width: 36, height: 36 }} onClick={onRemove} aria-label={`Excluir meta ${goal.nome}`}><Icon name="trash" /></button>
          </div>
        )}
      </div>
      <div style={{ marginTop: 12 }}>
        <Bar value={item.progress} color="var(--cv)" label={`Progresso de ${goal.nome}`} />
        <div className="row" style={{ marginTop: 6 }}>
          <span className="sub num">{formatBRL(goal.valorAtual)} de {formatBRL(goal.valorAlvo)}</span>
          <span className="sub num">{formatPercent(item.progress)}</span>
        </div>
      </div>
      <div className="goal-figs">
        <div>
          <div className="sub">Aporte mensal necessário</div>
          <div className="stat">
            {item.monthlyContribution !== null ? formatBRL(item.monthlyContribution) : status === "concluida" ? "—" : "—"}
          </div>
          {status === "vencida" && <div className="sub warn">Defina um novo prazo</div>}
          {status === "sem_prazo" && <div className="sub">Defina um prazo para calcular</div>}
        </div>
        <div>
          <div className="sub">Prazo</div>
          <div style={{ fontWeight: 600 }} className="num">{goal.prazo ? formatDate(goal.prazo) : "—"}</div>
          <div className="sub">{goal.prazo ? formatMonth(goal.prazo.slice(0, 7)) : ""}</div>
        </div>
      </div>
      {item.remaining > 0 && <p className="sub" style={{ margin: "10px 0 0" }}>Faltam {formatBRL(item.remaining)}.</p>}
    </article>
  );
}

function GoalForm({ initial, today, onSave, onCancel }: { initial: Goal | null; today: string; onSave: (g: Goal) => Promise<void>; onCancel: () => void }) {
  const [nome, setNome] = useState(initial?.nome ?? "");
  const [tipo, setTipo] = useState<TipoMeta>(initial?.tipo ?? "viagem");
  const [alvo, setAlvo] = useState(toInput(initial?.valorAlvo ?? 0));
  const [atual, setAtual] = useState(toInput(initial?.valorAtual ?? 0));
  const [prazo, setPrazo] = useState(initial?.prazo ?? "");
  const [error, setError] = useState("");

  const alvoN = parseMoneyInput(alvo);
  const atualN = atual.trim() ? parseMoneyInput(atual) : 0;
  const preview =
    Number.isFinite(alvoN) && alvoN > 0 && Number.isFinite(atualN)
      ? goalProgress({ id: "x", nome, tipo, valorAlvo: alvoN, valorAtual: atualN, prazo: prazo || undefined, criadoEm: today }, today)
      : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return setError("Dê um nome para a meta.");
    if (!Number.isFinite(alvoN) || alvoN <= 0) return setError("Informe um valor alvo maior que zero.");
    if (!Number.isFinite(atualN) || atualN < 0) return setError("O valor guardado deve ser zero ou positivo.");
    setError("");
    await onSave({
      id: initial?.id ?? newId(),
      nome: nome.trim(),
      tipo,
      valorAlvo: Math.round(alvoN * 100) / 100,
      valorAtual: Math.round(atualN * 100) / 100,
      prazo: prazo || undefined,
      criadoEm: initial?.criadoEm ?? new Date().toISOString(),
    });
  };

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="goal-form-h">
      <h2 id="goal-form-h">{initial ? "Editar meta" : "Nova meta"}</h2>
      <div className="form-grid">
        <label className="field">
          Nome
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Viagem para Portugal" required maxLength={80} />
        </label>
        <label className="field">
          Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoMeta)}>
            {TIPOS.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Valor alvo (R$)
          <input inputMode="decimal" value={alvo} onChange={(e) => setAlvo(e.target.value)} placeholder="15.000,00" required />
        </label>
        <label className="field">
          Já guardado (R$)
          <input inputMode="decimal" value={atual} onChange={(e) => setAtual(e.target.value)} placeholder="0,00" />
        </label>
        <label className="field">
          Prazo
          <input type="date" value={prazo} min={initial ? undefined : today} onChange={(e) => setPrazo(e.target.value)} />
        </label>
      </div>
      {preview && (
        <div className="alert in">
          <Icon name="spark" />
          <div>
            {preview.monthlyContribution !== null ? (
              <>
                <strong className="num">Guarde {formatBRL(preview.monthlyContribution)} por mês</strong>
                <p>Faltam {formatBRL(preview.remaining)} em {preview.monthsLeft} {preview.monthsLeft === 1 ? "mês" : "meses"}.</p>
              </>
            ) : preview.status === "concluida" ? (
              <strong>Meta já atingida.</strong>
            ) : preview.status === "vencida" ? (
              <strong>O prazo já passou: escolha uma nova data.</strong>
            ) : (
              <strong>Defina um prazo para calcular o aporte mensal.</strong>
            )}
          </div>
        </div>
      )}
      {error && <p className="neg small" role="alert">{error}</p>}
      <div className="row-wrap">
        <button type="submit" className="btn btn-p">{initial ? "Salvar alterações" : "Criar meta"}</button>
        <button type="button" className="btn btn-g" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
