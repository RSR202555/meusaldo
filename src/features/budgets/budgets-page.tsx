import { BellRing, CopyPlus, Pencil, SlidersHorizontal, Trash2 } from "lucide-react"
import { useState } from "react"
import * as z from "zod"
import { useConfirm } from "@/components/shared/confirm"
import { FormModal, Modal, MoneyField, SelectField, useModal, zod } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { EmptyState, Loaded, Meter, Money, PageHeader, Panel, Pill, RowMenu, Stat, StatStrip, Stepper } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { AlertsForm } from "@/features/settings/alerts-form"
import { useCategoryOptions } from "@/hooks/options"
import { byId, run, useAction, useBudgets, useCategories, useLedgerSummary, useProfile } from "@/hooks/queries"
import { budgetLevel } from "@/lib/budget"
import { addMonths, endOfMonth, formatMonth, startOfMonth, today } from "@/lib/date"
import { formatPercent, sub, sumBy } from "@/lib/money"
import { supabase } from "@/lib/supabase"
import type { Budget } from "@/types/domain"

const schema = z.object({ category_id: zod.id("Escolha uma categoria"), amount: zod.money })
type Values = z.infer<typeof schema>

function BudgetModal({ open, onOpenChange, month, item, taken }: { open: boolean; onOpenChange: (open: boolean) => void; month: string; item?: Partial<Budget>; taken: Set<string> }) {
  const options = useCategoryOptions("expense", item?.category_id).filter((o) => o.value === item?.category_id || !taken.has(o.value))
  const save = useAction((v: Values) => run(item?.id ? supabase.from("budgets").update({ amount: v.amount }).eq("id", item.id) : supabase.from("budgets").insert({ ...v, month })), "Orçamento salvo")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title={item?.id ? "Editar orçamento" : "Novo orçamento"} description={formatMonth(month)} schema={schema} defaults={{ category_id: item?.category_id, amount: item?.amount ?? 0 }} onSubmit={save.mutateAsync}>
      {!item?.id && <SelectField name="category_id" label="Categoria" options={options} />}
      <MoneyField name="amount" label="Limite do mês" large autoFocus />
    </FormModal>
  )
}

