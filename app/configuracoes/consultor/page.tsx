"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icons";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  ROTULO_ACAO,
  ROTULO_STATUS,
  convidarConsultor,
  meuLogAcesso,
  meusConsultores,
  revogarConsultor,
  type AcessoConsultor,
  type RegistroAcesso,
} from "@/lib/consultor/acesso";

const fmtDataHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

const STATUS_PILL = { pendente: "at", ativo: "ok", revogado: "" } as const;

export default function MeuConsultorPage() {
  const { mode } = useAuth();
  return (
    <div className="narrow">
      <div className="head">
        <div>
          <div className="eyebrow">Conta</div>
          <h1>Meu consultor</h1>
          <p className="muted">O consultor vê seus números em modo somente leitura. Você pode revogar a qualquer momento e todo acesso fica registrado.</p>
        </div>
      </div>
      {mode === "local" ? <LocalExplain /> : <CloudConsultor />}
    </div>
  );
}

function LocalExplain() {
  return (
    <section className="card stack">
      <div className="alert">
        <Icon name="device" />
        <div>
          <strong>Disponível quando a nuvem for ativada</strong>
          <p>
            Hoje seus dados ficam só neste navegador, então ninguém além de você consegue vê-los. Com a nuvem ativa, você convida o consultor pelo
            e-mail, ele aceita e passa a ver seu painel (sem poder alterar nada).
          </p>
        </div>
      </div>
      <form className="form-grid" aria-label="Convidar consultor (indisponível)" onSubmit={(e) => e.preventDefault()}>
        <label className="field">
          E-mail do consultor
          <input type="email" disabled placeholder="consultor@email.com" />
        </label>
        <div><button type="submit" className="btn btn-p" disabled>Convidar</button></div>
      </form>
      <p className="sub">Quer ver como o consultor enxerga? Abra o <Link href="/consultor">modo consultor (demonstração)</Link>.</p>
    </section>
  );
}

function CloudConsultor() {
  const [email, setEmail] = useState("");
  const [lista, setLista] = useState<AcessoConsultor[]>([]);
  const [log, setLog] = useState<RegistroAcesso[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [carregando, setCarregando] = useState(true);

  const load = useCallback(async () => {
    const db = getSupabaseBrowserClient();
    if (!db) return;
    try {
      const [l, g] = await Promise.all([meusConsultores(db), meuLogAcesso(db)]);
      setLista(l);
      setLog(g);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Não foi possível carregar." });
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const convidar = async (e: React.FormEvent) => {
    e.preventDefault();
    const db = getSupabaseBrowserClient();
    if (!db || !email.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      await convidarConsultor(db, email);
      setMsg({ ok: true, text: "Convite enviado. O acesso fica ativo quando o consultor aceitar." });
      setEmail("");
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Não foi possível convidar." });
    } finally {
      setBusy(false);
    }
  };

  const revogar = async (a: AcessoConsultor) => {
    if (!window.confirm(`Revogar o acesso de ${a.nome}? Ele deixa de ver seus dados imediatamente.`)) return;
    const db = getSupabaseBrowserClient();
    if (!db) return;
    try {
      await revogarConsultor(db, a.id);
      setMsg({ ok: true, text: `Acesso de ${a.nome} revogado.` });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Não foi possível revogar." });
    }
  };

  const ativos = lista.filter((a) => a.status !== "revogado");

  return (
    <>
      <section className="card stack" aria-labelledby="convite-h">
        <h2 id="convite-h">Convidar consultor</h2>
        <form className="form-grid" onSubmit={convidar}>
          <label className="field">
            E-mail do consultor
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="consultor@email.com" />
          </label>
          <div><button type="submit" className="btn btn-p" disabled={busy}>{busy ? "Enviando…" : "Convidar"}</button></div>
        </form>
        <p className="sub">
          Ao convidar, você consente (LGPD) que esse consultor leia seus lançamentos, contas, metas e configurações, sem poder alterá-los, até você
          revogar.
        </p>
        {msg && <p className={`small ${msg.ok ? "pos" : "neg"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </section>

      <section className="card mt" aria-labelledby="lista-h">
        <h2 id="lista-h" style={{ marginBottom: 8 }}>Consultores autorizados</h2>
        {carregando ? (
          <p className="muted">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="muted">Nenhum consultor convidado.</p>
        ) : (
          <ul className="log-list">
            {lista.map((a) => (
              <li key={a.id}>
                <div style={{ minWidth: 0 }}>
                  <strong>{a.nome}</strong>
                  <div className="sub">{a.email} · convidado em {fmtDataHora(a.convidadoEm)}{a.revogadoEm ? ` · revogado em ${fmtDataHora(a.revogadoEm)}` : ""}</div>
                </div>
                <div className="row-wrap">
                  <span className={`pill sm ${STATUS_PILL[a.status]}`}>{ROTULO_STATUS[a.status]}</span>
                  {a.status !== "revogado" && (
                    <button type="button" className="btn btn-s btn-sm btn-danger" onClick={() => revogar(a)}>Revogar</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {ativos.length > 0 && <p className="sub" style={{ marginTop: 8 }}>A revogação vale na hora: o consultor perde a leitura no próximo carregamento.</p>}
      </section>

      <section className="card mt" aria-labelledby="log-h">
        <h2 id="log-h" style={{ marginBottom: 8 }}>Registro de acessos</h2>
        {log.length === 0 ? (
          <p className="muted">Nenhum acesso aos seus dados até agora.</p>
        ) : (
          <ul className="log-list">
            {log.map((r) => (
              <li key={r.id}>
                <span>
                  <strong>{r.atorNome}</strong> · {ROTULO_ACAO[r.acao] ?? r.acao}
                </span>
                <span className="sub num">{fmtDataHora(r.criadoEm)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
