import type { Session } from "@supabase/supabase-js"
import { useQueryClient } from "@tanstack/react-query"
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router"
import { LogoMark } from "@/components/shared/logo"
import { supabase } from "@/lib/supabase"

interface Auth { session: Session | null; loading: boolean }
const Context = createContext<Auth>({ session: null, loading: true })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<Auth>({ session: null, loading: true })
  const client = useQueryClient()
  const userId = useRef<string | null>(null)
  useEffect(() => {
    // Dispara também com a sessão salva, ao abrir o app.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null
      // Trocou de usuário ou saiu: nada do anterior pode ficar em memória.
      if (userId.current && userId.current !== next) client.clear()
      userId.current = next
      setAuth({ session, loading: false })
    })
    return () => data.subscription.unsubscribe()
  }, [client])
  return <Context value={auth}>{children}</Context>
}
export const useAuth = () => useContext(Context)

export const Splash = () => <div className="grid min-h-dvh place-items-center" role="status" aria-label="Carregando"><LogoMark className="size-12 animate-pulse" /></div>

export function PrivateRoute() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Splash />
  return session ? <Outlet /> : <Navigate to="/entrar" replace state={{ from: location.pathname }} />
}

export function PublicRoute() {
  const { session, loading } = useAuth()
  const from = (useLocation().state as { from?: string } | null)?.from
  if (loading) return <Splash />
  return session ? <Navigate to={from ?? "/"} replace /> : <Outlet />
}
