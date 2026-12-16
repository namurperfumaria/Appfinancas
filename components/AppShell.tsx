"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const NAV = [
  { href: "/", label: "Painel" },
  { href: "/importar", label: "Importar extrato" },
  { href: "/revisao", label: "Revisão" },
  { href: "/transacoes", label: "Transações" },
  { href: "/cronograma", label: "Cronograma" },
];

type Theme = "light" | "dark";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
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

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Navegação principal">
        <Link href="/" className="brand">
          App Finanças
        </Link>
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="nav-link"
            aria-current={pathname === item.href ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
        <div className="sidebar-footer">
          <button type="button" className="btn btn-sm" onClick={toggleTheme} aria-label="Alternar tema claro/escuro">
            {theme === "dark" ? "Tema claro" : "Tema escuro"}
          </button>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}
