"use client";

import Link from "next/link";
import { useState } from "react";
import { getDataMode } from "@/lib/supabase/config";
import { authRedirectUrl, requireSupabaseBrowserClient } from "@/lib/supabase/client";
import { traduzirErroAuth } from "@/lib/supabase/errors";
import { CloudNotConfigured } from "@/components/CloudNotConfigured";

export default function RecuperarSenhaPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [enviado, setEnviado] = useState(false);

  if (getDataMode() === "local") {
    return (
      <>
        <h1>Recuperar senha</h1>
        <p className="muted" style={{ marginBottom: 16 }}>Receba um link para criar uma nova senha.</p>
        <CloudNotConfigured action="A recuperação de senha" />
      </>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    setBusy(true);
    try {
      const { error } = await requireSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: authRedirectUrl("/redefinir-senha"),
      });
      if (error) throw error;
      setEnviado(true);
    } catch (err) {
      setErro(traduzirErroAuth(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1>Recuperar senha</h1>
      <p className="muted" style={{ marginBottom: 16 }}>Informe o e-mail da conta. Enviaremos um link para você criar uma nova senha.</p>
      <form className="card stack" onSubmit={submit} aria-label="Recuperar senha">
        <label className="field">
          E-mail
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" />
        </label>
        {erro && <p className="neg small" role="alert">{erro}</p>}
        {enviado && <p className="pos small" role="status">Se houver uma conta com esse e-mail, o link chega em instantes. Ele vale por 1 hora.</p>}
        <button type="submit" className="btn btn-p" disabled={busy}>{busy ? "Enviando…" : "Enviar link"}</button>
        <div className="auth-links">
          <Link href="/entrar">Voltar para o login</Link>
        </div>
      </form>
    </>
  );
}
