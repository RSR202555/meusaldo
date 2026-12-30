import { ArrowLeft, Check, CreditCard as CardIcon, Pencil, ReceiptText, Trash2 } from "lucide-react"
import { useState } from "react"
import { Link, useParams } from "react-router"
import { useEntry } from "@/components/layout/entry-context"
import { MonthlyBars } from "@/components/shared/charts"
import { useConfirm } from "@/components/shared/confirm"
import { Segmented, useModal } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { EmptyState, InvoicePill, Loaded, Meter, Money, Panel, Pill, RowMenu, Stat, StatStrip, StatusPill, Stepper } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { byId, rpc, run, useAccounts, useAction, useCards, useCategories, useInstallments, useInvoicePayments, useInvoices, usePurchases } from "@/hooks/queries"
import { formatDate, formatMonth, startOfMonth, today } from "@/lib/date"
import { CARD_BRANDS } from "@/lib/labels"
import { formatMoney, sumBy } from "@/lib/money"
import { supabase } from "@/lib/supabase"
import type { CardInstallment, CardPurchase, CreditCard, Invoice } from "@/types/domain"
import { CardModal } from "./card-modal"
import { currentInvoice, limitTone } from "./cards-page"

function usePurchaseActions(invoices: Invoice[]) {
  const entry = useEntry(), confirm = useConfirm()
  const remove = useAction((id: string) => rpc("delete_card_purchase", { p_id: id }), "Lançamento excluído")
  return (p: CardPurchase) => p.invoice_id ? [
    // Aqui a data guardada é sempre a do vencimento da fatura.
    { label: "Alterar valor da fatura", icon: Pencil, onSelect: () => entry.invoiceTotal({ cardId: p.card_id, month: p.purchase_date, total: invoices.find((i) => i.id === p.invoice_id)?.total, categoryId: p.category_id }) },
    { label: "Remover valor", icon: Trash2, danger: true, onSelect: () => void confirm({ title: "Remover o valor da fatura?", danger: true, confirm: "Remover",
      description: `${formatMoney(p.amount)} saem da fatura e o limite é liberado. As compras detalhadas continuam.` }).then((ok) => { if (ok) remove.mutate(p.id) }) },
  ] : [
    { label: "Editar compra", icon: Pencil, onSelect: () => entry.purchase({ edit: p }) },
    { label: "Excluir compra", icon: Trash2, danger: true, onSelect: () => void confirm({ title: "Excluir compra?", danger: true, confirm: "Excluir",
      description: `"${p.description}" e ${p.installments_count > 1 ? `suas ${p.installments_count} parcelas` : "sua parcela"} saem das faturas e o limite é liberado.` }).then((ok) => { if (ok) remove.mutate(p.id) }) },
  ]
}

