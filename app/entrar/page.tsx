"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getDataMode, safeNextPath } from "@/lib/supabase/config";
import { authRedirectUrl, requireSupabaseBrowserClient } from "@/lib/supabase/client";
import { resetRepositories } from "@/lib/repositories";
import { CloudNotConfigured } from "@/components/CloudNotConfigured";
import { traduzirErroAuth } from "@/lib/supabase/errors";

type Metodo = "senha" | "link";

export default function EntrarPage() {
  const [metodo, setMetodo] = useState<Metodo>("senha");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [proximo, setProximo] = useState("/");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setProximo(safeNextPath(params.get("proximo")));
    if (params.get("erro") === "link") setAviso("O link expirou ou já foi usado. Peça um novo.");
    if (params.get("senha") === "alterada") setAviso("Senha alterada. Entre com a nova senha.");
  }, []);

  if (getDataMode() === "local") {
    return (
      <>
        <h1>Entrar</h1>
        <p className="muted" style={{ marginBottom: 16 }}>Acesse sua conta do No Centavo.</p>
        <CloudNotConfigured action="O login" />
      </>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    setBusy(true);
    try {
      const supabase = requireSupabaseBrowserClient();
      if (metodo === "senha") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
        if (error) throw error;
        resetRepositories();
        window.location.assign(proximo); // recarrega para o proxy enxergar a sessão nova
      } else {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false, emailRedirectTo: authRedirectUrl(proximo) },
        });
        if (error) throw error;
        setEnviado(true);
      }
    } catch (err) {
      setErro(traduzirErroAuth(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1>Entrar</h1>
      <p className="muted" style={{ marginBottom: 16 }}>Acesse sua conta para ver seus gastos em qualquer dispositivo.</p>
      {aviso && <div className="alert at" role="status" style={{ marginBottom: 16 }}><div style={{ gridColumn: "1 / -1" }}>{aviso}</div></div>}
      <form className="card stack" onSubmit={submit} aria-label="Entrar">
        <div className="seg" role="group" aria-label="Forma de entrar">
          <button type="button" aria-pressed={metodo === "senha"} onClick={() => { setMetodo("senha"); setEnviado(false); }}>E-mail e senha</button>
          <button type="button" aria-pressed={metodo === "link"} onClick={() => { setMetodo("link"); setEnviado(false); }}>Link mágico</button>
        </div>
        <label className="field">
          E-mail
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" />
        </label>
        {metodo === "senha" ? (
          <label className="field">
            Senha
            <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
        ) : (
          <p className="sub">Enviamos um link de acesso para o seu e-mail. Ele vale por 1 hora e só funciona uma vez.</p>
        )}
        {erro && <p className="neg small" role="alert">{erro}</p>}
        {enviado && (
          <p className="pos small" role="status">Se houver uma conta com esse e-mail, o link de acesso chega em instantes. Confira também o spam.</p>
        )}
        <button type="submit" className="btn btn-p" disabled={busy}>
          {busy ? "Aguarde…" : metodo === "senha" ? "Entrar" : "Enviar link de acesso"}
        </button>
        <div className="auth-links">
          <Link href="/recuperar-senha">Esqueci minha senha</Link>
          <Link href="/cadastro">Criar conta</Link>
        </div>
      </form>
    </>
  );
}
