import { ArrowRight, BellRing, CalendarCheck, CircleCheck, ReceiptText, Wallet } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { useEntry } from "@/components/layout/entry-context"
import { Distribution, DISTRIBUTION_COLORS, EXPENSE, INCOME, MonthlyBars, Ranking, ResultBars, Trend } from "@/components/shared/charts"
import { EntityIcon } from "@/components/shared/icons"
import { PeriodPicker } from "@/components/shared/period-picker"
import { EmptyState, Loaded, Meter, Money, PageHeader, Panel, Stat, StatStrip } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { byId, useAccounts, useBudgets, useCards, useCategories, useCommitments, useGoals, useHistory, useInvoices, useLedgerSummary, useProfile, useRecentEntries } from "@/hooks/queries"
import { budgetLevel } from "@/lib/budget"
import { addDays, addMonths, endOfMonth, formatDate, formatDayMonth, relativeDay, startOfMonth, today } from "@/lib/date"
import { COMMITMENT_TYPES } from "@/lib/labels"
import { byCategory, byMonth, totals } from "@/lib/ledger"
import { formatPercent, sub, sumBy } from "@/lib/money"
import { periodLabel, presetPeriod } from "@/lib/period"
import { cn } from "@/lib/utils"
import type { Commitment } from "@/types/domain"

const More = ({ to, children = "Ver tudo" }: { to: string; children?: ReactNode }) => (
  <Button asChild variant="ghost" size="xs" className="text-muted-foreground"><Link to={to}>{children} <ArrowRight /></Link></Button>
)

function CommitmentList({ items }: { items: Commitment[] }) {
  const entry = useEntry(), now = today()
  return (
    <ul className="divide-y border-t">{items.map((c) => (
      <li key={c.type + c.id} className="flex items-center gap-3 px-4 py-2.5">
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{c.description}</p>
          <p className="truncate text-xs text-muted-foreground"><span className={cn(c.due_date < now && "text-danger")}>{formatDayMonth(c.due_date)}, {relativeDay(c.due_date)}</span> · {COMMITMENT_TYPES[c.type]}</p></div>
        <Money value={c.amount} className="text-sm font-medium" />
        <Button size="xs" variant="outline" aria-label={`${c.type === "receivable" ? "Receber" : "Pagar"} ${c.description}`} onClick={() => entry.pay({ type: c.type, id: c.id, description: c.description, amount: c.amount })}>{c.type === "receivable" ? "Receber" : "Pagar"}</Button>
      </li>))}</ul>
  )
}

