import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BriefcaseBusiness, CalendarArrowDown, CalendarArrowUp, ChartColumn, CreditCard, HandCoins, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus,
  ReceiptText, Settings, SlidersHorizontal, Target, Wallet, type LucideIcon,
} from "lucide-react"
import { Suspense, useState } from "react"
import { NavLink, Outlet, useLocation } from "react-router"
import { Logo, LogoMark } from "@/components/shared/logo"
import { LoadingRows } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useAuth } from "@/features/auth/auth-context"
import { useCommitments, useProfile } from "@/hooks/queries"
import { today } from "@/lib/date"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"
import { EntryProvider, useEntry } from "./entry-context"

interface Item { to: string; label: string; icon: LucideIcon; badge?: "payable" | "receivable" | "invoice" | "debt" }
const NAV: Item[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/movimentacoes", label: "Movimentações", icon: ReceiptText },
  { to: "/contas", label: "Contas e carteiras", icon: Wallet },
  { to: "/cartoes", label: "Cartões de crédito", icon: CreditCard, badge: "invoice" },
  { to: "/pagar", label: "Contas a pagar", icon: CalendarArrowUp, badge: "payable" },
  { to: "/receber", label: "Contas a receber", icon: CalendarArrowDown, badge: "receivable" },
  { to: "/salario", label: "Salário", icon: BriefcaseBusiness },
  { to: "/planejamento", label: "Planejamento financeiro", icon: SlidersHorizontal },
  { to: "/metas", label: "Metas financeiras", icon: Target },
  { to: "/dividas", label: "Dívidas e empréstimos", icon: HandCoins, badge: "debt" },
  { to: "/relatorios", label: "Relatórios", icon: ChartColumn },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
]
const MOBILE = [{ ...NAV[0]!, label: "Início" }, { ...NAV[1]!, label: "Extrato" }, { ...NAV[3]!, label: "Cartões" }]

/** Quantidade de itens atrasados por módulo. */
function useOverdue() {
  const now = today()
  const counts: Record<string, number> = {}
  for (const c of useCommitments().data ?? []) if (c.due_date < now) counts[c.type] = (counts[c.type] ?? 0) + 1
  return counts
}

function Navigation({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const overdue = useOverdue()
  return (
    <nav aria-label="Principal" className="flex flex-col gap-0.5">
      {NAV.map(({ to, label, icon: Icon, badge }) => {
        const count = badge ? overdue[badge] : 0
        const link = (
          <NavLink key={to} to={to} end={to === "/"} onClick={onNavigate} aria-label={count ? `${label}, ${count} em atraso` : label}
            className={({ isActive }) => cn(
              "relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors outline-none hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0",
              collapsed && "justify-center px-0",
              isActive && "bg-accent font-medium text-foreground before:absolute before:inset-y-2 before:-left-3 before:w-0.5 before:rounded-full before:bg-primary [&_svg]:text-primary-strong",
            )}>
            <Icon aria-hidden />
            {!collapsed && <span className="truncate">{label}</span>}
            {!!count && (collapsed ? <span className="absolute top-1.5 right-2 size-1.5 rounded-full bg-destructive" />
              : <span className="ml-auto rounded bg-destructive/15 px-1.5 text-[11px] font-medium text-danger tabular-nums">{count}</span>)}
          </NavLink>
        )
        return collapsed ? <Tooltip key={to}><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right">{label}</TooltipContent></Tooltip> : link
      })}
    </nav>
  )
}

function UserBlock({ collapsed }: { collapsed?: boolean }) {
  const { session } = useAuth()
  const { data: profile } = useProfile()
  const email = session?.user.email ?? ""
  const name = profile?.full_name || email.split("@")[0] || "Usuário"
  const signOut = <Button variant="ghost" size="icon-sm" aria-label="Sair" title="Sair" onClick={() => void supabase.auth.signOut({ scope: "local" })}><LogOut /></Button>
  if (collapsed) return <div className="flex justify-center border-t pt-3">{signOut}</div>
  return (
    <div className="flex items-center gap-2.5 border-t pt-3">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary-strong uppercase">{name.slice(0, 2)}</span>
      <div className="min-w-0 flex-1 leading-tight"><p className="truncate text-sm font-medium">{name}</p><p className="truncate text-xs text-muted-foreground">{email}</p></div>
      {signOut}
    </div>
  )
}

function NewEntryMenu({ children, side }: { children: React.ReactNode; side: "right" | "top" }) {
  const entry = useEntry()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={side === "top" ? "center" : "start"} className="w-52">
        <DropdownMenuItem onSelect={() => entry.transaction({ kind: "expense" })}><ArrowUpRight /> Despesa</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => entry.transaction({ kind: "income" })}><ArrowDownLeft /> Receita</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => entry.salary()}><BriefcaseBusiness /> Salário</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => entry.purchase()}><CreditCard /> Compra no cartão</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => entry.invoiceTotal()}><ReceiptText /> Valor da fatura</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => entry.transfer()}><ArrowLeftRight /> Transferência</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const COLLAPSED = "meusaldo:menu-recolhido"

