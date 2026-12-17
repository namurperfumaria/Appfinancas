/** Mensagens do Supabase Auth → português. */
export function traduzirErroAuth(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err);
  if (/invalid login credentials/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/email not confirmed/i.test(msg)) return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
  if (/user already registered/i.test(msg)) return "Já existe uma conta com esse e-mail. Entre ou recupere a senha.";
  if (/password should be at least|weak password|password is too weak/i.test(msg)) return "Senha fraca: use pelo menos 8 caracteres, misturando letras e números.";
  if (/rate limit|too many|security purposes/i.test(msg)) return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  if (/signups not allowed|otp_disabled/i.test(msg)) return "Não encontramos uma conta com esse e-mail.";
  if (/same.*password|different from the old/i.test(msg)) return "A nova senha precisa ser diferente da atual.";
  if (/auth session missing|session.*expired|jwt/i.test(msg)) return "O link expirou. Peça um novo.";
  if (/failed to fetch|network/i.test(msg)) return "Sem conexão com o servidor. Verifique sua internet.";
  return "Não foi possível concluir. Tente de novo em instantes.";
}
