"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icons";
import { isIOS } from "@/lib/pwa/install";
import { useAtalho } from "@/components/useAtalho";

const DISPENSA = "appfinancas:atalho-banner:dispensado";
const DIAS_PARA_VOLTAR = 7;

/** Destaque no Painel convidando a lançar gastos pela Siri (só iPhone, só sem atalho ativo). */
export function AtalhoBanner() {
  const { mode, user } = useAuth();
  const { estado } = useAtalho(mode === "nuvem" ? user?.id : undefined);
  const [podeMostrar, setPodeMostrar] = useState(false);

  useEffect(() => {
    const ios = isIOS({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });
    let dispensado = 0;
    try {
      dispensado = Number(localStorage.getItem(DISPENSA) ?? 0);
    } catch {}
    const voltou = Date.now() - dispensado > DIAS_PARA_VOLTAR * 86_400_000;
    setPodeMostrar(ios && voltou);
  }, []);

  if (mode !== "nuvem" || !podeMostrar || estado !== null) return null;

  const dispensar = () => {
    try {
      localStorage.setItem(DISPENSA, String(Date.now()));
    } catch {}
    setPodeMostrar(false);
  };

  return (
    <section className="atalho-banner" aria-labelledby="atalho-banner-h">
      <div className="atalho-banner-icone"><Icon name="mic" /></div>
      <div>
        <h2 id="atalho-banner-h">Lance gastos falando com a Siri</h2>
        <p>
          Diga <strong>“E aí Siri, Lançar Gasto”</strong> e fale <strong>“mercado 45 e 90”</strong> ou <strong>“recebi 3500 salário”</strong>. Entra aqui na hora, sem abrir o app.
        </p>
        <div className="row-wrap">
          <Link href="/atalho" className="btn btn-sm btn-ouro"><Icon name="mic" />Ativar em 5 minutos</Link>
          <button type="button" className="btn btn-sm btn-ghost-w" onClick={dispensar}>Agora não</button>
        </div>
      </div>
    </section>
  );
}
