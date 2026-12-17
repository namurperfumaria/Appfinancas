"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { deleteAllData, exportAllData } from "@/lib/services/finance";
import { getRepositories } from "@/lib/repositories";
import { parseMoneyInput } from "@/lib/goals";
import { notifyDataChanged } from "./useFinanceData";
import { DataLocationNote } from "./DataLocationNote";
import { Icon } from "./Icons";

/** Nome do titular, saldo da reserva, exportar e excluir dados (LGPD). */
export function SettingsCard({ holderName, reserveBalance }: { holderName: string; reserveBalance: number }) {
  const [name, setName] = useState(holderName);
  const [reserve, setReserve] = useState(String(reserveBalance || ""));
  const [saved, setSaved] = useState(false);
  useEffect(() => setName(holderName), [holderName]);
  useEffect(() => setReserve(String(reserveBalance || "")), [reserveBalance]);

  const save = async () => {
    const value = parseMoneyInput(reserve);
    await getRepositories().settings.update({ holderName: name.trim() || undefined, reserveBalance: Number.isFinite(value) ? value : 0 });
    setSaved(true);
    notifyDataChanged();
    setTimeout(() => setSaved(false), 2000);
  };

  const exportJson = async () => {
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nocentavo-dados-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const wipe = async () => {
    if (!window.confirm("Excluir todos os lançamentos, contas, regras, metas e configurações (deste navegador, ou da sua conta na nuvem quando estiver conectado)? Esta ação não pode ser desfeita.")) return;
    await deleteAllData();
    notifyDataChanged();
  };

  return (
    <div className="card stack" id="seus-dados">
      <div>
        <h2>Seus dados e configurações</h2>
        <DataLocationNote className="sub" />
      </div>
      <div className="form-grid">
        <label className="field">
          Nome do titular (detecta PIX para você mesmo)
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome como aparece no PIX" />
        </label>
        <label className="field">
          Saldo da reserva de emergência (R$)
          <input inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} placeholder="0,00" />
        </label>
        <div className="row-wrap">
          <button type="button" className="btn btn-p" onClick={save}>Salvar</button>
          {saved && <span className="small muted" role="status">Salvo.</span>}
        </div>
      </div>
      <div className="row-wrap">
        <button type="button" className="btn btn-s" onClick={exportJson}><Icon name="download" />Exportar meus dados (JSON)</button>
        <button type="button" className="btn btn-s btn-danger" onClick={wipe}><Icon name="trash" />Excluir todos os dados</button>
      </div>
      <p className="sub">
        Metas e reserva em <Link href="/metas">Metas</Link> · <Link href="/termos">Termos de uso</Link> ·{" "}
        <Link href="/privacidade">Política de privacidade</Link>
      </p>
    </div>
  );
}
