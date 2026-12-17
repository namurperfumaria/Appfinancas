"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { TipoConta } from "@/lib/domain/types";
import { decodeStatementBytes, detectFormat, PdfPasswordError } from "@/lib/parsers";
import { deleteAllData, ensureAccount, exportAllData, importPdf, importStatement, type ImportSummary } from "@/lib/services/finance";
import { getRepositories } from "@/lib/repositories";
import { notifyDataChanged, useFinanceData } from "@/components/useFinanceData";
import { DataLocationNote } from "@/components/DataLocationNote";
import { useAuth } from "@/components/AuthProvider";
import { SampleDataButton } from "@/components/SampleDataButton";
import { Icon } from "@/components/Icons";
import { parseMoneyInput } from "@/lib/goals";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

type Result = (ImportSummary & { ok: true }) | { ok: false; fileName: string; error: string };

export default function ImportPage() {
  const { accounts, settings } = useFinanceData();
  const { mode } = useAuth();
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

  /** PDF com senha (comum em faturas enviadas por e-mail): pede a senha aqui; ela não é guardada. */
  async function importPdfWithPassword(file: File, accId: string, creditCard?: boolean): Promise<ImportSummary | null> {
    const bytes = await file.arrayBuffer();
    let password: string | undefined;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await importPdf(file.name, bytes, accId, { creditCard, password });
      } catch (e) {
        if (!(e instanceof PdfPasswordError)) throw e;
        const typed = window.prompt(
          `${e.incorrect ? "Senha incorreta. " : ""}O arquivo ${file.name} tem senha. Digite a senha do PDF (nos bancos costuma ser parte do CPF). Ela não é guardada.`,
        );
        if (typed === null) throw new Error("Importação cancelada: o PDF tem senha.");
        password = typed;
      }
    }
    throw new Error("Senha do PDF incorreta.");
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
        const creditCard = acc?.tipo === "cartao" ? true : undefined;
        const fmt = detectFormat(file.name);
        if (fmt === "pdf" || file.type === "application/pdf") {
          const r = await importPdfWithPassword(file, accId, creditCard);
          if (r) out.push({ ...r, ok: true });
          continue;
        }
        const text = decodeStatementBytes(await file.arrayBuffer());
        const r = await importStatement(file.name, text, accId, { creditCard });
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
    <div className="narrow">
      <div className="head">
        <div>
          <div className="eyebrow">Importar</div>
          <h1>Upload de extrato</h1>
          <p className="muted">OFX, CSV ou PDF (fatura do cartão ou extrato) de Nubank, Itaú, Inter, Bradesco, BB, Santander, C6 e outros. Repetiu um período? As duplicadas são ignoradas.</p>
        </div>
      </div>

      <div className="card stack">
        <div className="form-grid">
          <label className="field">
            Conta do extrato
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
          <p className="sub">Fatura de cartão: as compras da fatura (CSV, OFX ou PDF) entram como saída e o pagamento da fatura não conta como renda.</p>
        )}

        <div
          className="drop"
          data-active={dragging}
          role="button"
          tabIndex={0}
          aria-label="Arraste arquivos OFX, CSV ou PDF aqui ou clique para escolher"
          aria-busy={busy}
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
          <Icon name="up" />
          <strong>{busy ? "Processando…" : "Arraste o extrato aqui"}</strong>
          <span className="sub">OFX, CSV ou PDF · até 10 MB</span>
          <span className="btn btn-s btn-sm" style={{ marginTop: 6 }}>Escolher arquivo</span>
          <input
            ref={inputRef}
            type="file"
            accept=".ofx,.qfx,.csv,.txt,.pdf,application/pdf"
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
                <div key={i} className="alert ok">
                  <Icon name="check" />
                  <div>
                    <strong>{r.fileName}</strong> <span className="sub">{r.format.toUpperCase()}{r.profile ? ` · ${r.profile}` : ""}</span>
                    <p>
                      <span className="num">{r.added}</span> novos ·{" "}
                      {r.fixed ? <><span className="num">{r.fixed}</span> corrigidos (sinal estava trocado) · </> : null}
                      <span className="num">{r.duplicates}</span> duplicados ignorados ·{" "}
                      <span className="num">{r.uncategorized}</span> a classificar
                    </p>
                    {r.warnings.length > 0 && <p className="sub">{r.warnings.slice(0, 3).join(" ")}</p>}
                  </div>
                  {r.uncategorized > 0 && <Link href="/revisao" className="btn btn-p btn-sm">Revisar {r.uncategorized}</Link>}
                </div>
              ) : (
                <div key={i} className="alert cr">
                  <Icon name="alert" />
                  <div>
                    <strong>{r.fileName}</strong>
                    <p>{r.error}</p>
                  </div>
                </div>
              ),
            )}
          </div>
        )}

        <div className="alert">
          <Icon name="shield" />
          <div>
            <strong>Sem senha bancária</strong>
            <p>O arquivo é lido no seu navegador e não é enviado a nenhum servidor. {mode === "nuvem" ? "Só as transações já categorizadas são salvas na sua conta." : "Só as transações ficam salvas neste dispositivo."}</p>
          </div>
        </div>
        <div><SampleDataButton className="btn btn-g" /></div>
      </div>

      <div className="mt">
        <SettingsCard holderName={settings.holderName ?? ""} reserveBalance={settings.reserveBalance ?? 0} />
      </div>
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
    a.download = `appfinancas-dados-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const wipe = async () => {
    if (!window.confirm("Excluir todos os lançamentos, contas, regras, metas e configurações (deste navegador, ou da sua conta na nuvem quando estiver conectado)? Esta ação não pode ser desfeita.")) return;
    await deleteAllData();
    notifyDataChanged();
  };

  return (
    <div className="card stack" id="configuracoes">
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
