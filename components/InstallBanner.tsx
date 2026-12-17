"use client";

import { useEffect, useState } from "react";
import { detectInstallPlatform, shouldShowInstall, type InstallPlatform } from "@/lib/pwa/install";
import { useAuth } from "./AuthProvider";

const DISMISS_KEY = "appfinancas:instalar:dispensado";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Sugere instalar o No Centavo na tela de início (PWA).
 * Também pede armazenamento persistente no modo local, para o navegador não apagar os dados.
 */
export function InstallBanner() {
  const { mode } = useAuth();
  const [platform, setPlatform] = useState<InstallPlatform>("indisponivel");
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const read = (hasPrompt: boolean) => {
      const p = detectInstallPlatform({
        userAgent: navigator.userAgent,
        standalone: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
        iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
        maxTouchPoints: navigator.maxTouchPoints,
        hasPrompt,
      });
      setPlatform(p);
      let dismissed: string | null = null;
      try {
        dismissed = localStorage.getItem(DISMISS_KEY);
      } catch {}
      setVisible(shouldShowInstall(p, dismissed));
    };
    read(false);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
      read(true);
    };
    const onInstalled = () => setVisible(false);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Modo local: pede ao navegador para não apagar os dados por falta de espaço ou de uso.
  useEffect(() => {
    if (mode !== "local") return;
    navigator.storage?.persist?.().catch(() => {});
  }, [mode]);

  if (!visible) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, new Date().toISOString());
    } catch {}
    setVisible(false);
  };

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    setPromptEvent(null);
    if (choice?.outcome === "accepted") setVisible(false);
  };

  return (
    <aside className="install-banner" aria-label="Instalar o No Centavo">
      <img src="/icons/icon-192.png" alt="" width={44} height={44} className="install-icon" />
      <div className="install-text">
        <strong>Tenha o No Centavo na tela de início</strong>
        {platform === "ios-safari" && (
          <span>
            Toque em <b>Compartilhar</b> (o quadrado com a seta) e depois em <b>Adicionar à Tela de Início</b>.
          </span>
        )}
        {platform === "ios-outro" && (
          <span>
            No iPhone, abra este endereço no <b>Safari</b> para adicionar à tela de início.
          </span>
        )}
        {platform === "prompt" && <span>Abre como um aplicativo, em tela cheia e com um toque.</span>}
      </div>
      <div className="install-actions">
        {platform === "prompt" && (
          <button type="button" className="btn btn-p btn-sm" onClick={install}>
            Instalar
          </button>
        )}
        <button type="button" className="btn btn-g btn-sm" onClick={dismiss}>
          Agora não
        </button>
      </div>
    </aside>
  );
}
