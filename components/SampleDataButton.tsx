"use client";

import { useState } from "react";
import { loadSampleData } from "@/lib/services/finance";
import { notifyDataChanged } from "./useFinanceData";

export function SampleDataButton({ className = "btn btn-s" }: { className?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const run = async () => {
    setState("loading");
    try {
      const res = await loadSampleData();
      const added = res.reduce((s, r) => s + r.added, 0);
      const dup = res.reduce((s, r) => s + r.duplicates, 0);
      setMsg(added ? `${added} lançamentos de exemplo carregados.` : `Os dados de exemplo já estavam carregados (${dup} duplicados ignorados).`);
      setState("done");
      notifyDataChanged();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro ao carregar exemplos.");
      setState("error");
    }
  };
  return (
    <span className="row-wrap">
      <button type="button" className={className} onClick={run} disabled={state === "loading"}>
        {state === "loading" ? "Carregando…" : "Carregar dados de exemplo"}
      </button>
      {msg && (
        <span className={`small ${state === "error" ? "neg" : "muted"}`} role="status">
          {msg}
        </span>
      )}
    </span>
  );
}