function Invoices({ card, invoices, installments, purchases }: { card: CreditCard; invoices: Invoice[]; installments: CardInstallment[]; purchases: CardPurchase[] }) {
  const entry = useEntry(), confirm = useConfirm(), actions = usePurchaseActions(invoices)
  const categories = byId(useCategories().data), accounts = byId(useAccounts().data), purchaseMap = byId(purchases)
  const [selected, setSelected] = useState<string>()
  const list = invoices.filter((i) => i.total > 0 || i.paid > 0)
  const invoice = list.find((i) => i.id === selected) ?? currentInvoice(list) ?? list.at(-1)
  const payments = useInvoicePayments(invoice?.id)
  const refund = useAction((id: string) => run(supabase.from("invoice_payments").delete().eq("id", id)), "Pagamento estornado")
  if (!invoice) return <Panel><EmptyState icon={ReceiptText} title="Nenhuma fatura ainda" description="Informe o valor total ou registre compra por compra.">{card.is_active && <Button onClick={() => entry.invoiceTotal({ cardId: card.id })}>Informar valor da fatura</Button>}</EmptyState></Panel>
  const index = list.indexOf(invoice)
  const items = installments.filter((i) => i.invoice_id === invoice.id)
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Stepper unit="fatura" label={formatMonth(invoice.due_date)} previousDisabled={index === 0} nextDisabled={index === list.length - 1} onPrevious={() => setSelected(list[index - 1]!.id)} onNext={() => setSelected(list[index + 1]!.id)} />
        <div className="flex items-center gap-3"><InvoicePill status={invoice.status} />
          <Button variant="outline" onClick={() => entry.invoiceTotal({ cardId: card.id, month: invoice.due_date, total: invoice.total, categoryId: purchases.find((p) => p.invoice_id === invoice.id)?.category_id })}><Pencil /> Alterar valor</Button>
          {invoice.remaining > 0 && <Button onClick={() => entry.pay({ type: "invoice", id: invoice.id, amount: invoice.remaining, description: `Fatura ${invoice.card_name} com vencimento em ${formatDate(invoice.due_date)}` })}><Check /> Pagar fatura</Button>}</div>
      </div>
      <StatStrip className="mb-4 grid-cols-2 lg:grid-cols-4">
        <Stat label="Valor total" value={invoice.total} /><Stat label="Em aberto" value={invoice.remaining} hint={invoice.paid > 0 ? <><Money value={invoice.paid} /> pago</> : undefined} />
        <Stat label="Fechamento" value={formatDate(invoice.closing_date)} /><Stat label="Vencimento" value={formatDate(invoice.due_date)} />
      </StatStrip>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_20rem]">
        <Panel title="Compras e parcelas" hint={`${items.length} ${items.length === 1 ? "item" : "itens"}`} bodyClassName="p-0 pt-2"><ul className="divide-y border-t">{items.map((i) => {
          const category = categories.get(i.category_id ?? ""), purchase = purchaseMap.get(i.purchase_id)
          return (
            <li key={i.id} className="flex items-center gap-3 px-4 py-2.5"><EntityIcon icon={category?.icon ?? "tag"} color={category?.color ?? "#94A39A"} />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{i.description}</p><p className="truncate text-xs text-muted-foreground">{purchase?.invoice_id ? "Informado direto" : formatDate(i.purchase_date)}{category && ` · ${category.name}`}{i.total > 1 && ` · parcela ${i.number} de ${i.total}`}</p></div>
              <Money value={i.amount} className="text-sm font-medium" />{purchase && <RowMenu label={i.description} actions={actions(purchase)} />}
            </li>)
        })}</ul></Panel>
        <Panel title="Pagamentos" bodyClassName="p-0 pt-2"><Loaded queries={[payments]} rows={1}>{() => payments.data!.length === 0 ? <p className="border-t px-4 py-4 text-sm text-muted-foreground">Nenhum pagamento registrado.</p> : (
          <ul className="divide-y border-t">{payments.data!.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5"><div className="min-w-0 flex-1"><p className="truncate text-sm">{accounts.get(p.account_id)?.name}</p><p className="text-xs text-muted-foreground">{formatDate(p.paid_date)}</p></div>
              <Money value={p.amount} className="text-sm font-medium" />
              <RowMenu label="pagamento" actions={[{ label: "Estornar", icon: Trash2, danger: true, onSelect: () => void confirm({ title: "Estornar pagamento?", description: `${formatMoney(p.amount)} voltam para a conta e a fatura fica em aberto.`, confirm: "Estornar", danger: true }).then((ok) => { if (ok) refund.mutate(p.id) }) }]} />
            </li>))}</ul>)}</Loaded></Panel>
      </div>
    </>
  )
}

function Purchases({ purchases, invoices }: { purchases: CardPurchase[]; invoices: Invoice[] }) {
  const categories = byId(useCategories().data), actions = usePurchaseActions(invoices)
  return (
    <Panel bodyClassName="p-0">{purchases.length === 0 ? <EmptyState icon={ReceiptText} title="Nenhuma compra registrada" /> : <ul className="divide-y">{purchases.map((p) => {
      const category = categories.get(p.category_id ?? "")
      return (
        <li key={p.id} className="flex items-center gap-3 px-4 py-2.5"><EntityIcon icon={category?.icon ?? "tag"} color={category?.color ?? "#94A39A"} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.description}</p><p className="truncate text-xs text-muted-foreground">{p.invoice_id ? `Fatura de ${formatMonth(p.purchase_date).toLowerCase()}` : formatDate(p.purchase_date)}{category && ` · ${category.name}`} · {p.invoice_id ? "informado direto" : p.installments_count > 1 ? `${p.installments_count} parcelas` : "à vista"}</p></div>
          <Money value={p.amount} className="text-sm font-medium" /><RowMenu label={p.description} actions={actions(p)} />
        </li>)
    })}</ul>}</Panel>
  )
}

