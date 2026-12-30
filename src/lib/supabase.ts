import { createClient } from "@supabase/supabase-js"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && key)

/** Sem as variáveis o app mostra a tela de configuração e este cliente nunca é usado. */
export const supabase = createClient(url || "http://nao-configurado.invalid", key || "nao-configurado")
