import { ArrowLeft, Ban, Check, HandCoins, Pencil, RotateCcw, Trash2 } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router"
import { useEntry } from "@/components/layout/entry-context"
import { useConfirm } from "@/components/shared/confirm"
import { useModal } from "@/components/shared/form"
import { EmptyState, Loaded, Meter, Money, Panel, RowMenu, Stat, StatStrip, StatusPill } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { byId, run, useAccounts, useAction, useDebtInstallments, useDebts } from "@/hooks/queries"
import { formatDate } from "@/lib/date"
import { DEBT_KINDS } from "@/lib/labels"
import { formatMoney } from "@/lib/money"
import { supabase } from "@/lib/supabase"
import { DebtModal } from "./debt-modal"
import { DebtPill } from "./debts-page"

export default function DebtPage() {
  const { id = "" } = useParams()
  const debts = useDebts(), installments = useDebtInstallments(id), accounts = byId(useAccounts().data)
  const modal = useModal(), entry = useEntry(), confirm = useConfirm(), navigate = useNavigate()
  const refund = useAction((payment: string) => run(supabase.from("debt_payments").delete().eq("id", payment)), "Pagamento estornado")
  const setStatus = useAction((status: "active" | "cancelled") => run(supabase.from("debts").update({ status }).eq("id", id)), "Dívida atualizada")
  const remove = useAction(() => run(supabase.from("debts").delete().eq("id", id)), "Dívida excluída")
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground"><Link to="/dividas"><ArrowLeft /> Dívidas</Link></Button>
      <Loaded queries={[debts, installments]}>{() => {
        const debt = debts.data!.find((d) => d.id === id)
        if (!debt) return <Panel><EmptyState icon={HandCoins} title="Dívida não encontrada" /></Panel>
        const active = debt.status === "active"
        return (
          <>
            <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div><h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">{debt.name}<DebtPill debt={debt} /></h1><p className="text-sm text-muted-foreground">{DEBT_KINDS[debt.kind]}{debt.creditor && ` · ${debt.creditor}`} · desde {formatDate(debt.start_date)}{debt.interest_rate > 0 && ` · ${debt.interest_rate.toLocaleString("pt-BR")}% a.m.`}</p></div>
              <div className="flex gap-2"><Button variant="outline" onClick={() => modal.show()}><Pencil /> Editar</Button><RowMenu label={debt.name} actions={[
                { label: active ? "Cancelar dívida" : "Reativar dívida", icon: active ? Ban : RotateCcw, onSelect: () => setStatus.mutate(active ? "cancelled" : "active") },
                { label: "Excluir dívida", icon: Trash2, danger: true, onSelect: () => void confirm({ title: `Excluir ${debt.name}?`, description: "Remove a dívida e suas parcelas. Se houver pagamentos registrados, estorne-os antes.", confirm: "Excluir", danger: true }).then(async (ok) => { if (ok) { try { await remove.mutateAsync(); void navigate("/dividas") } catch { /* tratado em useAction */ } } }) }]} /></div>
            </header>
            <StatStrip className="mb-3 grid-cols-2 lg:grid-cols-4"><Stat label="Saldo devedor" value={debt.remaining} /><Stat label="Já pago" value={debt.paid_total} tone="income" /><Stat label="Valor original" value={debt.original_amount} /><Stat label="Total com juros" value={debt.total_amount} /></StatStrip>
            <Meter className="mb-5" label="Parcelas pagas" value={debt.paid_count} max={debt.installments_count} />
            {debt.notes && <p className="mb-4 text-sm whitespace-pre-wrap text-muted-foreground">{debt.notes}</p>}
            <Panel title="Parcelas" hint={debt.count_as_expense ? "Contam como despesa quando pagas" : "Não contam como despesa"} bodyClassName="p-0 pt-2"><ul className="divide-y border-t">{installments.data!.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="w-12 text-muted-foreground tabular-nums">{i.number}/{debt.installments_count}</span>
                <div className="min-w-0 flex-1"><p className="tabular-nums">{formatDate(i.due_date)}</p>{i.status === "paid" && <p className="truncate text-xs text-muted-foreground">{i.paid_before ? "Paga antes do MeuSaldo" : `Paga em ${formatDate(i.paid_date!)} · ${accounts.get(i.paid_account_id ?? "")?.name ?? ""}`}</p>}</div>
                <StatusPill status={i.status} /><Money value={i.paid_amount ?? i.amount} className="font-medium" />
                {i.status !== "paid" && active ? <Button size="sm" variant="outline" aria-label={`Pagar parcela ${i.number}`} onClick={() => entry.pay({ type: "debt", id: i.id, amount: i.amount, description: `${debt.name}, parcela ${i.number} de ${debt.installments_count}` })}><Check /><span className="max-sm:hidden">Pagar</span></Button>
                  : i.payment_id ? <RowMenu label={`parcela ${i.number}`} actions={[{ label: "Estornar pagamento", icon: RotateCcw, danger: true, onSelect: () => void confirm({ title: "Estornar pagamento?", description: `${formatMoney(i.paid_amount!)} voltam para a conta e a parcela fica em aberto.`, confirm: "Estornar", danger: true }).then((ok) => { if (ok) refund.mutate(i.payment_id!) }) }]} /> : <span className="w-8" />}
              </li>))}</ul></Panel>
            <DebtModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} edit={debt} />
          </>)
      }}</Loaded>
    </>
  )
}