export default function BudgetsPage() {
  const [month, setMonth] = useState(() => startOfMonth(today()))
  const previous = addMonths(month, -1), history = addMonths(month, -3)
  const budgets = useBudgets(previous, month), summary = useLedgerSummary(history, endOfMonth(month)), profile = useProfile(), categories = useCategories()
  const modal = useModal<Partial<Budget>>(), alerts = useModal(), confirm = useConfirm()
  const remove = useAction((id: string) => run(supabase.from("budgets").delete().eq("id", id)), "Orçamento removido")
  const copy = useAction((rows: Budget[]) => run(supabase.from("budgets").insert(rows.map((b) => ({ category_id: b.category_id, amount: b.amount, month })))), "Orçamentos copiados")
  return (
    <>
      <PageHeader title="Planejamento financeiro" description="Quanto você quer gastar em cada categoria.">
        <Stepper label={formatMonth(month)} onPrevious={() => setMonth(addMonths(month, -1))} onNext={() => setMonth(addMonths(month, 1))} />
        <Button variant="outline" onClick={() => alerts.show()}><BellRing /> Alertas</Button>
        <Button onClick={() => modal.show()}>Novo orçamento</Button>
      </PageHeader>
      <Loaded queries={[budgets, summary, profile, categories]}>{() => {
        const map = byId(categories.data), expenses = summary.data!.filter((r) => r.kind === "expense")
        const spent = (categoryId: string | null, m: string) => sumBy(expenses.filter((r) => r.category_id === categoryId && r.month === m), (r) => r.total)
        const average = (categoryId: string) => sumBy(expenses.filter((r) => r.category_id === categoryId && r.month < month), (r) => r.total) / 3
        const current = budgets.data!.filter((b) => b.month === month), last = budgets.data!.filter((b) => b.month === previous)
        const taken = new Set(current.map((b) => b.category_id)), copyable = last.filter((b) => !taken.has(b.category_id) && map.get(b.category_id)?.is_active)
        const rows = current.map((b) => ({ ...b, used: spent(b.category_id, month) })).sort((a, b) => b.used / b.amount - a.used / a.amount)
        const planned = sumBy(rows, (r) => r.amount), used = sumBy(rows, (r) => r.used)
        const unplanned = expenses.filter((r) => r.month === month && !taken.has(r.category_id ?? "")).sort((a, b) => b.total - a.total)
        return (
          <>
            {copyable.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-sm"><span>{formatMonth(previous)} tem {copyable.length} {copyable.length === 1 ? "orçamento" : "orçamentos"} que ainda não {copyable.length === 1 ? "está" : "estão"} neste mês.</span>
                <Button size="sm" variant="outline" disabled={copy.isPending} onClick={() => copy.mutate(copyable)}><CopyPlus /> Copiar para {formatMonth(month).split(" ")[0]!.toLowerCase()}</Button></div>)}
            {rows.length === 0 ? <Panel><EmptyState icon={SlidersHorizontal} title="Nenhum orçamento neste mês" description="Defina um limite por categoria e seja avisado antes de passar dele."><Button onClick={() => modal.show()}>Novo orçamento</Button></EmptyState></Panel> : (
              <>
                <StatStrip className="mb-4 grid-cols-2 lg:grid-cols-4"><Stat label="Orçado" value={planned} /><Stat label="Utilizado" value={used} /><Stat label="Restante" value={sub(planned, used)} tone="auto" /><Stat label="Consumido" value={formatPercent((used / planned) * 100)} /></StatStrip>
                <Panel bodyClassName="p-0"><ul className="divide-y">{rows.map((b) => {
                  const category = map.get(b.category_id)!, level = budgetLevel(b.used, b.amount, profile.data!.budget_alerts), left = sub(b.amount, b.used), avg = average(b.category_id), before = spent(b.category_id, previous)
                  return (
                    <li key={b.id} className="flex items-start gap-3 px-4 py-3.5"><EntityIcon icon={category.icon} color={category.color} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm"><span className="flex items-center gap-2 font-medium">{category.name}{level.threshold && <Pill tone={level.pill}>{level.label}</Pill>}</span>
                          <span className="text-muted-foreground"><Money value={b.used} className="font-medium text-foreground" /> de <Money value={b.amount} /></span></div>
                        <Meter className="my-2" label={`Orçamento de ${category.name}`} value={b.used} max={b.amount} tone={level.tone} />
                        <p className="flex flex-wrap justify-between gap-x-4 text-xs text-muted-foreground"><span>{formatPercent((b.used / b.amount) * 100)} · {left >= 0 ? <>restam <Money value={left} /></> : <span className="text-danger">passou <Money value={-left} /></span>}</span>
                          <span>Mês anterior <Money value={before} /> · média de 3 meses <Money value={avg} /></span></p>
                      </div>
                      <RowMenu label={category.name} actions={[{ label: "Editar limite", icon: Pencil, onSelect: () => modal.show(b) }, { label: "Remover", icon: Trash2, danger: true, onSelect: () => void confirm({ title: `Remover orçamento de ${category.name}?`, description: "Os gastos continuam registrados; só o limite deste mês é removido.", confirm: "Remover", danger: true }).then((ok) => { if (ok) remove.mutate(b.id) }) }]} />
                    </li>)
                })}</ul></Panel>
              </>)}
            {unplanned.length > 0 && <Panel className="mt-4" title="Gastos sem orçamento" bodyClassName="p-0 pt-2"><ul className="divide-y border-t">{unplanned.map((r) => {
              const category = map.get(r.category_id ?? "")
              return <li key={r.category_id ?? "none"} className="flex items-center gap-3 px-4 py-2.5"><EntityIcon size="sm" icon={category?.icon ?? "tag"} color={category?.color ?? "#94A39A"} /><span className="flex-1 truncate text-sm">{category?.name ?? "Sem categoria"}</span><Money value={r.total} className="text-sm font-medium" />
                {category && <Button size="sm" variant="ghost" onClick={() => modal.show({ category_id: category.id, amount: r.total })}>Definir limite</Button>}</li>
            })}</ul></Panel>}
            <BudgetModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} month={month} item={modal.item} taken={taken} />
            <Modal open={alerts.open} onOpenChange={alerts.onOpenChange} title="Alertas de orçamento" description="Avisamos quando o gasto atingir estes percentuais."><AlertsForm key={alerts.key} profile={profile.data!} onDone={() => alerts.onOpenChange(false)} /></Modal>
          </>
        )
      }}</Loaded>
    </>
  )
}
