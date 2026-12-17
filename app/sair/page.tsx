"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getDataMode } from "@/lib/supabase/config";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { resetRepositories } from "@/lib/repositories";

export default function SairPage() {
  const local = getDataMode() === "local";
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (local) return;
    const supabase = getSupabaseBrowserClient();
    supabase?.auth
      .signOut()
      .then(({ error }) => {
        if (error) throw error;
        resetRepositories();
        sessionStorage.clear();
        window.location.replace("/entrar");
      })
      .catch(() => setErro("Não foi possível encerrar a sessão. Verifique sua conexão e tente de novo."));
  }, [local]);

  if (local) {
    return (
      <div className="card stack">
        <h1>Sair</h1>
        <p className="muted">
          Você não está conectado a uma conta: a nuvem ainda não foi configurada e os dados ficam só neste navegador. Para apagá-los, use “Excluir
          todos os dados” em Seus dados.
        </p>
        <div className="row-wrap">
          <Link href="/" className="btn btn-p">Voltar ao painel</Link>
          <Link href="/configuracoes#seus-dados" className="btn btn-s">Seus dados</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="card stack">
      <h1>Saindo…</h1>
      {erro ? <p className="neg" role="alert">{erro}</p> : <p className="muted">Encerrando sua sessão com segurança.</p>}
    </div>
  );
}
