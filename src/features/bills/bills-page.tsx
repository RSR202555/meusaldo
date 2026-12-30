import { CalendarCheck, Check, History } from "lucide-react"
import { useState } from "react"
import { useEntry } from "@/components/layout/entry-context"
import { Segmented, useModal } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { PeriodPicker } from "@/components/shared/period-picker"
import { EmptyState, Loaded, Money, PageHeader, Panel, RowMenu, Stat, StatStrip } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { TransactionDetails, useTransactionActions } from "@/features/transactions/transactions-page"
import { byId, useAccounts, useCategories, usePendingTransactions, useSettledTransactions } from "@/hooks/queries"
import { addDays, endOfMonth, formatDate, formatMonth, relativeDay, startOfMonth, today } from "@/lib/date"
import { sumBy } from "@/lib/money"
import { presetPeriod } from "@/lib/period"
import { cn } from "@/lib/utils"
import type { Kind, Transaction } from "@/types/domain"

/** Agrupa por urgência: atrasadas, próximos 7 dias e depois mês a mês. */
function groupByUrgency(rows: Transaction[], now: string) {
  const groups = new Map<string, Transaction[]>()
  for (const t of rows) {
    const key = t.due_date < now ? "Atrasadas" : t.due_date <= addDays(now, 7) ? "Próximos 7 dias" : formatMonth(t.due_date)
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  return [...groups]
}

export default function BillsPage({ kind }: { kind: Kind }) {
  const paying = kind === "expense", now = today()
  const [tab, setTab] = useState<"open" | "history">("open")
  const [period, setPeriod] = useState(() => presetPeriod("month"))
  const entry = useEntry(), details = useModal<Transaction>()
  const { actions, pay } = useTransactionActions()
  const pending = usePendingTransactions(kind)
  const settled = useSettledTransactions(kind, tab === "history" ? period.from : startOfMonth(now), tab === "history" ? period.to : endOfMonth(now))
  const categories = byId(useCategories().data), accounts = byId(useAccounts().data)
  const open = pending.data ?? []
  const create = () => entry.transaction({ kind, pending: true })

  const row = (t: Transaction) => {
    const category = categories.get(t.category_id ?? ""), late = t.status === "pending" && t.due_date < now
    const meta = [t.counterparty, category?.name, t.recurrence_id && `${t.recurrence_index}/${t.recurrence_total}`, accounts.get(t.account_id ?? "")?.name].filter(Boolean).join(" · ")
    return (
      <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
        <EntityIcon icon={category?.icon ?? "tag"} color={category?.color ?? "#94A39A"} className="max-sm:hidden" />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => details.show(t)} className="block max-w-full truncate text-left text-sm font-medium outline-none hover:underline focus-visible:underline">{t.description}</button>
          <p className="truncate text-xs text-muted-foreground">
            <span className={cn(late && "text-danger")}>{t.paid_date ? formatDate(t.paid_date) : `${formatDate(t.due_date)}, ${relativeDay(t.due_date)}`}</span>{meta && ` · ${meta}`}</p>
        </div>
        <Money value={t.amount} className="text-sm font-semibold" />
        {t.status === "pending" && <Button size="sm" variant="outline" onClick={() => pay(t)} aria-label={`${paying ? "Pagar" : "Receber"} ${t.description}`}><Check /><span className="max-sm:hidden">{paying ? "Pagar" : "Receber"}</span></Button>}
        <RowMenu label={t.description} actions={actions(t)} />
      </li>)
  }

  return (
    <>
      <PageHeader title={paying ? "Contas a pagar" : "Contas a receber"} description={paying ? "O que vence, o que atrasou e o que já foi pago." : "O que você tem para receber e de quem."}>
        <Segmented label="Visão" value={tab} onChange={setTab} options={[{ value: "open", label: "Em aberto" }, { value: "history", label: "Histórico" }]} />
        <Button onClick={create}>{paying ? "Nova conta" : "Novo recebimento"}</Button>
      </PageHeader>
      {tab === "open" ? (
        <Loaded queries={[pending, settled]}>{() => (
          <>
            <StatStrip className="mb-4 grid-cols-2 lg:grid-cols-4">
              <Stat label="Em atraso" value={sumBy(open.filter((t) => t.due_date < now), (t) => t.amount)} tone={open.some((t) => t.due_date < now) ? "expense" : undefined} />
              <Stat label="Próximos 7 dias" value={sumBy(open.filter((t) => t.due_date >= now && t.due_date <= addDays(now, 7)), (t) => t.amount)} />
              <Stat label="Pendente até o fim do mês" value={sumBy(open.filter((t) => t.due_date <= endOfMonth(now)), (t) => t.amount)} />
              <Stat label={paying ? "Pago neste mês" : "Recebido neste mês"} value={sumBy(settled.data!, (t) => t.amount)} tone="income" />
            </StatStrip>
            {open.length === 0 ? <Panel><EmptyState icon={CalendarCheck} title={paying ? "Nenhuma conta em aberto" : "Nada a receber"} description={paying ? "Cadastre aluguel, luz, internet e acompanhe os vencimentos." : "Cadastre salários futuros, serviços, reembolsos ou valores emprestados."}><Button onClick={create}>{paying ? "Nova conta" : "Novo recebimento"}</Button></EmptyState></Panel>
              : <div className="space-y-4">{groupByUrgency(open, now).map(([label, rows]) => (
                <Panel key={label} title={label} bodyClassName="p-0 pt-1" action={<Money value={sumBy(rows, (t) => t.amount)} className="text-sm text-muted-foreground" />}><ul className="divide-y border-t">{rows.map(row)}</ul></Panel>))}</div>}
          </>)}</Loaded>
      ) : (
        <>
          <div className="mb-4"><PeriodPicker value={period} onChange={setPeriod} /></div>
          <Loaded queries={[settled]}>{() => (
            <Panel title={paying ? "Pagamentos" : "Recebimentos"} bodyClassName="p-0 pt-1" action={<Money value={sumBy(settled.data!, (t) => t.amount)} className="text-sm text-muted-foreground" />}>
              {settled.data!.length === 0 ? <EmptyState icon={History} title="Nada neste período" /> : <ul className="divide-y border-t">{settled.data!.map(row)}</ul>}
            </Panel>)}</Loaded>
        </>
      )}
      {details.item && <TransactionDetails t={details.item} open={details.open} onOpenChange={details.onOpenChange} />}
    </>
  )
}
