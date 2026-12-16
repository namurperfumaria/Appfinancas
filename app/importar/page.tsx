"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { TipoConta } from "@/lib/domain/types";
import { decodeStatementBytes, detectFormat } from "@/lib/parsers";
import { deleteAllData, ensureAccount, exportAllData, importStatement, type ImportSummary } from "@/lib/services/finance";
import { getRepositories } from "@/lib/repositories";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { SampleDataButton } from "@/components/SampleDataButton";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

type Result = (ImportSummary & { ok: true }) | { ok: false; fileName: string; error: string };

export default function ImportPage() {
  const { accounts, settings } = useFinanceData();
  const [accountId, setAccountId] = useState("");
  const [newName, setNewName] = useState("");
  const [newBank, setNewBank] = useState("");
  const [newType, setNewType] = useState<TipoConta>("corrente");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!accountId && accounts.length) setAccountId(accounts[0].id);
  }, [accounts, accountId]);

  const selected = accounts.find((a) => a.id === accountId);
  const creating = accountId === "__nova__" || accounts.length === 0;

  async function resolveAccount(): Promise<string | null> {
    if (!creating) return accountId;
    if (!newName.trim()) return null;
    const acc = await ensureAccount({ nome: newName.trim(), banco: newBank.trim() || undefined, tipo: newType });
    setAccountId(acc.id);
    setNewName("");
    setNewBank("");
    return acc.id;
  }

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    const accId = await resolveAccount();
    if (!accId) {
      setResults([{ ok: false, fileName: "—", error: "Informe o nome da conta antes de enviar o extrato." }]);
      return;
    }
    const acc = await getRepositories().accounts.get(accId);
    setBusy(true);
    const out: Result[] = [];
    for (const file of list) {
      try {
        if (file.size > MAX_FILE_BYTES) throw new Error("Arquivo maior que 10 MB.");
        const fmt = detectFormat(file.name);
        if (fmt === "pdf") throw new Error("PDF chega na v1.1. Exporte o extrato em OFX ou CSV no app/site do banco.");
        const text = decodeStatementBytes(await file.arrayBuffer());
        const r = await importStatement(file.name, text, accId, { creditCard: acc?.tipo === "cartao" ? true : undefined });
        out.push({ ...r, ok: true });
      } catch (e) {
        out.push({ ok: false, fileName: file.name, error: e instanceof Error ? e.message : "Erro desconhecido." });
      }
    }
    setResults(out);
    setBusy(false);
    notifyDataChanged();
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Importar extrato</h1>
          <p className="muted">OFX ou CSV de Nubank, Itaú, Inter, Bradesco, BB, Santander, C6 e outros. O arquivo é lido no seu navegador e não é enviado a nenhum servidor.</p>
        </div>
        <SampleDataButton />
      </div>

      <div className="card stack">
        <div className="row" style={{ alignItems: "end", gap: 12 }}>
          <label className="field">
            Conta de destino
            <select value={creating ? "__nova__" : accountId} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome} {a.tipo === "cartao" ? "(cartão)" : ""}
                </option>
              ))}
              <option value="__nova__">+ Nova conta…</option>
            </select>
          </label>
          {creating && (
            <>
              <label className="field">
                Nome da conta
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ex.: Nubank conta" />
              </label>
              <label className="field">
                Banco
                <input value={newBank} onChange={(e) => setNewBank(e.target.value)} placeholder="Ex.: Nubank" />
              </label>
              <label className="field">
                Tipo
                <select value={newType} onChange={(e) => setNewType(e.target.value as TipoConta)}>
                  <option value="corrente">Conta corrente</option>
                  <option value="cartao">Cartão de crédito (fatura)</option>
                  <option value="investimento">Investimento</option>
                  <option value="reserva">Reserva de emergência</option>
                </select>
              </label>
            </>
          )}
        </div>
        {selected?.tipo === "cartao" && !creating && (
          <p className="small muted">Fatura de cartão: compras positivas no arquivo serão lançadas como saída.</p>
        )}

        <div
          className="dropzone"
          data-active={dragging}
          role="button"
          tabIndex={0}
          aria-label="Arraste arquivos OFX ou CSV aqui ou clique para escolher"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
        >
          <p><strong>{busy ? "Processando…" : "Arraste o extrato aqui"}</strong></p>
          <p className="muted small">ou clique para escolher · .ofx, .csv (PDF em breve)</p>
          <input
            ref={inputRef}
            type="file"
            accept=".ofx,.qfx,.csv,.txt,.pdf"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {results.length > 0 && (
          <div className="stack" role="status" aria-live="polite">
            {results.map((r, i) =>
              r.ok ? (
                <div key={i} className="alert">
                  <strong>{r.fileName}</strong> ({r.format.toUpperCase()}{r.profile ? ` · ${r.profile}` : ""}): {r.added} novos,{" "}
                  {r.duplicates} duplicados ignorados, {r.uncategorized} a classificar.
                  {r.warnings.length > 0 && <div className="small muted">{r.warnings.slice(0, 3).join(" ")}</div>}
                  {r.uncategorized > 0 && (
                    <div><Link href="/revisao">Revisar categorias →</Link></div>
                  )}
                </div>
              ) : (
                <div key={i} className="alert alert-error">
                  <strong>{r.fileName}</strong>: {r.error}
                </div>
              ),
            )}
          </div>
        )}
      </div>

      <SettingsCard holderName={settings.holderName ?? ""} reserveBalance={settings.reserveBalance ?? 0} />
    </div>
  );
}

function SettingsCard({ holderName, reserveBalance }: { holderName: string; reserveBalance: number }) {
  const [name, setName] = useState(holderName);
  const [reserve, setReserve] = useState(String(reserveBalance || ""));
  const [saved, setSaved] = useState(false);
  useEffect(() => setName(holderName), [holderName]);
  useEffect(() => setReserve(String(reserveBalance || "")), [reserveBalance]);

  const save = async () => {
    const raw = reserve.trim();
    const value = Number(raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw);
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
    a.download = `appfinancas-dados-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const wipe = async () => {
    if (!window.confirm("Excluir todos os lançamentos, contas, regras e configurações deste navegador? Esta ação não pode ser desfeita.")) return;
    await deleteAllData();
    notifyDataChanged();
  };

  return (
    <div className="card stack" id="configuracoes">
      <h2>Seus dados</h2>
      <div className="row" style={{ alignItems: "end", gap: 12 }}>
        <label className="field">
          Nome do titular (detecta PIX para você mesmo)
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome como aparece no PIX" />
        </label>
        <label className="field">
          Saldo da reserva de emergência (R$)
          <input inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} placeholder="0,00" />
        </label>
        <button type="button" className="btn btn-primary" onClick={save}>Salvar</button>
        {saved && <span className="small muted" role="status">Salvo.</span>}
      </div>
      <div className="row">
        <button type="button" className="btn" onClick={exportJson}>Exportar meus dados (JSON)</button>
        <button type="button" className="btn btn-danger" onClick={wipe}>Excluir todos os dados</button>
      </div>
      <p className="small muted">MVP: os dados ficam só neste navegador (localStorage). Limpar o navegador apaga tudo.</p>
    </div>
  );
}
