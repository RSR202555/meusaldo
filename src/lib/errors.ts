const CODES: Record<string, string> = {
  "23505": "Já existe um registro com esses dados.",
  "23503": "Este registro está vinculado a outros e não pode ser alterado assim. Desative-o ou remova os vínculos antes.",
  "23514": "Algum valor informado não é permitido. Revise os campos.",
  "42501": "Você não tem permissão para esta operação.",
  PGRST301: "Sua sessão expirou. Entre novamente.",
  "42P01": "O banco ainda não foi preparado. Aplique as migrations do Supabase.",
  PGRST205: "O banco ainda não foi preparado. Aplique as migrations do Supabase.",
  PGRST202: "O banco está desatualizado. Aplique as migrations do Supabase.",
}
const AUTH: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos. Se é seu primeiro acesso, clique em Criar conta, logo abaixo.",
  email_not_confirmed: "Confirme seu e-mail pelo link que enviamos antes de entrar.",
  user_already_exists: "Já existe uma conta com este e-mail.",
  email_exists: "Já existe uma conta com este e-mail.",
  weak_password: "Escolha uma senha mais forte.",
  same_password: "A nova senha precisa ser diferente da atual.",
  over_email_send_rate_limit: "Muitos e-mails enviados. Aguarde alguns minutos.",
  over_request_rate_limit: "Muitas tentativas. Aguarde alguns minutos.",
  signup_disabled: "O cadastro de novos usuários está desativado.",
  email_address_invalid: "Informe um e-mail válido.",
}

export function errorMessage(error: unknown): string {
  const e = (error ?? {}) as { code?: string; message?: string }
  // P0001 = mensagens escritas por nós, em português, nas funções do banco.
  if (e.code === "P0001" && e.message) return e.message
  if (e.code && CODES[e.code]) return CODES[e.code]!
  if (e.code && AUTH[e.code]) return AUTH[e.code]!
  if (e.message && /fetch|network/i.test(e.message)) return "Sem conexão com o servidor. Verifique sua internet."
  return "Não foi possível concluir. Tente novamente."
}
