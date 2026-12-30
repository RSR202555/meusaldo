import type { UseQueryResult } from "@tanstack/react-query"
import { AlertTriangle, ChevronLeft, ChevronRight, MoreHorizontal, RotateCcw, type LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/errors"
import { formatMoney } from "@/lib/money"
import { cn } from "@/lib/utils"

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}

export function Panel({ title, hint, action, className, bodyClassName, children }: {
  title?: string; hint?: ReactNode; action?: ReactNode; className?: string; bodyClassName?: string; children: ReactNode
}) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-card", className)}>
      {title && (
        <div className="flex min-h-12 items-center justify-between gap-3 px-4 pt-3">
          <div className="min-w-0">
            <h2 className="text-sm font-medium">{title}</h2>
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  )
}

export function Money({ value, tone = "plain", signed, className }: { value: number; tone?: "plain" | "auto" | "income" | "expense" | "muted"; signed?: boolean; className?: string }) {
  const color = tone === "income" || (tone === "auto" && value > 0) ? "text-primary-strong"
    : tone === "expense" || (tone === "auto" && value < 0) ? "text-danger" : tone === "muted" ? "text-muted-foreground" : ""
  return <span className={cn("whitespace-nowrap tabular-nums", color, className)}>{signed && value > 0 ? "+" : ""}{formatMoney(value)}</span>
}

/** Faixa de indicadores: um único painel dividido, em vez de vários cards soltos. */
export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border", className)}>{children}</div>
}
export function Stat({ label, value, tone, hint, className }: { label: string; value: number | string; tone?: "auto" | "income" | "expense"; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 bg-card px-4 py-3", className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-lg font-semibold tracking-tight">{typeof value === "number" ? <Money value={value} tone={tone} /> : value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

const TONES = {
  green: "border-primary/30 bg-primary/10 text-primary-strong",
  red: "border-destructive/35 bg-destructive/10 text-danger",
  amber: "border-warning/35 bg-warning/10 text-warning",
  neutral: "border-border bg-accent text-muted-foreground",
}
export type Tone = keyof typeof TONES
export const Pill = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cn("inline-flex h-5 shrink-0 items-center rounded-md border px-1.5 text-[11px] font-medium whitespace-nowrap", TONES[tone])}>{children}</span>
)

const STATUS: Record<string, [string, Tone]> = {
  pending: ["Pendente", "amber"], paid: ["Pago", "green"], received: ["Recebido", "green"], overdue: ["Atrasado", "red"], cancelled: ["Cancelado", "neutral"],
}
const INVOICE_STATUS: Record<string, [string, Tone]> = {
  open: ["Aberta", "neutral"], closed: ["Fechada", "amber"], pending: ["Pendente de pagamento", "amber"], paid: ["Paga", "green"], overdue: ["Atrasada", "red"],
}
export const StatusPill = ({ status }: { status: string }) => { const [label, tone] = STATUS[status] ?? [status, "neutral"]; return <Pill tone={tone}>{label}</Pill> }
export const InvoicePill = ({ status }: { status: string }) => { const [label, tone] = INVOICE_STATUS[status] ?? [status, "neutral"]; return <Pill tone={tone}>{label}</Pill> }

export function Meter({ value, max, tone = "green", color, label, className }: { value: number; max: number; tone?: "green" | "amber" | "red"; color?: string; label: string; className?: string }) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} className={cn("h-1.5 overflow-hidden rounded-full bg-border", className)}>
      <div
        className={cn("h-full rounded-full transition-[width] duration-500", tone === "green" && "bg-primary", tone === "amber" && "bg-warning", tone === "red" && "bg-destructive")}
        style={{ width: `${percent}%`, ...(color ? { backgroundColor: color } : {}) }}
      />
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, children }: { icon: LucideIcon; title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
      <Icon className="mb-3 size-6 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}

export function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-4 py-10 text-center">
      <AlertTriangle className="mb-3 size-6 text-danger" aria-hidden />
      <p className="text-sm">{errorMessage(error)}</p>
      <Button variant="outline" size="sm" className="mt-4" onClick={retry}><RotateCcw /> Tentar de novo</Button>
    </div>
  )
}

export const LoadingRows = ({ rows = 4 }: { rows?: number }) => (
  <div className="space-y-2" aria-busy aria-label="Carregando">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-11 w-full" />)}</div>
)

/** Mostra carregando/erro uma única vez para as consultas de uma tela. */
export function Loaded({ queries, rows, children }: { queries: UseQueryResult<unknown>[]; rows?: number; children: () => ReactNode }) {
  const failed = queries.find((q) => q.isError && q.data === undefined)
  if (failed) return <ErrorState error={failed.error} retry={() => queries.forEach((q) => q.isError && void q.refetch())} />
  if (queries.some((q) => q.data === undefined)) return <LoadingRows rows={rows} />
  return children()
}

export interface RowAction { label: string; icon: LucideIcon; onSelect: () => void; danger?: boolean; hidden?: boolean }
export function RowMenu({ label, actions }: { label: string; actions: RowAction[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Ações de ${label}`} onClick={(e) => e.stopPropagation()}><MoreHorizontal /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {actions.filter((a) => !a.hidden).map(({ label: text, icon: Icon, onSelect, danger }) => (
          <DropdownMenuItem key={text} onSelect={onSelect} variant={danger ? "destructive" : "default"}><Icon /> {text}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Pagination({ page, pageSize, count, onPage }: { page: number; pageSize: number; count: number; onPage: (page: number) => void }) {
  if (count <= pageSize) return null
  return (
    <div className="flex items-center justify-between gap-3 border-t px-4 py-2 text-xs text-muted-foreground">
      <span className="tabular-nums">{page * pageSize + 1}–{Math.min(count, (page + 1) * pageSize)} de {count}</span>
      <div className="flex gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="Página anterior" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Próxima página" disabled={(page + 1) * pageSize >= count} onClick={() => onPage(page + 1)}><ChevronRight /></Button>
      </div>
    </div>
  )
}

export function Stepper({ label, onPrevious, onNext, previousDisabled, nextDisabled, unit = "mês" }: {
  label: string; onPrevious: () => void; onNext: () => void; previousDisabled?: boolean; nextDisabled?: boolean; unit?: string
}) {
  return (
    <div className="flex h-9 items-center rounded-md border bg-panel">
      <Button variant="ghost" size="icon-sm" aria-label={`Anterior: ${unit}`} disabled={previousDisabled} onClick={onPrevious}><ChevronLeft /></Button>
      <span className="min-w-32 px-1 text-center text-sm font-medium tabular-nums" aria-live="polite">{label}</span>
      <Button variant="ghost" size="icon-sm" aria-label={`Próximo: ${unit}`} disabled={nextDisabled} onClick={onNext}><ChevronRight /></Button>
    </div>
  )
}
