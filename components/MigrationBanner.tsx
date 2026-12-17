"use client";

import { useEffect, useState } from "react";
import { getLocalRepositories, getRepositories } from "@/lib/repositories";
import { hasLocalData, localDataStats, migrateLocalToCloud, type LocalDataStats, type MigrationSummary } from "@/lib/repositories/migration";
import { deleteAllData } from "@/lib/services/finance";
import { useAuth } from "./AuthProvider";
import { Icon } from "./Icons";
import { notifyDataChanged } from "./useFinanceData";

const flagKey = (uid: string) => `appfinancas:migracao:${uid}`;

/**
 * Depois do primeiro login (modo nuvem): se houver dados do modo local neste navegador,
 * oferece "Enviar meus dados deste navegador para a nuvem" (deduplica por chave_dedup).
 */
export function MigrationBanner() {
  const { mode, user } = useAuth();
  const [stats, setStats] = useState<LocalDataStats | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [summary, setSummary] = useState<MigrationSummary | null>(null);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (mode !== "nuvem" || !user) return;
    if (localStorage.getItem(flagKey(user.id))) return;
    let alive = true;
    localDataStats(getLocalRepositories()).then((s) => {
      if (!alive) return;
      setStats(s);
      setHidden(!hasLocalData(s));
    });
    return () => {
      alive = false;
    };
  }, [mode, user]);

  if (mode !== "nuvem" || !user || hidden || !stats) return null;

  const dismiss = (value: string) => {
    localStorage.setItem(flagKey(user.id), value);
    setHidden(true);
  };

  const send = async () => {
    setState("busy");
    setError("");
    try {
      const res = await migrateLocalToCloud(getLocalRepositories(), getRepositories());
      setSummary(res);
      setState("done");
      localStorage.setItem(flagKey(user.id), new Date().toISOString());
      notifyDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao enviar os dados.");
      setState("error");
    }
  };

  const clearLocal = async () => {
    if (!window.confirm("Apagar a cópia dos dados guardada neste navegador? Os dados na nuvem continuam intactos.")) return;
    await deleteAllData(getLocalRepositories());
    setHidden(true);
  };

  if (state === "done" && summary) {
    return (
      <div className="alert ok" role="status" style={{ marginBottom: 16 }}>
        <Icon name="check" />
        <div>
          <strong>Dados enviados para a nuvem</strong>
          <p>
            {summary.transactions} lançamento(s) novo(s)
            {summary.duplicates ? `, ${summary.duplicates} já existiam (ignorados)` : ""} · {summary.accounts} conta(s) · {summary.goals} meta(s) ·{" "}
            {summary.rules} regra(s). A cópia deste navegador continua aqui até você apagar.
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-s btn-sm" onClick={clearLocal}>Apagar cópia local</button>
          <button type="button" className="btn btn-g btn-sm" onClick={() => setHidden(true)}>Fechar</button>
        </div>
      </div>
    );
  }

  return (
    <div className="alert in" style={{ marginBottom: 16 }}>
      <Icon name="cloud" />
      <div>
        <strong>Encontramos dados salvos neste navegador</strong>
        <p>
          {stats.transactions} lançamento(s), {stats.accounts} conta(s) e {stats.goals} meta(s) do período sem login. Envie para a sua conta para
          acessar de qualquer dispositivo. Lançamentos repetidos são ignorados.
        </p>
        {error && <p className="neg small" role="alert">{error}</p>}
      </div>
      <div className="row-wrap">
        <button type="button" className="btn btn-p btn-sm" onClick={send} disabled={state === "busy"}>
          {state === "busy" ? "Enviando…" : "Enviar meus dados deste navegador para a nuvem"}
        </button>
        <button type="button" className="btn btn-g btn-sm" onClick={() => dismiss("recusado")}>Agora não</button>
      </div>
    </div>
  );
}
