import { ChevronRight, CreditCard as CardIcon } from "lucide-react"
import { Link } from "react-router"
import { useEntry } from "@/components/layout/entry-context"
import { useModal } from "@/components/shared/form"
import { EmptyState, InvoicePill, Loaded, Meter, Money, PageHeader, Panel, Pill, Stat, StatStrip } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { useCards, useInvoices } from "@/hooks/queries"
import { formatDayMonth } from "@/lib/date"
import { CARD_BRANDS } from "@/lib/labels"
import { sumBy } from "@/lib/money"
import type { CreditCard, Invoice } from "@/types/domain"
import { CardModal } from "./card-modal"

/** A fatura que pede atenção agora: a mais antiga com valor em aberto. */
export const currentInvoice = (invoices: Invoice[]) => invoices.find((i) => i.remaining > 0)
export const limitTone = (c: CreditCard) => { const p = c.credit_limit ? c.used / c.credit_limit : 0; return p >= 0.9 ? "red" : p >= 0.7 ? "amber" : "green" }

export default function CardsPage() {
  const cards = useCards(), invoices = useInvoices(), modal = useModal(), entry = useEntry()
  const list = [...(cards.data ?? [])].sort((a, b) => Number(b.is_active) - Number(a.is_active))
  const active = list.filter((c) => c.is_active)
  return (
    <>
      <PageHeader title="Cartões de crédito" description="Limites, faturas e parcelas futuras.">
        <Button variant="outline" onClick={() => modal.show()}>Novo cartão</Button>
        {active.length > 0 && <><Button variant="outline" onClick={() => entry.invoiceTotal()}>Valor da fatura</Button><Button onClick={() => entry.purchase()}>Registrar compra</Button></>}
      </PageHeader>
      <Loaded queries={[cards, invoices]}>{() => list.length === 0 ? (
        <Panel><EmptyState icon={CardIcon} title="Cadastre seu primeiro cartão" description="Com os dias de fechamento e vencimento, cada compra e parcela cai na fatura certa."><Button onClick={() => modal.show()}>Novo cartão</Button></EmptyState></Panel>
      ) : (
        <>
          <StatStrip className="mb-4 grid-cols-2 lg:grid-cols-3">
            <Stat label="Limite disponível" value={sumBy(active, (c) => c.available)} hint={<>de <Money value={sumBy(active, (c) => c.credit_limit)} /></>} />
            <Stat label="Total comprometido" value={sumBy(list, (c) => c.used)} hint="Faturas e parcelas futuras" />
            <Stat className="max-lg:col-span-2" label="Faturas em atraso" value={sumBy(invoices.data!.filter((i) => i.status === "overdue"), (i) => i.remaining)} tone={invoices.data!.some((i) => i.status === "overdue") ? "expense" : undefined} />
          </StatStrip>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">{list.map((c) => {
            const invoice = currentInvoice(invoices.data!.filter((i) => i.card_id === c.id))
            return (
              <li key={c.id}><Link to={`/cartoes/${c.id}`} className="group relative block overflow-hidden rounded-xl border bg-card p-4 pl-5 transition-colors outline-none hover:border-muted-foreground/40 focus-visible:ring-2 focus-visible:ring-ring">
                <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: c.color }} />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="flex items-center gap-2 font-medium"><span className="truncate">{c.name}</span>{!c.is_active && <Pill>Inativo</Pill>}</p>
                    <p className="text-xs text-muted-foreground">{CARD_BRANDS[c.brand]} · fecha dia {c.closing_day}, vence dia {c.due_day}</p></div>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </div>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <div><p className="text-xs text-muted-foreground">{invoice ? `Fatura de ${formatDayMonth(invoice.due_date)}` : "Sem fatura em aberto"}</p><Money value={invoice?.remaining ?? 0} className="text-lg font-semibold tracking-tight" /></div>
                  {invoice && <InvoicePill status={invoice.status} />}
                </div>
                <Meter className="mt-3" label={`Limite usado de ${c.name}`} value={c.used} max={c.credit_limit} tone={limitTone(c)} />
                <p className="mt-1.5 flex justify-between text-xs text-muted-foreground"><span><Money value={c.used} /> usado</span><span><Money value={c.available} tone={c.available < 0 ? "expense" : "plain"} /> disponível</span></p>
              </Link></li>)
          })}</ul>
        </>
      )}</Loaded>
      <CardModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} />
    </>
  )
}