function Plans({ installments }: { installments: CardInstallment[] }) {
  const plans = Object.values(Object.groupBy(installments.filter((i) => i.total > 1), (i) => i.purchase_id)).filter((p) => p !== undefined)
  const [open, setOpen] = useState<string>()
  const multi = plans.flat(), current = startOfMonth(today())
  const forecast = new Map<string, number>()
  for (const i of installments) if (i.status !== "paid" && i.due_date >= current) { const m = startOfMonth(i.due_date); forecast.set(m, (forecast.get(m) ?? 0) + i.amount) }
  const months = [...forecast].sort(([a], [b]) => a.localeCompare(b)).slice(0, 12).map(([month, value]) => ({ month, value }))
  if (!plans.length) return <Panel><EmptyState icon={CardIcon} title="Nenhuma compra parcelada" /></Panel>
  const paid = multi.filter((i) => i.status === "paid"), pending = multi.filter((i) => i.status !== "paid")
  return (
    <div className="space-y-4">
      <StatStrip className="grid-cols-2"><Stat label="Total já pago" value={sumBy(paid, (i) => i.amount)} hint={`${paid.length} parcelas pagas`} /><Stat label="Ainda comprometido" value={sumBy(pending, (i) => i.amount)} hint={`${pending.length} parcelas pendentes`} /></StatStrip>
      {months.length > 0 && <Panel title="Previsão dos próximos meses" hint="Tudo que já está lançado neste cartão, por vencimento da fatura"><MonthlyBars label="Previsão de faturas" height={180} data={months} series={[{ key: "value", label: "A pagar", color: "#338CED" }]} /></Panel>}
      <Panel title="Parcelamentos" bodyClassName="p-0 pt-2"><ul className="divide-y border-t">{plans.map((list) => {
        const first = list[0]!, done = list.filter((i) => i.status === "paid"), left = sumBy(list.filter((i) => i.status !== "paid"), (i) => i.amount), expanded = open === first.purchase_id
        return (
          <li key={first.purchase_id}>
            <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? undefined : first.purchase_id)} className="block w-full px-4 py-3 text-left outline-none hover:bg-accent/40 focus-visible:bg-accent">
              <div className="flex justify-between gap-3 text-sm"><span className="truncate font-medium">{first.description}</span><Money value={first.purchase_amount} className="font-medium" /></div>
              <Meter className="my-2" label={`Parcelas pagas de ${first.description}`} value={done.length} max={list.length} />
              <p className="flex justify-between text-xs text-muted-foreground"><span>{done.length} de {list.length} pagas</span><span>{left > 0 ? <>faltam <Money value={left} /></> : "quitado"}</span></p>
            </button>
            {expanded && <ul className="divide-y border-t bg-panel px-4 text-sm">{list.map((i) => <li key={i.id} className="flex items-center gap-3 py-2"><span className="w-12 text-muted-foreground tabular-nums">{i.number}/{i.total}</span><span className="flex-1 text-muted-foreground tabular-nums">{formatDate(i.due_date)}</span><StatusPill status={i.status} /><Money value={i.amount} className="w-24 text-right" /></li>)}</ul>}
          </li>)
      })}</ul></Panel>
    </div>
  )
}

export default function CardPage() {
  const { id = "" } = useParams()
  const [tab, setTab] = useState<"invoices" | "purchases" | "plans">("invoices")
  const cards = useCards(), invoices = useInvoices(id), installments = useInstallments(id), purchases = usePurchases(id)
  const modal = useModal<CreditCard>(), entry = useEntry()
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground"><Link to="/cartoes"><ArrowLeft /> Cartões</Link></Button>
      <Loaded queries={[cards, invoices, installments, purchases]}>{() => {
        const card = cards.data!.find((c) => c.id === id)
        if (!card) return <Panel><EmptyState icon={CardIcon} title="Cartão não encontrado" /></Panel>
        return (
          <>
            <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3"><EntityIcon icon="credit-card" color={card.color} /><div><h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">{card.name}{!card.is_active && <Pill>Inativo</Pill>}</h1>
                <p className="text-sm text-muted-foreground">{CARD_BRANDS[card.brand]}{card.institution && ` · ${card.institution}`} · fecha dia {card.closing_day}, vence dia {card.due_day}</p></div></div>
              <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => modal.show(card)}><Pencil /> Editar</Button>{card.is_active && <Button variant="outline" onClick={() => entry.invoiceTotal({ cardId: card.id })}>Valor da fatura</Button>}{card.is_active && <Button onClick={() => entry.purchase({ cardId: card.id })}>Registrar compra</Button>}</div>
            </header>
            <div className="mb-5"><Meter label="Limite usado" value={card.used} max={card.credit_limit} tone={limitTone(card)} />
              <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground"><span><Money value={card.used} className="font-medium text-foreground" /> usado de <Money value={card.credit_limit} /></span><span><Money value={card.available} className="font-medium text-foreground" /> disponível</span></p></div>
            <Segmented label="Seção" className="mb-4 sm:w-fit" value={tab} onChange={setTab} options={[{ value: "invoices", label: "Faturas" }, { value: "purchases", label: "Compras" }, { value: "plans", label: "Parcelamentos" }]} />
            {tab === "invoices" ? <Invoices card={card} invoices={invoices.data!} installments={installments.data!} purchases={purchases.data!} /> : tab === "purchases" ? <Purchases purchases={purchases.data!} invoices={invoices.data!} /> : <Plans installments={installments.data!} />}
            <CardModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} edit={modal.item} />
          </>
        )
      }}</Loaded>
    </>
  )
}
