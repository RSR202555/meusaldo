import { ChevronRight, HandCoins } from "lucide-react"
import { Link } from "react-router"
import { useModal } from "@/components/shared/form"
import { EmptyState, Loaded, Meter, Money, PageHeader, Panel, Pill, Stat, StatStrip, type Tone } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { useCommitments, useDebts } from "@/hooks/queries"
import { endOfMonth, formatDate, today } from "@/lib/date"
import { DEBT_KINDS } from "@/lib/labels"
import { sumBy } from "@/lib/money"
import type { Debt } from "@/types/domain"
import { DebtModal } from "./debt-modal"

const SITUATION: Record<Debt["situation"], [string, Tone]> = { active: ["Em dia", "neutral"], overdue: ["Em atraso", "red"], settled: ["Quitada", "green"], cancelled: ["Cancelada", "neutral"] }
export const DebtPill = ({ debt }: { debt: Debt }) => { const [label, tone] = SITUATION[debt.situation]; return <Pill tone={tone}>{label}</Pill> }

export default function DebtsPage() {
  const query = useDebts(), commitments = useCommitments(), modal = useModal()
  return (
    <>
      <PageHeader title="Dívidas e empréstimos" description="Quanto falta, para quem e quando termina."><Button onClick={() => modal.show()}>Nova dívida</Button></PageHeader>
      <Loaded queries={[query, commitments]}>{() => {
        const order = { overdue: 0, active: 1, settled: 2, cancelled: 3 }
        const debts = [...query.data!].sort((a, b) => order[a.situation] - order[b.situation]), live = debts.filter((d) => d.status === "active")
        const month = commitments.data!.filter((c) => c.type === "debt" && c.due_date <= endOfMonth(today()))
        if (!debts.length) return <Panel><EmptyState icon={HandCoins} title="Nenhuma dívida registrada" description="Acompanhe empréstimos e financiamentos parcela a parcela."><Button onClick={() => modal.show()}>Nova dívida</Button></EmptyState></Panel>
        return (
          <>
            <StatStrip className="mb-4 grid-cols-2 lg:grid-cols-3"><Stat label="Saldo devedor" value={sumBy(live, (d) => d.remaining)} hint="Soma das parcelas em aberto" /><Stat label="Já pago" value={sumBy(live, (d) => d.paid_total)} tone="income" /><Stat className="max-lg:col-span-2" label="A pagar até o fim do mês" value={sumBy(month, (c) => c.amount)} /></StatStrip>
            <Panel bodyClassName="p-0"><ul className="divide-y">{debts.map((d) => (
              <li key={d.id}><Link to={`/dividas/${d.id}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors outline-none hover:bg-accent/40 focus-visible:bg-accent"><div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3 text-sm"><span className="flex min-w-0 items-center gap-2 font-medium"><span className="truncate">{d.name}</span><DebtPill debt={d} /></span><Money value={d.remaining} className="font-semibold" /></div>
                <Meter className="my-2" label={`Parcelas pagas de ${d.name}`} value={d.paid_count} max={d.installments_count} />
                <p className="flex flex-wrap justify-between gap-x-4 text-xs text-muted-foreground"><span>{d.creditor || DEBT_KINDS[d.kind]} · {d.paid_count} de {d.installments_count} pagas</span>{d.next_due_date && d.status === "active" && <span>Próxima em {formatDate(d.next_due_date)}</span>}</p>
              </div><ChevronRight className="size-4 text-muted-foreground" aria-hidden /></Link></li>))}</ul></Panel>
          </>)
      }}</Loaded>
      <DebtModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} />
    </>
  )
}
