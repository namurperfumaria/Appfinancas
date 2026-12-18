"use client";

import Link from "next/link";
import { Icon } from "@/components/Icons";
import { dataHoraBR, useAtalho } from "@/components/useAtalho";

/** Card "Atalho do iPhone e Siri" em Configurações (modo nuvem). O passo a passo fica em /atalho. */
export function AtalhoCard({ userId }: { userId: string }) {
  const a = useAtalho(userId);

  return (
    <section className="card stack mt" id="atalho" aria-labelledby="atalho-h">
      <h2 id="atalho-h">Atalho do iPhone e Siri</h2>
      <p className="muted">
        Lance sem abrir o app: diga <strong>“E aí Siri, Lançar Gasto”</strong> e fale <strong>mercado 45 e 90</strong> (ou <strong>recebi 3500 salário</strong>). Entra aqui na hora, já
        com categoria.
      </p>

      {a.estado === undefined ? (
        <p className="sub">Carregando…</p>
      ) : a.chave ? (
        <div className="stack">
          <div className="alert in">
            <Icon name="lock" />
            <div>
              <strong>Sua chave nova (aparece só agora, já copiada)</strong>
              <p>Cole no campo “chave” do atalho. Não mande para ninguém.</p>
            </div>
          </div>
          <div className="wa-codigo atalho-chave">{a.chave}</div>
          <div className="row-wrap">
            <button type="button" className="btn" onClick={() => a.copiar(a.chave!, "chave")}><Icon name="check" />{a.copiado === "chave" ? "Chave copiada" : "Copiar chave"}</button>
          </div>
        </div>
      ) : a.estado ? (
        <div className="alert ok">
          <Icon name="check" />
          <div>
            <strong>Atalho ativo</strong>
            <p>Chave criada em {dataHoraBR(a.estado.criado_em)}{a.estado.usado_em ? `, último uso em ${dataHoraBR(a.estado.usado_em)}` : ", ainda não usada"}.</p>
          </div>
        </div>
      ) : null}

      <div className="row-wrap">
        <Link href="/atalho" className="btn btn-p"><Icon name="mic" />{a.estado ? "Ver passo a passo" : "Ativar o atalho"}</Link>
        {a.estado && <button type="button" className="btn btn-s" onClick={a.gerar} disabled={a.busy}><Icon name="spark" />Gerar chave nova</button>}
        {a.estado && <button type="button" className="btn btn-s btn-danger" onClick={a.revogar} disabled={a.busy}>Desligar</button>}
      </div>
      {a.erro && <p className="neg small" role="alert">{a.erro}</p>}
    </section>
  );
}