function Shell() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED) === "1")
  const [menu, setMenu] = useState(false)
  const { pathname } = useLocation()
  const toggle = () => setCollapsed((c) => { localStorage.setItem(COLLAPSED, c ? "0" : "1"); return !c })
  return (
    <div className="min-h-dvh md:flex">
      <a href="#conteudo" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Pular para o conteúdo</a>
      <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col gap-4 border-r bg-sidebar px-3 py-4 transition-[width] duration-200 md:flex", collapsed ? "w-16" : "w-64")}>
        <div className={cn("flex items-center px-1", collapsed ? "flex-col gap-3" : "justify-between")}>
          {collapsed ? <LogoMark /> : <Logo />}
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={collapsed ? "Expandir menu" : "Recolher menu"} aria-expanded={!collapsed} onClick={toggle}>{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</Button>
        </div>
        <NewEntryMenu side="right"><Button className={cn(collapsed && "px-0")} aria-label="Novo lançamento"><Plus />{!collapsed && "Novo lançamento"}</Button></NewEntryMenu>
        <div className="-mx-3 flex-1 overflow-y-auto px-3"><Navigation collapsed={collapsed} /></div>
        <UserBlock collapsed={collapsed} />
      </aside>

      <main id="conteudo" className="min-w-0 flex-1 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-28 md:px-8 md:py-7">
        <div className="mx-auto max-w-6xl"><Suspense fallback={<LoadingRows rows={6} />}><div key={pathname.split("/")[1]} className="animate-in duration-200 fade-in"><Outlet /></div></Suspense></div>
      </main>

      <nav aria-label="Navegação rápida" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-center border-t bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden">
        {MOBILE.slice(0, 2).map((item) => <MobileLink key={item.to} {...item} />)}
        <NewEntryMenu side="top"><Button size="icon-lg" className="mx-auto rounded-full" aria-label="Novo lançamento"><Plus /></Button></NewEntryMenu>
        <MobileLink {...MOBILE[2]!} />
        <button type="button" onClick={() => setMenu(true)} className="flex h-15 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground"><Menu className="size-5" />Menu</button>
      </nav>
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="left" aria-describedby={undefined} className="w-72 gap-4 bg-sidebar p-4">
          <SheetHeader className="p-0"><SheetTitle><Logo /><span className="sr-only">Menu</span></SheetTitle></SheetHeader>
          <div className="flex-1 overflow-y-auto pl-3"><Navigation onNavigate={() => setMenu(false)} /></div>
          <UserBlock />
        </SheetContent>
      </Sheet>
    </div>
  )
}

const MobileLink = ({ to, label, icon: Icon }: Item) => (
  <NavLink to={to} end={to === "/"} className={({ isActive }) => cn("flex h-15 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground", isActive && "font-medium text-primary-strong")}><Icon className="size-5" />{label}</NavLink>
)

export const AppLayout = () => <EntryProvider><Shell /></EntryProvider>
