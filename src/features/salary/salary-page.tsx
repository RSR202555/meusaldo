import { BriefcaseBusiness, Check } from "lucide-react"
import { useEntry } from "@/components/layout/entry-context"
import { EmptyState, Loaded, Money, PageHeader, Panel, RowMenu, Stat, StatStrip, StatusPill } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { displayStatus, useTransactionActions } from "@/features/transactions/transactions-page"
import { byId, useAccounts, useCategories, useSalaries } from "@/hooks/queries"
import { formatDate, formatMonth, relativeDay, today } from "@/lib/date"
import { sumBy } from "@/lib/money"
import type { Transaction } from "@/types/domain"
import { salaryCategory } from "./salary"

export default function SalaryPage() {
  const entry = useEntry(), categories = useCategories(), accounts = byId(useAccounts().data), { actions, pay } = useTransactionActions()
  const category = salaryCategory(categories.data), salaries = useSalaries(category?.id), now = today()
  const list = salaries.data ?? [], pending = list.filter((t) => t.status === "pending"), received = list.filter((t) => t.status === "received").reverse()
  const next = pending[0], year = (next?.due_date ?? now).slice(0, 4), ofYear = (t: Transaction) => t.due_date.startsWith(year)
  const row = (t: Transaction) => (
    <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{formatMonth(t.due_date)}</span>{displayStatus(t) !== "pending" && <StatusPill status={displayStatus(t)} />}</p>
        <p className="truncate text-xs text-muted-foreground">{[t.description, t.paid_date ? `recebido em ${formatDate(t.paid_date)}` : `${formatDate(t.due_date)}, ${relativeDay(t.due_date)}`, accounts.get(t.account_id ?? "")?.name].filter(Boolean).join(" · ")}</p>
      </div>
      <Money value={t.amount} className="text-sm font-semibold" />
      {t.status === "pending" && <Button size="sm" variant="outline" onClick={() => pay(t)} aria-label={`Receber ${t.description} de ${formatMonth(t.due_date)}`}><Check /><span className="max-sm:hidden">Receber</span></Button>}
      <RowMenu label={`${t.description} de ${formatMonth(t.due_date)}`} actions={actions(t)} />
    </li>)
  return (
    <>
      <PageHeader title="Salário" description="Cadastre uma vez e acompanhe o que já caiu e o que falta receber."><Button onClick={() => entry.salary()}>Cadastrar salário</Button></PageHeader>
      <Loaded queries={category ? [categories, salaries] : [categories]}>{() => list.length === 0 ? (
        <Panel><EmptyState icon={BriefcaseBusiness} title="Nenhum salário cadastrado" description="Informe o valor e o dia em que recebe. O app lança os meses e eles passam a contar nas receitas."><Button onClick={() => entry.salary()}>Cadastrar salário</Button></EmptyState></Panel>
      ) : (
        <div className="space-y-4">
          <StatStrip className="grid-cols-2 lg:grid-cols-3">
            <Stat className="max-lg:col-span-2" label="Próximo salário" value={next?.amount ?? 0} hint={next ? `${formatDate(next.due_date)}, ${relativeDay(next.due_date)}` : "Nada a receber"} />
            <Stat label={`Recebido em ${year}`} value={sumBy(received.filter(ofYear), (t) => t.amount)} tone="income" />
            <Stat label={`A receber em ${year}`} value={sumBy(pending.filter(ofYear), (t) => t.amount)} />
          </StatStrip>
          {pending.length > 0 && <Panel title="A receber" hint="Mudou o valor? Edite um mês e escolha aplicar aos próximos." bodyClassName="p-0 pt-2"><ul className="divide-y border-t">{pending.map(row)}</ul></Panel>}
          {received.length > 0 && <Panel title="Recebidos" bodyClassName="p-0 pt-2"><ul className="divide-y border-t">{received.map(row)}</ul></Panel>}
        </div>
      )}</Loaded>
    </>
  )
}
