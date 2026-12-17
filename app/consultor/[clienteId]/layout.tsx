"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icons";
import { RepositoriesProvider } from "@/components/RepositoriesContext";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Repositories } from "@/lib/repositories";
import { DEMO_CLIENTS, createDemoRepositories, isDemoClientId } from "@/lib/consultor/demo";
import { meusClientes, registrarAcesso } from "@/lib/consultor/acesso";
import { clienteRepositories } from "@/lib/consultor/carteira";

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Evita registro duplicado quando o efeito roda duas vezes (React Strict Mode em desenvolvimento).
const recentes = new Map<string, number>();
function deveRegistrar(id: string) {
  const agora = Date.now();
  const ultimo = recentes.get(id) ?? 0;
  recentes.set(id, agora);
  return agora - ultimo > 5000;
}

/**
 * Painel do cliente para o consultor: as mesmas telas do app (Painel, Transações, Cronograma, Metas)
 * com repositórios SOMENTE LEITURA do cliente. Cada abertura registra em log_acesso.
 */
export default function ClienteLayout({ children }: { children: React.ReactNode }) {
  const { clienteId } = useParams<{ clienteId: string }>();
  const pathname = usePathname();
  const { mode, loading: authLoading } = useAuth();
  const [repos, setRepos] = useState<Repositories | null>(null);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const demo = isDemoClientId(clienteId);

  useEffect(() => {
    let alive = true;
    setRepos(null);
    setErro("");
    (async () => {
      if (demo) {
        setNome(DEMO_CLIENTS.find((c) => c.id === clienteId)?.nome ?? "Cliente de exemplo");
        const r = await createDemoRepositories(clienteId, todayIso());
        if (alive) setRepos(r);
        return;
      }
      if (mode === "local") throw new Error("Cliente não encontrado. No modo local só existem os clientes de exemplo.");
      if (authLoading) return;
      const db = getSupabaseBrowserClient();
      if (!db) throw new Error("A nuvem não está configurada.");
      const acesso = (await meusClientes(db)).find((a) => a.clienteId === clienteId && a.status === "ativo");
      if (!acesso) throw new Error("Você não tem acesso ativo a este cliente (o convite pode estar pendente ou ter sido revogado).");
      // registrar_acesso falha se o acesso não estiver ativo: é também a checagem de autorização
      if (deveRegistrar(clienteId)) await registrarAcesso(db, clienteId, "abertura_painel", { tela: "painel" });
      if (!alive) return;
      setNome(acesso.nome);
      setRepos(clienteRepositories(db, clienteId));
    })().catch((e) => alive && setErro(e instanceof Error ? e.message : "Não foi possível abrir o cliente."));
    return () => {
      alive = false;
    };
  }, [clienteId, demo, mode, authLoading]);

  const base = `/consultor/${clienteId}`;
  const tabs = [
    { href: base, label: "Painel" },
    { href: `${base}/transacoes`, label: "Transações" },
    { href: `${base}/cronograma`, label: "Cronograma" },
    { href: `${base}/metas`, label: "Metas" },
  ];
  const ctx = useMemo(() => (repos ? { repos, readOnly: true, scope: `cliente:${clienteId}`, basePath: base } : null), [repos, clienteId, base]);

  return (
    <div>
      <div className="row-wrap" style={{ marginBottom: 12 }}>
        <Link href="/consultor" className="btn btn-g btn-sm"><Icon name="chevL" />Carteira</Link>
      </div>
      <div className="head" style={{ marginBottom: 12 }}>
        <div>
          <div className="eyebrow">Modo consultor · somente leitura</div>
          <div className="title-row" style={{ marginTop: 4 }}>
            <div className="stat">{nome || "Cliente"}</div>
            {demo && <span className="pill acc">Exemplo</span>}
          </div>
        </div>
      </div>
      <div className="alert" style={{ marginBottom: 16 }}>
        <Icon name="shield" />
        <div>
          <strong>Acesso somente leitura</strong>
          <p>
            {demo
              ? "Cliente fictício do modo demonstração. Com a nuvem ativa, cada abertura fica registrada e o cliente pode revogar a qualquer momento."
              : "Esta abertura foi registrada no log de acessos do cliente, que pode revogar a autorização a qualquer momento."}
          </p>
        </div>
      </div>
      <nav className="tabs" aria-label="Telas do cliente">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={pathname === t.href ? "page" : undefined}>{t.label}</Link>
        ))}
      </nav>
      {erro ? (
        <div className="alert cr" role="alert"><Icon name="alert" /><div><p>{erro}</p></div></div>
      ) : ctx ? (
        <RepositoriesProvider value={ctx}>{children}</RepositoriesProvider>
      ) : (
        <p className="muted">Carregando…</p>
      )}
    </div>
  );
}
