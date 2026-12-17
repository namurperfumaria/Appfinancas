"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getDataMode } from "@/lib/supabase/config";
import { requireSupabaseBrowserClient } from "@/lib/supabase/client";
import { traduzirErroAuth } from "@/lib/supabase/errors";
import { validarSenha } from "@/lib/auth/validacao";
import { CloudNotConfigured } from "@/components/CloudNotConfigured";

/** Chega aqui pelo link do e-mail de recuperação (/auth/confirm já criou a sessão). */
export default function RedefinirSenhaPage() {
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [temSessao, setTemSessao] = useState<boolean | null>(null);
  const local = getDataMode() === "local";

  useEffect(() => {
    if (local) return;
    requireSupabaseBrowserClient()
      .auth.getUser()
      .then(({ data }) => setTemSessao(Boolean(data.user)));
  }, [local]);

  if (local) {
    return (
      <>
        <h1>Nova senha</h1>
        <CloudNotConfigured action="A troca de senha" />
      </>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problema = validarSenha(senha) ?? (senha !== confirma ? "As senhas não conferem." : null);
    if (problema) return setErro(problema);
    setErro("");
    setBusy(true);
    try {
      const supabase = requireSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) throw error;
      await supabase.auth.signOut({ scope: "others" });
      window.location.assign("/");
    } catch (err) {
      setErro(traduzirErroAuth(err));
    } finally {
      setBusy(false);
    }
  };

  if (temSessao === false) {
    return (
      <div className="card stack">
        <h1>Link expirado</h1>
        <p className="muted">O link de recuperação expirou ou já foi usado. Peça um novo.</p>
        <Link href="/recuperar-senha" className="btn btn-p">Pedir novo link</Link>
      </div>
    );
  }

  return (
    <>
      <h1>Nova senha</h1>
      <p className="muted" style={{ marginBottom: 16 }}>Escolha uma nova senha para a sua conta.</p>
      <form className="card stack" onSubmit={submit} aria-label="Definir nova senha">
        <label className="field">
          Nova senha
          <input type="password" autoComplete="new-password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} />
          <span className="sub" style={{ fontWeight: 500 }}>Mínimo de 8 caracteres, com letras e números.</span>
        </label>
        <label className="field">
          Confirme a nova senha
          <input type="password" autoComplete="new-password" required value={confirma} onChange={(e) => setConfirma(e.target.value)} />
        </label>
        {erro && <p className="neg small" role="alert">{erro}</p>}
        <button type="submit" className="btn btn-p" disabled={busy || temSessao === null}>{busy ? "Salvando…" : "Salvar nova senha"}</button>
      </form>
    </>
  );
}
