"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icons";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** Número do No Centavo no WhatsApp (só dígitos, com DDI). Definido na Vercel. */
const NUMERO = (process.env.NEXT_PUBLIC_WHATSAPP_NUMERO ?? "").replace(/\D/g, "");

function formatTelefone(d: string): string {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : `+${d}`;
}

interface Vinculo {
  telefone: string | null;
  vinculado_em: string | null;
}

/** Card "Lançar pelo WhatsApp" em Configurações (só no modo nuvem). */
export function WhatsappCard({ userId }: { userId: string }) {
  const db = getSupabaseBrowserClient();
  const [vinculo, setVinculo] = useState<Vinculo | null>(null);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!db) return;
    const { data } = await db.from("whatsapp_vinculo").select("telefone,vinculado_em").eq("usuario_id", userId).maybeSingle();
    setVinculo((data as Vinculo | null) ?? { telefone: null, vinculado_em: null });
  }, [db, userId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // enquanto o código está na tela, confere a cada 4 s se o cliente já mandou no WhatsApp
  useEffect(() => {
    if (!codigo) return;
    const t = setInterval(async () => {
      await carregar();
    }, 4000);
    return () => clearInterval(t);
  }, [codigo, carregar]);

  useEffect(() => {
    if (codigo && vinculo?.vinculado_em) setCodigo(null);
  }, [codigo, vinculo]);

  const gerar = async () => {
    if (!db) return;
    setBusy(true);
    setErro(null);
    const { data, error } = await db.rpc("whatsapp_gerar_codigo");
    setBusy(false);
    if (error) return setErro("Não foi possível gerar o código agora. Tente de novo.");
    setCodigo(String(data));
  };

  const desvincular = async () => {
    if (!db || !confirm("Desligar seu WhatsApp do No Centavo? Os lançamentos feitos continuam no app.")) return;
    setBusy(true);
    await db.rpc("whatsapp_desvincular");
    setBusy(false);
    setCodigo(null);
    await carregar();
  };

  const ligado = Boolean(vinculo?.vinculado_em && vinculo.telefone);
  const linkWa = codigo && NUMERO ? `https://wa.me/${NUMERO}?text=${encodeURIComponent(`VINCULAR ${codigo}`)}` : null;

  return (
    <section className="card stack mt" id="whatsapp" aria-labelledby="wa-h">
      <h2 id="wa-h">Lançar pelo WhatsApp</h2>
      <p className="muted">
        Mande uma mensagem como <strong>mercado 45,90</strong> ou <strong>uber 23 ontem</strong> e o gasto entra direto no app, já com a categoria.
      </p>
      {vinculo === null ? (
        <p className="sub">Carregando…</p>
      ) : ligado ? (
        <>
          <div className="alert ok">
            <Icon name="check" />
            <div>
              <strong>WhatsApp ligado</strong>
              <p>Número {formatTelefone(vinculo!.telefone!)}. Mande AJUDA no WhatsApp para ver os exemplos.</p>
            </div>
          </div>
          <div className="row-wrap">
            {NUMERO && <a className="btn btn-s" href={`https://wa.me/${NUMERO}`} target="_blank" rel="noreferrer"><Icon name="chat" />Abrir conversa</a>}
            <button type="button" className="btn btn-s btn-danger" onClick={desvincular} disabled={busy}>Desligar</button>
          </div>
        </>
      ) : codigo ? (
        <div className="stack">
          <p>
            Envie esta mensagem {NUMERO ? <>para <strong>{formatTelefone(NUMERO)}</strong></> : "para o número do No Centavo"} em até 15 minutos:
          </p>
          <div className="wa-codigo" aria-label={`Código ${codigo.split("").join(" ")}`}>VINCULAR {codigo}</div>
          <div className="row-wrap">
            {linkWa && <a className="btn" href={linkWa} target="_blank" rel="noreferrer"><Icon name="chat" />Enviar pelo WhatsApp</a>}
            <button type="button" className="btn btn-s" onClick={gerar} disabled={busy}>Gerar outro código</button>
          </div>
          <p className="sub">Esta tela atualiza sozinha quando o número for ligado.</p>
        </div>
      ) : (
        <div className="row-wrap">
          <button type="button" className="btn" onClick={gerar} disabled={busy}><Icon name="chat" />Gerar código</button>
        </div>
      )}
      {erro && <p className="neg small" role="alert">{erro}</p>}
    </section>
  );
}