export default function DashboardPage() {
  const [period, setPeriod] = useState(() => presetPeriod("month"))
  const now = today(), entry = useEntry()
  // Gráficos mensais precisam de contexto: com menos de 6 meses no filtro, mostram os 6 meses até o fim do período.
  const sixBack = addMonths(startOfMonth(period.to), -5), chartFrom = startOfMonth(period.from) < sixBack ? startOfMonth(period.from) : sixBack, chartTo = endOfMonth(period.to)
  const budgetMonth = startOfMonth(period.to)
  const accounts = useAccounts(), summary = useLedgerSummary(period.from, period.to), monthly = useLedgerSummary(chartFrom, chartTo), history = useHistory(chartFrom, chartTo)
  const commitments = useCommitments(), recent = useRecentEntries(period.from, period.to, 7), categories = useCategories(), cards = useCards(), goals = useGoals()
  const budgets = useBudgets(budgetMonth, budgetMonth), profile = useProfile(), invoices = useInvoices()

  return (
    <>
      <PageHeader title="Dashboard"><PeriodPicker value={period} onChange={setPeriod} /></PageHeader>
      <Loaded queries={[accounts, summary, monthly, history, commitments, recent, categories, cards, goals, budgets, profile, invoices]} rows={8}>{() => {
        const categoryMap = byId(categories.data), accountMap = byId(accounts.data), cardMap = byId(cards.data)
        const t = totals(summary.data!), balance = sumBy(accounts.data!, (a) => a.balance), reserved = sumBy(accounts.data!, (a) => a.reserved)
        // No período atual, olha ao menos 30 dias à frente: no fim do mês, o que vence nos próximos dias não pode sumir.
        const inPeriod = period.from <= now && now <= period.to, ahead = addDays(now, 30), horizon = inPeriod && period.to < ahead ? ahead : period.to
        const due = commitments.data!.filter((c) => c.due_date <= horizon), of = (...types: Commitment["type"][]) => due.filter((c) => types.includes(c.type))
        const outgoing = commitments.data!.filter((c) => c.type !== "receivable")
        const overdue = outgoing.filter((c) => c.due_date < now), invoicesSoon = outgoing.filter((c) => c.type === "invoice" && c.due_date >= now && c.due_date <= addDays(now, 10))
        const upcoming = outgoing.filter((c) => c.due_date >= now && c.due_date <= addDays(now, 30) && !invoicesSoon.includes(c)).slice(0, 6)
        const spent = new Map(byCategory(monthly.data!.filter((r) => r.month === budgetMonth), "expense", categoryMap).map((c) => [c.id, c.value]))
        const alerts = budgets.data!.map((b) => ({ b, used: spent.get(b.category_id) ?? 0, category: categoryMap.get(b.category_id) }))
          .map((x) => ({ ...x, level: budgetLevel(x.used, x.b.amount, profile.data!.budget_alerts) })).filter((x) => x.level.threshold !== null).sort((a, b) => b.used / b.b.amount - a.used / a.b.amount)
        const months = byMonth(monthly.data!, chartFrom, chartTo), ranking = byCategory(summary.data!, "expense", categoryMap)
        const activeGoals = goals.data!.filter((g) => g.status === "active").slice(0, 4)
        // Meses anteriores ao primeiro saldo só achatariam o gráfico.
        const firstMonth = accounts.data!.map((a) => startOfMonth(a.initial_balance_date)).sort()[0]
        const curve = history.data!.filter((h) => !firstMonth || h.month >= firstMonth).map((h) => ({ month: h.month, balance: h.balance }))
        if (!accounts.data!.length) return (
          <Panel><EmptyState icon={Wallet} title="Comece pelas suas contas" description="Cadastre onde seu dinheiro está hoje. A partir daí, cada lançamento mantém o saldo em dia."><Button asChild><Link to="/contas">Cadastrar conta</Link></Button></EmptyState></Panel>)
        return (
          <div className="space-y-4">
            <section className="overflow-hidden rounded-xl border bg-card">
              <div className="grid lg:grid-cols-[19rem_1fr]">
                <div className="flex flex-col justify-center p-5">
                  <p className="text-sm text-muted-foreground">Saldo total disponível</p>
                  <Money value={balance} tone={balance < 0 ? "expense" : "plain"} className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl" />
                  <p className="mt-1 text-xs text-muted-foreground">Hoje, em {accounts.data!.length} {accounts.data!.length === 1 ? "conta" : "contas"}{reserved > 0 && <> · <Money value={reserved} /> em metas</>}</p>
                </div>
                <div className="min-w-0 px-3 pt-4 pb-2 max-lg:border-t lg:border-l">
                  <p className="px-1 text-xs text-muted-foreground">Evolução do saldo</p>
                  {curve.length ? <Trend data={curve} dataKey="balance" name="Saldo" height={150} bare /> : <p className="grid h-[150px] place-items-center text-sm text-muted-foreground">Sem histórico neste período</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-px border-t bg-border lg:grid-cols-3">
                <Stat label="Receitas" value={t.income} tone="income" hint={t.incomePending > 0 ? <><Money value={t.incomePending} /> a receber</> : t.income === 0 && !commitments.data!.some((c) => c.type === "receivable") ? <Link to="/salario" className="underline underline-offset-2 hover:text-foreground">Cadastrar salário</Link> : periodLabel(period)} />
                <Stat label="Despesas" value={t.expense} tone="expense" hint={t.expensePending > 0 ? <><Money value={t.expensePending} /> a pagar</> : periodLabel(period)} />
                <Stat className="max-lg:col-span-2" label="Resultado do período" value={t.result} tone="auto" hint={t.income > 0 ? `${formatPercent((t.result / t.income) * 100)} das receitas` : "Receitas menos despesas"} />
              </div>
            </section>
            <StatStrip className="sm:grid-cols-3">
              <Stat label="Contas pendentes" value={sumBy(of("payable", "debt"), (c) => c.amount)} hint={`Vencendo até ${formatDate(horizon)}`} />
              <Stat label="Faturas em aberto" value={sumBy(invoices.data!.filter((i) => i.remaining > 0 && i.closing_date <= period.to), (i) => i.remaining)} hint={<><Money value={sumBy(cards.data!, (c) => c.used)} /> com parcelas futuras</>} />
              <Stat label="Total a receber" value={sumBy(of("receivable"), (c) => c.amount)} hint={`Previsto até ${formatDate(horizon)}`} />
            </StatStrip>

            {(overdue.length > 0 || invoicesSoon.length > 0 || alerts.length > 0) && (
              <div className={cn("grid grid-cols-1 items-start gap-4", alerts.length > 0 && overdue.length + invoicesSoon.length > 0 && "lg:grid-cols-2")}>
                {overdue.length + invoicesSoon.length > 0 && <div className="grid grid-cols-1 gap-4">
                {overdue.length > 0 && <Panel title="Contas atrasadas" className="border-destructive/40" bodyClassName="p-0 pt-2" action={<Money value={sumBy(overdue, (c) => c.amount)} tone="expense" className="text-sm font-medium" />}><CommitmentList items={overdue.slice(0, 6)} /></Panel>}
                {invoicesSoon.length > 0 && <Panel title="Faturas perto do vencimento" bodyClassName="p-0 pt-2" action={<More to="/cartoes" />}><CommitmentList items={invoicesSoon} /></Panel>}
                </div>}
                {alerts.length > 0 && <Panel title="Alertas de orçamento" bodyClassName="p-0 pt-2" action={<More to="/planejamento" />}><ul className="divide-y border-t">{alerts.slice(0, 5).map(({ b, used, category, level }) => (
                  <li key={b.id} className="px-4 py-2.5"><div className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2 font-medium"><BellRing className={cn("size-3.5", level.tone === "red" ? "text-danger" : "text-warning")} aria-hidden />{category?.name}</span>
                    <span className="text-xs text-muted-foreground">{level.label} · {formatPercent((used / b.amount) * 100)} de <Money value={b.amount} /></span></div><Meter className="mt-2" label={`Orçamento de ${category?.name}`} value={used} max={b.amount} tone={level.tone} /></li>))}</ul></Panel>}
              </div>)}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel title="Receitas e despesas"><MonthlyBars label="Receitas e despesas por mês" data={months.map(({ month, income, expense }) => ({ month, income, expense }))} series={[{ key: "income", label: "Receitas", color: INCOME }, { key: "expense", label: "Despesas", color: EXPENSE }]} /></Panel>
              <Panel title="Evolução financeira mensal" hint="Quanto sobrou ou faltou em cada mês"><ResultBars data={months.map(({ month, result }) => ({ month, result }))} /></Panel>
              <Panel title="Despesas por categoria" hint={periodLabel(period)} action={<More to="/relatorios">Relatórios</More>}>{ranking.length ? <Ranking items={ranking} limit={7} /> : <EmptyState icon={ReceiptText} title="Nenhuma despesa no período" />}</Panel>
              <Panel title="Distribuição dos gastos" hint="Como as despesas do período foram ou serão pagas">{t.expense > 0 ? <Distribution parts={[
                { key: "paid", label: "Pago pelas contas", color: DISTRIBUTION_COLORS[0], value: sub(sub(t.expense, t.expenseCard), t.expensePending) }, { key: "card", label: "Cartão de crédito", color: DISTRIBUTION_COLORS[1], value: t.expenseCard },
                { key: "pending", label: "Ainda a pagar", color: DISTRIBUTION_COLORS[2], value: t.expensePending }]} /> : <EmptyState icon={ReceiptText} title="Nenhuma despesa no período" />}</Panel>
            </div>

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <Panel title="Últimas movimentações" bodyClassName="p-0 pt-2" action={<More to="/movimentacoes" />}>{recent.data!.length === 0 ? <EmptyState icon={ReceiptText} title="Nada lançado neste período"><Button size="sm" onClick={() => entry.transaction()}>Novo lançamento</Button></EmptyState> : <ul className="divide-y border-t">{recent.data!.map((e) => {
                const category = categoryMap.get(e.category_id ?? ""), place = cardMap.get(e.card_id ?? "")?.name ?? accountMap.get(e.account_id ?? "")?.name
                return <li key={e.origin + e.id} className="flex items-center gap-3 px-4 py-2.5"><EntityIcon icon={category?.icon ?? "tag"} color={category?.color ?? "#94A39A"} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{e.description}</p><p className="truncate text-xs text-muted-foreground">{formatDayMonth(e.date)}{place && ` · ${place}`}{e.is_pending && " · pendente"}</p></div>
                  <Money value={e.kind === "expense" ? -e.amount : e.amount} signed tone={e.is_pending ? "muted" : "auto"} className="text-sm font-medium" /></li>
              })}</ul>}</Panel>
              <div className="space-y-4">
                <Panel title="Próximas contas a vencer" hint="Nos próximos 30 dias" bodyClassName="p-0 pt-2" action={<More to="/pagar" />}>{upcoming.length ? <CommitmentList items={upcoming} /> : <EmptyState icon={overdue.length ? CalendarCheck : CircleCheck} title="Nada vencendo" />}</Panel>
                {activeGoals.length > 0 && <Panel title="Metas financeiras" action={<More to="/metas" />}><ul className="space-y-3.5">{activeGoals.map((g) => <li key={g.id}><div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="truncate">{g.name}</span><span className="shrink-0 text-xs text-muted-foreground"><Money value={g.current_amount} /> de <Money value={g.target_amount} /> · {formatPercent((g.current_amount / g.target_amount) * 100)}</span></div><Meter label={`Progresso de ${g.name}`} value={g.current_amount} max={g.target_amount} color={g.color} /></li>)}</ul></Panel>}
              </div>
            </div>
          </div>)
      }}</Loaded>
    </>
  )
}
