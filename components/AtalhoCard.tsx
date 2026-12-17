"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icons";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** Link do iCloud do atalho "Lançar Gasto" para clientes (sem chave dentro; ele lê a chave copiada). */
export const ATALHO_ICLOUD = process.env.NEXT_PUBLIC_ATALHO_ICLOUD ?? "";

interface Estado {
  criado_em: string;
  usado_em: string | null;
  chave_hash: string;
}

const dataHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

/** Card "Atalho do iPhone e Siri" em Configurações (modo nuvem). */
export function AtalhoCard({ userId }: { userId: string }) {
  const db = getSupabaseBrowserClient();
  const [estado, setEstado] = useState<Estado | null | undefined>(undefined);
  const [chave, setChave] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [origem, setOrigem] = useState("https://nocentavo.vercel.app");

  useEffect(() => setOrigem(window.location.origin), []);

  const carregar = useCallback(async () => {
    if (!db) return;
    const { data } = await db.from("atalho_chave").select("criado_em,usado_em,chave_hash").eq("usuario_id", userId).maybeSingle();
    const e = data as Estado | null;
    setEstado(e && !e.chave_hash.startsWith("revogada-") ? e : null);
  }, [db, userId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const gerar = async () => {
    if (!db) return;
    if (estado && !confirm("Gerar uma chave nova? A chave antiga para de funcionar e você precisa trocar no atalho.")) return;
    setBusy(true);
    setErro(null);
    const { data, error } = await db.rpc("atalho_gerar_chave");
    setBusy(false);
    if (error) return setErro("Não foi possível gerar a chave agora. Tente de novo.");
    const nova = String(data);
    setChave(nova);
    // já copia: o atalho dos clientes lê a chave da área de transferência na primeira vez
    try {
      await navigator.clipboard.writeText(nova);
      setCopiado("chave");
    } catch {
      /* o botão Copiar continua disponível */
    }
    await carregar();
  };

  const revogar = async () => {
    if (!db || !confirm("Desligar o atalho? Ele para de lançar até você gerar uma chave nova.")) return;
    setBusy(true);
    await db.rpc("atalho_revogar_chave");
    setBusy(false);
    setChave(null);
    await carregar();
  };

  const copiar = async (valor: string, nome: string) => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(nome);
      setTimeout(() => setCopiado(null), 2500);
    } catch {
      setErro("Não consegui copiar. Toque e segure no texto para copiar.");
    }
  };

  const url = `${origem}/api/atalho`;

  return (
    <section className="card stack mt" id="atalho" aria-labelledby="atalho-h">
      <h2 id="atalho-h">Atalho do iPhone e Siri</h2>
      <p className="muted">
        Lance sem abrir o app: diga <strong>“E aí Siri, lançar gasto”</strong> e fale <strong>mercado 45 e 90</strong>, ou toque no atalho na tela de
        início e digite. O gasto entra aqui na hora, já com categoria.
      </p>

      {ATALHO_ICLOUD && (
        <ol className="atalho-rapido">
          <li>
            <strong>Ative:</strong> toque em <em>{estado ? "Gerar chave nova" : "Gerar minha chave"}</em>. A chave já fica copiada.
          </li>
          <li>
            <strong>Instale:</strong>{" "}
            <a href={ATALHO_ICLOUD} target="_blank" rel="noreferrer">toque aqui e depois em “Adicionar Atalho”</a>.
          </li>
          <li>
            <strong>Ligue:</strong> rode o atalho uma vez (toque nele no app Atalhos) e permita colar. Pronto, ele guarda sua chave.
          </li>
        </ol>
      )}

      {estado === undefined ? (
        <p className="sub">Carregando…</p>
      ) : chave ? (
        <div className="stack">
          <div className="alert in">
            <Icon name="lock" />
            <div>
              <strong>Sua chave (aparece só agora)</strong>
              <p>Ela funciona como uma senha do atalho. Não mande para ninguém.</p>
            </div>
          </div>
          <div className="wa-codigo atalho-chave">{chave}</div>
          <div className="row-wrap">
            <button type="button" className="btn" onClick={() => copiar(chave, "chave")}><Icon name="check" />{copiado === "chave" ? "Chave copiada" : "Copiar chave"}</button>
          </div>
        </div>
      ) : estado ? (
        <div className="alert ok">
          <Icon name="check" />
          <div>
            <strong>Atalho ativo</strong>
            <p>Chave criada em {dataHora(estado.criado_em)}{estado.usado_em ? `, último uso em ${dataHora(estado.usado_em)}` : ", ainda não usada"}.</p>
          </div>
        </div>
      ) : null}

      <div className="row-wrap">
        {!chave && <button type="button" className={estado ? "btn btn-s" : "btn"} onClick={gerar} disabled={busy}><Icon name="spark" />{estado ? "Gerar chave nova" : "Gerar minha chave"}</button>}
        {estado && <button type="button" className="btn btn-s btn-danger" onClick={revogar} disabled={busy}>Desligar</button>}
      </div>

      <details className="atalho-passos" open={Boolean(chave) && !ATALHO_ICLOUD}>
        <summary>{ATALHO_ICLOUD ? "Prefere montar o atalho você mesmo?" : "Como montar o atalho (5 minutos)"}</summary>
        <ol>
          <li>Abra o app <strong>Atalhos</strong> (já vem no iPhone) e toque em <strong>+</strong>.</li>
          <li>
            Toque no nome no topo e chame de <strong>Lançar gasto</strong>. É esse nome que você fala para a Siri.
          </li>
          <li>
            Adicione a ação <strong>Pedir Entrada</strong>. Em pergunta, escreva <em>O que você gastou?</em>
          </li>
          <li>
            Adicione a ação <strong>Obter Conteúdo do URL</strong> e cole o endereço:
            <div className="atalho-url">
              <code>{url}</code>
              <button type="button" className="btn btn-s btn-sm" onClick={() => copiar(url, "url")}>{copiado === "url" ? "Copiado" : "Copiar"}</button>
            </div>
            Toque na setinha da ação e ajuste:
            <ul>
              <li>Método: <strong>POST</strong></li>
              <li>Corpo da Solicitação: <strong>JSON</strong></li>
              <li>Adicionar campo &gt; Texto: chave <strong>chave</strong>, valor: cole a sua chave</li>
              <li>Adicionar campo &gt; Texto: chave <strong>texto</strong>, valor: toque em <em>Entrada Fornecida</em> (variável)</li>
            </ul>
          </li>
          <li>
            Adicione a ação <strong>Mostrar Resultado</strong> com <em>Conteúdo do URL</em>. Pela Siri, ela lê a resposta em voz alta.
          </li>
          <li>Toque em Concluído. Para ter um ícone, segure o atalho &gt; Compartilhar &gt; <strong>Adicionar à Tela de Início</strong>.</li>
        </ol>
        <p className="sub">
          Teste: “E aí Siri, lançar gasto” → “uber 23 reais ontem”. Diga <strong>resumo</strong> para ver o mês ou <strong>desfazer</strong> para apagar o
          último lançamento.
        </p>
      </details>
      {erro && <p className="neg small" role="alert">{erro}</p>}
    </section>
  );
}
