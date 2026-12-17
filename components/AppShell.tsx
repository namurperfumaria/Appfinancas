"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BrandLogo } from "./Brand";
import { Icon, type IconName } from "./Icons";
import { useFinanceData } from "./useFinanceData";
import { useAuth } from "./AuthProvider";
import { MigrationBanner } from "./MigrationBanner";
import { InstallBanner } from "./InstallBanner";
import { isAuthPath } from "@/lib/supabase/config";

interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: IconName;
  sec: string;
}

const NAV: NavItem[] = [
  { href: "/", label: "Painel", short: "Painel", icon: "home", sec: "Meu dinheiro" },
  { href: "/transacoes", label: "Lançamentos", short: "Extrato", icon: "list", sec: "Meu dinheiro" },
  { href: "/cronograma", label: "Cronograma", short: "Agenda", icon: "cal", sec: "Meu dinheiro" },
  { href: "/metas", label: "Metas", short: "Metas", icon: "target", sec: "Meu dinheiro" },
  { href: "/lancar", label: "Lançar gasto", short: "Lançar", icon: "plus", sec: "Meu dinheiro" },
  { href: "/revisao", label: "Revisar categorias", short: "Revisão", icon: "review", sec: "Dados" },
  { href: "/configuracoes/consultor", label: "Meu consultor", short: "Consultor", icon: "shield", sec: "Conta" },
  { href: "/configuracoes", label: "Conta e privacidade", short: "Conta", icon: "lock", sec: "Conta" },
  { href: "/consultor", label: "Modo consultor", short: "Carteira", icon: "users", sec: "Consultoria" },
];

/** Itens da barra inferior (celular). Revisão fica no botão do topo, com contador. */
const BOTTOM = ["/", "/transacoes", "/lancar", "/cronograma", "/metas"];

type Theme = "light" | "dark";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (isAuthPath(pathname)) return <AuthShell>{children}</AuthShell>;
  return <FullShell pathname={pathname}>{children}</FullShell>;
}

/** Telas de login/cadastro: sem navegação do app. */
function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <Link href="/" className="brand" aria-label="No Centavo — início">
        <BrandLogo />
      </Link>
      <main className="auth-main" id="conteudo">{children}</main>
      <footer className="app-footer">
        <span>No Centavo · por Thierry Finanças</span>
        <Link href="/termos">Termos de uso</Link>
        <Link href="/privacidade">Política de privacidade</Link>
      </footer>
    </div>
  );
}

function useTheme() {
  const [theme, setTheme] = useState<Theme | null>(null);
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
  return { theme, toggleTheme };
}

function FullShell({ children, pathname }: { children: React.ReactNode; pathname: string }) {
  const { theme, toggleTheme } = useTheme();
  const { transactions } = useFinanceData();
  const { mode, user, perfil } = useAuth();
  const pending = useMemo(() => transactions.filter((t) => t.categorySource === "fallback").length, [transactions]);
  // Modo consultor: demonstração no modo local; na nuvem só para quem tem papel consultor/admin
  const showConsultor = mode === "local" || perfil?.papel === "consultor" || perfil?.papel === "admin";
  const nav = NAV.filter((n) => n.href !== "/consultor" || showConsultor);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : href === "/configuracoes" ? pathname === href : pathname === href || pathname.startsWith(href + "/");
  const themeLabel = theme === "dark" ? "Usar tema claro" : "Usar tema escuro";
  let lastSec = "";

  return (
    <div className="app">
      {/* .side ocupa a altura toda da coluna (fundo e borda); a nav interna é que fica sticky */}
      <aside className="side">
      <nav className="sidebar" aria-label="Navegação principal">
        <Link href="/" className="brand" aria-label="No Centavo — início">
          <BrandLogo />
        </Link>
        {nav.map((item) => {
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
          {mode === "local" ? (
            <Link href="/configuracoes" className="mode-note" title="A nuvem ainda não foi configurada: os dados ficam no armazenamento deste navegador.">
              <Icon name="device" size={14} />Dados só neste navegador
            </Link>
          ) : user ? (
            <span className="mode-note">
              <Icon name="cloud" size={14} />
              <span className="ellipsis" title={user.email}>{user.email}</span>
              <Link href="/sair" className="nav-sair">Sair</Link>
            </span>
          ) : null}
        </div>
      </nav>
      </aside>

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
          <Link
            href="/configuracoes"
            className="icon-btn only-mobile"
            aria-label={mode === "local" ? "Conta e privacidade (dados só neste navegador)" : "Conta e privacidade"}
          >
            <Icon name={mode === "local" ? "device" : "cloud"} />
          </Link>
        </header>
        <main className="main" id="conteudo">
          <InstallBanner />
          <MigrationBanner />
          {children}
          <footer className="app-footer">
            <span>No Centavo · por Thierry Finanças</span>
            <Link href="/termos">Termos de uso</Link>
            <Link href="/privacidade">Política de privacidade</Link>
            <span>Conteúdo educacional, sem recomendação de investimentos.</span>
            {mode === "local" && <span className="only-mobile-inline">Dados só neste navegador.</span>}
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
