import { Download, ReceiptText } from "lucide-react"
import { useState } from "react"
import { EXPENSE, INCOME, MonthlyBars, Ranking, Trend } from "@/components/shared/charts"
import { Segmented } from "@/components/shared/form"
import { PeriodPicker } from "@/components/shared/period-picker"
import { EmptyState, Loaded, Money, PageHeader, Panel, Stat, StatStrip } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { all, byId, useAccounts, useAction, useCards, useCategories, useHistory, useLedgerSummary } from "@/hooks/queries"
import { diffDays, formatDate, formatMonth } from "@/lib/date"
import { download, toCsv } from "@/lib/export"
import { byCategory, byMonth, totals } from "@/lib/ledger"
import { formatPercent } from "@/lib/money"
import { periodLabel, presetPeriod } from "@/lib/period"
import { supabase } from "@/lib/supabase"
import type { LedgerEntry } from "@/types/domain"

const th = "px-4 py-2.5 text-right text-xs font-normal text-muted-foreground first:text-left"
const td = "px-4 py-2.5 text-right first:text-left"

export default function ReportsPage() {
  const [period, setPeriod] = useState(() => presetPeriod("6m"))
  const [tab, setTab] = useState<"flow" | "categories" | "wealth">("flow")
  const summary = useLedgerSummary(period.from, period.to), history = useHistory(period.from, period.to), categories = useCategories(), accounts = useAccounts(), cards = useCards()
  const exportCsv = useAction(async () => {
    const rows = await all<LedgerEntry>(() => supabase.from("ledger_entries").select("*").gte("date", period.from).lte("date", period.to).order("date").order("id"))
    const c = byId(categories.data), a = byId(accounts.data), k = byId(cards.data)
    download(`meusaldo-${period.from}-a-${period.to}.csv`, toCsv(rows.map((r) => ({
      Data: formatDate(r.date), Tipo: r.kind === "income" ? "Receita" : "Despesa", Descrição: r.description, Categoria: c.get(r.category_id ?? "")?.name ?? "",
      "Conta ou cartão": a.get(r.account_id ?? "")?.name ?? k.get(r.card_id ?? "")?.name ?? "", Situação: r.is_pending ? "Pendente" : "Efetivado", Valor: r.kind === "expense" ? -r.amount : r.amount,
    }))), "text/csv")
  }, "Relatório exportado")
  return (
    <>
      <PageHeader title="Relatórios" description={periodLabel(period)}>
        <PeriodPicker value={period} onChange={setPeriod} />
        <Button variant="outline" disabled={exportCsv.isPending || !summary.data?.length} onClick={() => exportCsv.mutate()}><Download /> Exportar CSV</Button>
      </PageHeader>
      <Segmented label="Relatório" className="mb-4 sm:w-fit" value={tab} onChange={setTab} options={[{ value: "flow", label: "Fluxo mensal" }, { value: "categories", label: "Categorias" }, { value: "wealth", label: "Patrimônio" }]} />
      <Loaded queries={[summary, history, categories]}>{() => {
        const t = totals(summary.data!), months = byMonth(summary.data!, period.from, period.to), map = byId(categories.data)
        const income = byCategory(summary.data!, "income", map), expense = byCategory(summary.data!, "expense", map), points = history.data!, last = points.at(-1), first = points[0]
        const empty = <EmptyState icon={ReceiptText} title="Sem dados neste período" />
        if (tab === "flow") return (
          <div className="space-y-4">
            <StatStrip className="grid-cols-2 lg:grid-cols-4"><Stat label="Receitas" value={t.income} tone="income" /><Stat label="Despesas" value={t.expense} tone="expense" /><Stat label="Resultado" value={t.result} tone="auto" hint={t.income > 0 ? `${formatPercent((t.result / t.income) * 100)} das receitas` : undefined} />
              <Stat label="Gasto médio por dia" value={t.expense / (diffDays(period.from, period.to) + 1)} /></StatStrip>
            <Panel title="Receitas e despesas">{summary.data!.length ? <MonthlyBars label="Receitas e despesas por mês" height={260} data={months.map(({ month, income: i, expense: e }) => ({ month, income: i, expense: e }))} series={[{ key: "income", label: "Receitas", color: INCOME }, { key: "expense", label: "Despesas", color: EXPENSE }]} /> : empty}</Panel>
            <Panel bodyClassName="overflow-x-auto p-0"><table className="w-full text-sm tabular-nums"><thead><tr className="border-b"><th className={th}>Mês</th><th className={th}>Receitas</th><th className={th}>Despesas</th><th className={th}>No cartão</th><th className={th}>Resultado</th></tr></thead>
              <tbody className="divide-y">{months.map((m) => <tr key={m.month}><td className={td}>{formatMonth(m.month)}</td><td className={td}><Money value={m.income} /></td><td className={td}><Money value={m.expense} /></td><td className={td}><Money value={m.expenseCard} tone="muted" /></td><td className={td}><Money value={m.result} tone="auto" className="font-medium" /></td></tr>)}</tbody></table></Panel>
          </div>)
        if (tab === "categories") return <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2"><Panel title="Despesas por categoria" action={<Money value={t.expense} className="text-sm text-muted-foreground" />}>{expense.length ? <Ranking items={expense} /> : empty}</Panel><Panel title="Receitas por categoria" action={<Money value={t.income} className="text-sm text-muted-foreground" />}>{income.length ? <Ranking items={income} /> : empty}</Panel></div>
        if (!last || !first) return <Panel>{empty}</Panel>
        return (
          <div className="space-y-4">
            <StatStrip className="grid-cols-2 lg:grid-cols-4"><Stat label="Patrimônio líquido" value={last.net_worth} tone="auto" hint={points.length > 1 ? <><Money value={last.net_worth - first.net_worth} signed tone="auto" /> desde {formatMonth(first.month).toLowerCase()}</> : undefined} /><Stat label="Em contas" value={last.balance} /><Stat label="Devido em cartões" value={last.card_debt} /><Stat label="Outras dívidas" value={last.debts} /></StatStrip>
            <Panel title="Evolução patrimonial" hint="Saldo das contas menos cartões e dívidas"><Trend data={points.map((p) => ({ month: p.month, net_worth: p.net_worth }))} dataKey="net_worth" name="Patrimônio líquido" height={260} /></Panel>
            <Panel bodyClassName="overflow-x-auto p-0"><table className="w-full text-sm tabular-nums"><thead><tr className="border-b"><th className={th}>Fim de</th><th className={th}>Contas</th><th className={th}>Cartões</th><th className={th}>Dívidas</th><th className={th}>Patrimônio</th></tr></thead>
              <tbody className="divide-y">{points.map((p) => <tr key={p.month}><td className={td}>{formatMonth(p.month)}</td><td className={td}><Money value={p.balance} /></td><td className={td}><Money value={p.card_debt} /></td><td className={td}><Money value={p.debts} /></td><td className={td}><Money value={p.net_worth} tone="auto" className="font-medium" /></td></tr>)}</tbody></table></Panel>
          </div>)
      }}</Loaded>
    </>
  )
}
