"use client";

import Link from "next/link";
import { useState } from "react";
import { getDataMode } from "@/lib/supabase/config";
import { authRedirectUrl, requireSupabaseBrowserClient } from "@/lib/supabase/client";
import { traduzirErroAuth } from "@/lib/supabase/errors";
import { CloudNotConfigured } from "@/components/CloudNotConfigured";
import { VERSAO_TERMOS, validarSenha } from "@/lib/auth/validacao";

export default function CadastroPage() {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [aceite, setAceite] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [enviado, setEnviado] = useState(false);

  if (getDataMode() === "local") {
    return (
      <>
        <h1>Criar conta</h1>
        <p className="muted" style={{ marginBottom: 16 }}>Guarde seus dados na nuvem e acesse de qualquer dispositivo.</p>
        <CloudNotConfigured action="O cadastro" />
      </>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    const problema = !nome.trim()
      ? "Informe seu nome."
      : validarSenha(senha) ?? (senha !== confirma ? "As senhas não conferem." : !aceite ? "Para criar a conta, aceite os Termos de uso e a Política de privacidade." : null);
    if (problema) return setErro(problema);
    setBusy(true);
    try {
      const { data, error } = await requireSupabaseBrowserClient().auth.signUp({
        email: email.trim(),
        password: senha,
        options: {
          emailRedirectTo: authRedirectUrl("/"),
          // o gatilho criar_usuario_no_cadastro grava consentimento_termos_em = now() (hora do servidor)
          data: {
            nome: nome.trim(),
            aceite_termos: true,
            aceite_termos_em: new Date().toISOString(),
            versao_termos: VERSAO_TERMOS,
            aceite_marketing: marketing,
          },
        },
      });
      if (error) throw error;
      if (data.session) window.location.assign("/");
      else setEnviado(true);
    } catch (err) {
      setErro(traduzirErroAuth(err));
    } finally {
      setBusy(false);
    }
  };

  if (enviado) {
    return (
      <div className="card stack">
        <h1>Confirme seu e-mail</h1>
        <p className="muted">
          Enviamos um link de confirmação para <strong>{email}</strong>. Abra o e-mail e toque no link para ativar a conta. Confira também o spam.
        </p>
        <Link href="/entrar" className="btn btn-s">Voltar para o login</Link>
      </div>
    );
  }

  return (
    <>
      <h1>Criar conta</h1>
      <p className="muted" style={{ marginBottom: 16 }}>Grátis. Seus dados ficam protegidos e só você (e o consultor que você autorizar) pode vê-los.</p>
      <form className="card stack" onSubmit={submit} aria-label="Criar conta" noValidate>
        <label className="field">
          Nome
          <input autoComplete="name" required value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} />
        </label>
        <label className="field">
          E-mail
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" />
        </label>
        <label className="field">
          Senha
          <input type="password" autoComplete="new-password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} aria-describedby="senha-dica" />
          <span id="senha-dica" className="sub" style={{ fontWeight: 500 }}>Mínimo de 8 caracteres, com letras e números.</span>
        </label>
        <label className="field">
          Confirme a senha
          <input type="password" autoComplete="new-password" required value={confirma} onChange={(e) => setConfirma(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} required />
          <span>
            Li e aceito os <Link href="/termos" target="_blank">Termos de uso</Link> e a <Link href="/privacidade" target="_blank">Política de privacidade</Link>.
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
          <span>Quero receber dicas e novidades por e-mail (opcional, posso cancelar quando quiser).</span>
        </label>
        {erro && <p className="neg small" role="alert">{erro}</p>}
        <button type="submit" className="btn btn-p" disabled={busy}>{busy ? "Criando…" : "Criar conta"}</button>
        <div className="auth-links">
          <span className="muted">Já tem conta?</span>
          <Link href="/entrar">Entrar</Link>
        </div>
      </form>
    </>
  );
}
