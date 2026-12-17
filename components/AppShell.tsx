"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BrandLogo } from "./Brand";
import { Icon, type IconName } from "./Icons";
import { useFinanceData } from "./useFinanceData";

interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: IconName;
  sec: string;
}

const NAV: NavItem[] = [
  { href: "/", label: "Painel", short: "Painel", icon: "home", sec: "Meu dinheiro" },
  { href: "/transacoes", label: "Transações", short: "Extrato", icon: "list", sec: "Meu dinheiro" },
  { href: "/cronograma", label: "Cronograma", short: "Agenda", icon: "cal", sec: "Meu dinheiro" },
  { href: "/metas", label: "Metas", short: "Metas", icon: "target", sec: "Meu dinheiro" },
  { href: "/importar", label: "Importar extrato", short: "Importar", icon: "up", sec: "Dados" },
  { href: "/revisao", label: "Revisar categorias", short: "Revisão", icon: "review", sec: "Dados" },
];

/** Itens da barra inferior (celular). Revisão fica no botão do topo, com contador. */
const BOTTOM = ["/", "/transacoes", "/importar", "/cronograma", "/metas"];

type Theme = "light" | "dark";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<Theme | null>(null);
  const { transactions } = useFinanceData();
  const pending = useMemo(() => transactions.filter((t) => t.categorySource === "fallback").length, [transactions]);

  useEffect(() => {
    setTheme((document.documentElement.dataset.theme as Theme) ?? "light");
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("appfinancas:theme", next);
    setTheme(next);
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
  const themeLabel = theme === "dark" ? "Usar tema claro" : "Usar tema escuro";
  let lastSec = "";

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Navegação principal">
        <Link href="/" className="brand" aria-label="No Centavo — início">
          <BrandLogo />
        </Link>
        {NAV.map((item) => {
          const sec = item.sec !== lastSec ? (lastSec = item.sec) : null;
          return (
            <div key={item.href}>
              {sec && <div className="sec">{sec}</div>}
              <Link href={item.href} className="nav-link" aria-current={isActive(item.href) ? "page" : undefined}>
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.href === "/revisao" && pending > 0 && (
                  <span className="pill at sm num" aria-label={`${pending} a classificar`}>{pending}</span>
                )}
              </Link>
            </div>
          );
        })}
        <div className="foot">
          <button type="button" className="btn btn-sm" onClick={toggleTheme} aria-label={themeLabel}>
            <Icon name={theme === "dark" ? "sun" : "moon"} />
            {theme === "dark" ? "Tema claro" : "Tema escuro"}
          </button>
          <span>
            <Link href="/termos">Termos de uso</Link> · <Link href="/privacidade">Privacidade</Link>
          </span>
          <span>Dados só neste navegador (MVP).</span>
        </div>
      </nav>

      <div className="app-col">
        <header className="topbar">
          <Link href="/" className="brand" aria-label="No Centavo — início">
            <BrandLogo />
          </Link>
          <div className="spacer" />
          <Link
            href="/revisao"
            className="icon-btn"
            aria-label={pending ? `${pending} lançamentos a classificar` : "Nenhum lançamento a classificar"}
          >
            <Icon name="review" />
            {pending > 0 && <span className="count-badge">{pending > 99 ? "99+" : pending}</span>}
          </Link>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={themeLabel}>
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
        </header>
        <main className="main" id="conteudo">
          {children}
          <footer className="app-footer">
            <span>No Centavo · por Thierry Finanças</span>
            <Link href="/termos">Termos de uso</Link>
            <Link href="/privacidade">Política de privacidade</Link>
            <span>Conteúdo educacional, sem recomendação de investimentos.</span>
          </footer>
        </main>
      </div>

      <nav className="bottomnav" aria-label="Navegação">
        {BOTTOM.map((href) => {
          const item = NAV.find((n) => n.href === href)!;
          return (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined}>
              <Icon name={item.icon} />
              <span>{item.short}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
