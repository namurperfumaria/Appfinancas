/** Versão dos termos/privacidade aceitos no cadastro (vai nos metadados do usuário). */
export const VERSAO_TERMOS = "rascunho-2026-12";

/** Política mínima de senha (o Supabase Auth deve ter a mesma configuração: 8+ caracteres, letras e dígitos). */
export function validarSenha(senha: string): string | null {
  if (senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return "Use letras e números na senha.";
  return null;
}
