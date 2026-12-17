"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icons";
import { Semaforo } from "@/components/Semaforo";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { aceitarConvite, recusarConvite, type AcessoCliente } from "@/lib/consultor/acesso";
import { carregarCarteira, carteiraDemo, type ClienteCarteira } from "@/lib/consultor/carteira";
import { LIMIARES_SEMAFORO, type CorSemaforo } from "@/lib/consultor/semaforo";
import { formatBRLCompact, formatMonth, formatPercent } from "@/lib/format/brl";

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Filtro = "todos" | CorSemaforo;
const FILTROS: { id: Filtro; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "vermelho", label: "Crítico" },
  { id: "amarelo", label: "Atenção" },
  { id: "verde", label: "Saudável" },
];

/** Marca o resumo como registrado no log uma vez por sessão do navegador (evita um registro a cada visita à carteira). */
function registrarUmaVezPorSessao(clienteId: string): boolean {
  const k = `appfinancas:resumo-registrado:${clienteId}`;
  if (sessionStorage.getItem(k)) return false;
  sessionStorage.setItem(k, "1");
  return true;
}

export default function ConsultorPage() {
  const { mode, perfil, loading: authLoading } = useAuth();
  const [clientes, setClientes] = useState<ClienteCarteira[]>([]);
  const [pendentes, setPendentes] = useState<AcessoCliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const demo = mode === "local";
  const isConsultor = perfil?.papel === "consultor" || perfil?.papel === "admin";

  const load = useCallback(async () => {
    if (demo) {
      setClientes(carteiraDemo(todayIso()));
      setLoading(false);
      return;
    }
    const db = getSupabaseBrowserClient();
    if (!db) return;
    try {
      const res = await carregarCarteira(db, { registrar: registrarUmaVezPorSessao });
      setClientes(res.clientes);
      setPendentes(res.pendentes);
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a carteira.");
    } finally {
      setLoading(false);
    }
  }, [demo]);

  useEffect(() => {
    if (demo || (!authLoading && isConsultor)) void load();
    else if (!authLoading) setLoading(false);
  }, [demo, authLoading, isConsultor, load]);

  const cont = useMemo(() => {
    const c: Record<Filtro, number> = { todos: clientes.length, verde: 0, amarelo: 0, vermelho: 0, sem_dados: 0 };
    clientes.forEach((x) => c[x.resumo?.semaforo.cor ?? "sem_dados"]++);
    return c;
  }, [clientes]);
  const lista = clientes.filter((c) => filtro === "todos" || (c.resumo?.semaforo.cor ?? "sem_dados") === filtro);

  const responder = async (a: AcessoCliente, aceitar: boolean) => {
    const db = getSupabaseBrowserClient();
    if (!db) return;
    try {
      if (aceitar) await aceitarConvite(db, a.id);
      else await recusarConvite(db, a.id);
      await load();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível responder ao convite.");
    }
  };

  if (!demo && !authLoading && !isConsultor) {
    return (
      <div className="card empty stack">
        <h1>Área do consultor</h1>
        <p className="muted">
          Esta área é para consultores financeiros. Se você é cliente e quer autorizar seu consultor, vá em{" "}
          <Link href="/configuracoes/consultor">Meu consultor</Link>.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="head">
        <div>
          <div className="eyebrow">Modo consultor</div>
          <h1>Carteira de clientes</h1>
          <p className="muted">Ordenada por prioridade de atendimento. Acesso somente leitura, registrado e revogável pelo cliente.</p>
        </div>
      </div>

      {demo && (
        <div className="alert in" style={{ marginBottom: 16 }}>
          <Icon name="eye" />
          <div>
            <strong>Modo demonstração: clientes fictícios</strong>
            <p>A nuvem ainda não foi configurada. Estes 3 clientes são exemplos gerados no navegador para mostrar como a carteira funciona.</p>
          </div>
        </div>
      )}
      {erro && <div className="alert cr" role="alert" style={{ marginBottom: 16 }}><Icon name="alert" /><div><p>{erro}</p></div></div>}

      {pendentes.length > 0 && (
        <section className="card" style={{ marginBottom: 16 }} aria-labelledby="pend-h">
          <h2 id="pend-h" style={{ marginBottom: 8 }}>Convites aguardando você</h2>
          <ul className="log-list">
            {pendentes.map((p) => (
              <li key={p.id}>
                <div style={{ minWidth: 0 }}>
                  <strong>{p.nome}</strong>
                  <div className="sub">{p.email}</div>
                </div>
                <div className="row-wrap">
                  <button type="button" className="btn btn-p btn-sm" onClick={() => responder(p, true)}>Aceitar</button>
                  <button type="button" className="btn btn-g btn-sm" onClick={() => responder(p, false)}>Recusar</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid g4" aria-label="Resumo da carteira" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="label">Clientes ativos</div><div className="value">{cont.todos}</div></div>
        <div className="card kpi">
          <div className="label">Saudáveis</div><div className="value">{cont.verde}</div>
          <div className="delta"><span className="sem"><i className="verde" aria-hidden="true" />poupança ≥ {formatPercent(LIMIARES_SEMAFORO.poupanca.amarelo)}</span></div>
        </div>
        <div className="card kpi">
          <div className="label">Atenção</div><div className="value">{cont.amarelo}</div>
          <div className="delta"><span className="sem"><i className="amarelo" aria-hidden="true" />revisar no próximo encontro</span></div>
        </div>
        <div className="card kpi">
          <div className="label">Críticos</div><div className="value">{cont.vermelho}</div>
          <div className="delta"><span className="sem"><i className="vermelho" aria-hidden="true" />contato esta semana</span></div>
        </div>
      </section>

      <div className="chips" role="group" aria-label="Filtrar por status">
        {FILTROS.map((f) => (
          <button key={f.id} type="button" className="chip" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
            {f.label} <span className="num">{cont[f.id]}</span>
          </button>
        ))}
      </div>

      <section className="card" aria-label="Clientes">
        {loading ? (
          <p className="muted">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="muted empty">
            {clientes.length === 0 ? "Nenhum cliente autorizou o acesso ainda. Peça para o cliente convidar você em Meu consultor." : "Nenhum cliente neste filtro."}
          </p>
        ) : (
          <ul className="client-list">
            {lista.map((c) => {
              const r = c.resumo;
              return (
                <li key={c.id}>
                  <Link href={`/consultor/${c.id}`} className="client-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className="t ellipsis">{c.nome}</span>
                        {c.exemplo && <span className="pill acc sm">Exemplo</span>}
                      </div>
                      <div className="sub">
                        {c.erro ? c.erro : r?.mesReferencia ? `${formatMonth(r.mesReferencia)} · renda ${formatBRLCompact(r.renda)}` : "Sem lançamentos"}
                      </div>
                    </div>
                    <div>{r ? <Semaforo value={r.semaforo} /> : <span className="sub">—</span>}</div>
                    <div className="figs">
                      <span><span className="sub">Poupança </span><span className={`num ${r?.taxaPoupanca != null && r.taxaPoupanca < 0 ? "neg" : ""}`}>{r?.taxaPoupanca == null ? "—" : formatPercent(r.taxaPoupanca)}</span></span>
                      <span><span className="sub">Dívida/renda </span><span className="num">{r?.comprometimentoDivida == null ? "—" : formatPercent(r.comprometimentoDivida)}</span></span>
                      <span><span className="sub">Reserva </span><span className="num">{r?.mesesReserva == null ? "—" : `${r.mesesReserva.toLocaleString("pt-BR")} m`}</span></span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <p className="sub mt">
        Semáforo: crítico se poupança &lt; 0%, dívida &gt; {formatPercent(LIMIARES_SEMAFORO.divida.vermelho)} da renda ou reserva &lt;{" "}
        {LIMIARES_SEMAFORO.reservaMeses.vermelho} mês; atenção se poupança &lt; {formatPercent(LIMIARES_SEMAFORO.poupanca.amarelo)}, dívida &gt;{" "}
        {formatPercent(LIMIARES_SEMAFORO.divida.amarelo)} ou reserva &lt; {LIMIARES_SEMAFORO.reservaMeses.amarelo} meses.
      </p>
    </div>
  );
}
