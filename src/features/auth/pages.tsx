import { useMutation } from "@tanstack/react-query"
import { MailCheck } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link, useNavigate } from "react-router"
import { toast } from "sonner"
import * as z from "zod"
import { Form, TextField, zod } from "@/components/shared/form"
import { Logo } from "@/components/shared/logo"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/errors"
import { supabase } from "@/lib/supabase"
import { Splash, useAuth } from "./auth-context"

const email = z.email("Informe um e-mail válido")
const password = z.string().min(8, "Use pelo menos 8 caracteres").max(72, "Use no máximo 72 caracteres")
const link = "text-foreground underline decoration-border underline-offset-4 hover:decoration-primary"

export function AuthShell({ title, description, children, footer }: { title: string; description?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(26rem,34rem)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r bg-sidebar p-10 lg:flex">
        <Logo />
        {/* A curva do logotipo ampliada: o saldo que cai e se recupera. */}
        <svg viewBox="0 0 600 240" aria-hidden className="absolute inset-x-0 top-1/2 w-full -translate-y-1/2">
          {[60, 120, 180].map((y) => <line key={y} x1="0" x2="600" y1={y} y2={y} stroke="var(--border)" strokeDasharray="2 6" />)}
          <path d="M0 150C60 150 80 60 140 60S220 185 290 185 380 90 440 80 540 40 600 30" fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="440" cy="80" r="6" fill="var(--primary)" stroke="var(--sidebar)" strokeWidth="3" />
        </svg>
        <p className="max-w-md text-3xl leading-tight font-semibold tracking-tight text-balance">Sua vida financeira sob controle.</p>
      </aside>
      <main className="flex flex-col justify-center px-6 py-10 sm:px-14">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-10 lg:hidden"><Logo /></div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
          <div className="mt-7">{children}</div>
          {footer && <p className="mt-6 text-sm text-muted-foreground">{footer}</p>}
        </div>
      </main>
    </div>
  )
}

const useAuthAction = <T,>(fn: (values: T) => Promise<{ error: unknown }>) =>
  useMutation({ mutationFn: async (values: T) => { const { error } = await fn(values); if (error) throw error }, onError: (e) => toast.error(errorMessage(e)) })

const loginSchema = z.object({ email, password: z.string().min(1, "Informe sua senha") })
export function LoginPage() {
  const login = useAuthAction((v: z.infer<typeof loginSchema>) => supabase.auth.signInWithPassword(v))
  return (
    <AuthShell title="Entrar" description="Acesse suas finanças." footer={<>Ainda não tem conta? <Link className={link} to="/cadastro">Criar conta</Link></>}>
      <Form schema={loginSchema} defaults={{ email: "", password: "" }} submitLabel="Entrar" onSubmit={login.mutateAsync}>
        <TextField name="email" type="email" label="E-mail" autoComplete="email" autoFocus />
        <TextField name="password" type="password" label="Senha" autoComplete="current-password" />
        <Link to="/recuperar-senha" className={`${link} -mt-1 justify-self-end text-xs`}>Esqueci minha senha</Link>
      </Form>
    </AuthShell>
  )
}

const Sent = ({ children }: { children: ReactNode }) => (
  <div className="rounded-xl border bg-card p-4 text-sm"><MailCheck className="mb-2 size-5 text-primary-strong" />{children}</div>
)

const signupSchema = z.object({ name: zod.text("Informe seu nome", 120), email, password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não são iguais" })
export function SignupPage() {
  const [sentTo, setSentTo] = useState<string>()
  const signup = useAuthAction(async (v: z.infer<typeof signupSchema>) => {
    const { data, error } = await supabase.auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.name }, emailRedirectTo: window.location.origin } })
    if (!error && !data.session) setSentTo(v.email)
    return { error }
  })
  return (
    <AuthShell title="Criar conta" description="Comece com suas contas e categorias já organizadas." footer={<>Já tem conta? <Link className={link} to="/entrar">Entrar</Link></>}>
      {sentTo ? <Sent>Enviamos um link de confirmação para <strong>{sentTo}</strong>. Abra-o para ativar sua conta.</Sent> : (
        <Form schema={signupSchema} defaults={{ name: "", email: "", password: "", confirm: "" }} submitLabel="Criar conta" onSubmit={signup.mutateAsync}>
          <TextField name="name" label="Nome" autoComplete="name" autoFocus />
          <TextField name="email" type="email" label="E-mail" autoComplete="email" />
          <TextField name="password" type="password" label="Senha" hint="Pelo menos 8 caracteres." autoComplete="new-password" />
          <TextField name="confirm" type="password" label="Repita a senha" autoComplete="new-password" />
        </Form>
      )}
    </AuthShell>
  )
}

const forgotSchema = z.object({ email })
export function ForgotPage() {
  const [sent, setSent] = useState(false)
  const forgot = useAuthAction(async (v: z.infer<typeof forgotSchema>) => {
    const { error } = await supabase.auth.resetPasswordForEmail(v.email, { redirectTo: `${window.location.origin}/redefinir-senha` })
    if (!error) setSent(true)
    return { error }
  })
  return (
    <AuthShell title="Recuperar senha" description="Enviaremos um link para você criar uma nova senha." footer={<Link className={link} to="/entrar">Voltar para o login</Link>}>
      {sent ? <Sent>Se houver uma conta com este e-mail, o link chegará em instantes.</Sent> : (
        <Form schema={forgotSchema} defaults={{ email: "" }} submitLabel="Enviar link" onSubmit={forgot.mutateAsync}>
          <TextField name="email" type="email" label="E-mail" autoComplete="email" autoFocus />
        </Form>
      )}
    </AuthShell>
  )
}

export const newPasswordSchema = z.object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não são iguais" })
export function ResetPage() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const reset = useAuthAction((v: z.infer<typeof newPasswordSchema>) => supabase.auth.updateUser({ password: v.password }))
  if (loading) return <Splash />
  if (!session) return (
    <AuthShell title="Link inválido ou expirado" description="Peça um novo link para redefinir sua senha.">
      <Button asChild className="w-full"><Link to="/recuperar-senha">Pedir novo link</Link></Button>
    </AuthShell>
  )
  return (
    <AuthShell title="Nova senha">
      <Form schema={newPasswordSchema} defaults={{ password: "", confirm: "" }} submitLabel="Salvar nova senha"
        onSubmit={async (v) => { await reset.mutateAsync(v); toast.success("Senha atualizada"); void navigate("/", { replace: true }) }}>
        <TextField name="password" type="password" label="Nova senha" hint="Pelo menos 8 caracteres." autoComplete="new-password" autoFocus />
        <TextField name="confirm" type="password" label="Repita a nova senha" autoComplete="new-password" />
      </Form>
    </AuthShell>
  )
}

export function SetupPage() {
  return (
    <AuthShell title="Falta conectar o Supabase" description="O app precisa do endereço e da chave pública do seu projeto.">
      <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground marker:text-foreground">
        <li>Copie <code className="text-foreground">.env.example</code> para <code className="text-foreground">.env.local</code>.</li>
        <li>Preencha <code className="text-foreground">VITE_SUPABASE_URL</code> e <code className="text-foreground">VITE_SUPABASE_ANON_KEY</code>.</li>
        <li>Aplique os arquivos de <code className="text-foreground">supabase/migrations</code> no projeto.</li>
        <li>Reinicie o servidor.</li>
      </ol>
      <p className="mt-4 text-sm text-muted-foreground">O passo a passo completo está no README.</p>
    </AuthShell>
  )
}
