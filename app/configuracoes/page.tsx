"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icons";
import { getLocalRepositories } from "@/lib/repositories";
import { hasLocalData, localDataStats } from "@/lib/repositories/migration";
import { SettingsCard } from "@/components/SettingsCard";
import { WhatsappCard } from "@/components/WhatsappCard";
import { AtalhoCard } from "@/components/AtalhoCard";
import { useFinanceData } from "@/components/useFinanceData";

const PAPEL: Record<string, string> = { cliente: "Cliente", consultor: "Consultor", admin: "Administrador" };

export default function ConfiguracoesPage() {
  const { mode, user, perfil } = useAuth();
  const { settings } = useFinanceData();
  const [localCount, setLocalCount] = useState<number | null>(null);

  useEffect(() => {
    if (mode !== "nuvem") return;
    localDataStats(getLocalRepositories()).then((s) => setLocalCount(hasLocalData(s) ? s.transactions : 0));
  }, [mode]);

  const offerMigration = () => {
    if (!user) return;
    localStorage.removeItem(`appfinancas:migracao:${user.id}`);
    window.location.assign("/");
  };

  return (
    <div className="narrow">
      <div className="head">
        <div>
          <div className="eyebrow">Conta</div>
          <h1>Conta e privacidade</h1>
        </div>
      </div>

      {mode === "local" ? (
        <section className="card stack" aria-labelledby="local-h">
          <div className="alert">
            <Icon name="device" />
            <div>
              <strong id="local-h">Dados só neste navegador</strong>
              <p>
                A sincronização na nuvem ainda não foi configurada. Seus lançamentos, categorias e metas ficam guardados apenas neste navegador e neste
                dispositivo. Limpar os dados do navegador apaga tudo.
              </p>
            </div>
          </div>
          <p className="muted">
            Quando a nuvem for ativada, você poderá criar uma conta, entrar com e-mail e senha (ou link mágico), autorizar seu consultor e enviar os
            dados deste navegador para a conta.
          </p>
          <div className="row-wrap">
            <Link href="/configuracoes#seus-dados" className="btn btn-s"><Icon name="download" />Exportar ou excluir meus dados</Link>
          </div>
        </section>
      ) : (
        <section className="card stack" aria-labelledby="conta-h">
          <div className="row" style={{ alignItems: "center" }}>
            <div style={{ minWidth: 0 }}>
              <h2 id="conta-h" className="ellipsis">{perfil?.nome ?? "Sua conta"}</h2>
              <div className="sub ellipsis">{user?.email}</div>
            </div>
            {perfil && <span className="pill in">{PAPEL[perfil.papel] ?? perfil.papel}</span>}
          </div>
          <div className="alert ok">
            <Icon name="cloud" />
            <div>
              <strong>Dados na nuvem</strong>
              <p>Sincronizados com a sua conta (servidores no Brasil), protegidos por senha e por regras de acesso por usuário.</p>
            </div>
          </div>
          <div className="row-wrap">
            <Link href="/redefinir-senha" className="btn btn-s"><Icon name="lock" />Trocar senha</Link>
            <Link href="/configuracoes#seus-dados" className="btn btn-s"><Icon name="download" />Exportar ou excluir meus dados</Link>
            <Link href="/sair" className="btn btn-s btn-danger"><Icon name="logout" />Sair</Link>
          </div>
          {localCount !== null && localCount > 0 && (
            <div className="alert in">
              <Icon name="device" />
              <div>
                <strong>Há {localCount} lançamento(s) guardados neste navegador</strong>
                <p>Do período em que você usava o app sem conta.</p>
              </div>
              <button type="button" className="btn btn-s btn-sm" onClick={offerMigration}>Enviar para a nuvem</button>
            </div>
          )}
        </section>
      )}

      {mode === "nuvem" && user && <AtalhoCard userId={user.id} />}
      {mode === "nuvem" && user && process.env.NEXT_PUBLIC_WHATSAPP_NUMERO && <WhatsappCard userId={user.id} />}

      <section className="card stack mt" aria-labelledby="consultor-h">
        <h2 id="consultor-h">Consultor financeiro</h2>
        <p className="muted">Autorize seu consultor a ver seus dados (somente leitura), revogue quando quiser e veja cada acesso.</p>
        <div className="row-wrap">
          <Link href="/configuracoes/consultor" className="btn btn-s"><Icon name="shield" />Gerenciar acesso do consultor</Link>
        </div>
      </section>

      <p className="sub mt">
        <Link href="/termos">Termos de uso</Link> · <Link href="/privacidade">Política de privacidade</Link>
      </p>
      <div className="mt">
        <SettingsCard holderName={settings.holderName ?? ""} reserveBalance={settings.reserveBalance ?? 0} />
      </div>
    </div>
  );
}
