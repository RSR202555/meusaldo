import { Minus, Pencil, Plus, Target, Trash2 } from "lucide-react"
import * as z from "zod"
import { useConfirm } from "@/components/shared/confirm"
import { ColorField, DateField, FormModal, Modal, MoneyField, SelectField, TextareaField, TextField, useModal, zod } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { EmptyState, Loaded, Meter, Money, PageHeader, Panel, Pill, RowMenu, Stat, StatStrip } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { useAccountOptions } from "@/hooks/options"
import { byId, rpc, run, useAccounts, useAction, useGoalEntries, useGoals } from "@/hooks/queries"
import { addMonths, diffDays, formatDate, formatMonth, today } from "@/lib/date"
import { GOAL_STATUS, goalStatusOptions } from "@/lib/labels"
import { formatMoney, formatPercent, sub, sumBy } from "@/lib/money"
import { supabase } from "@/lib/supabase"
import type { Goal, GoalEntry } from "@/types/domain"

const goalSchema = z.object({
  name: zod.text("Dê um nome à meta", 80), description: zod.optionalText(500), target_amount: zod.money, start_date: zod.date, deadline: zod.date.nullable(),
  account_id: zod.optionalId, color: z.string(), status: z.enum(["active", "paused", "completed", "cancelled"]),
}).refine((v) => !v.deadline || v.deadline >= v.start_date, { path: ["deadline"], message: "Precisa ser depois da data inicial" })
type GoalValues = z.infer<typeof goalSchema>

function GoalModal({ open, onOpenChange, edit }: { open: boolean; onOpenChange: (open: boolean) => void; edit?: Goal }) {
  const save = useAction((v: GoalValues) => run(edit ? supabase.from("goals").update(v).eq("id", edit.id) : supabase.from("goals").insert(v)), edit ? "Meta atualizada" : "Meta criada")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title={edit ? "Editar meta" : "Nova meta"} schema={goalSchema} onSubmit={save.mutateAsync} submitLabel={edit ? "Salvar alterações" : "Criar meta"}
      defaults={edit ? { name: edit.name, description: edit.description, target_amount: edit.target_amount, start_date: edit.start_date, deadline: edit.deadline, account_id: edit.account_id, color: edit.color, status: edit.status }
        : { name: "", description: "", target_amount: 0, start_date: today(), deadline: null, account_id: null, color: "#10B981", status: "active" }}>
      <TextField name="name" label="Nome da meta" placeholder="Ex.: Reserva de emergência" autoFocus />
      <MoneyField name="target_amount" label="Valor desejado" />
      <div className="grid grid-cols-2 gap-4"><DateField name="start_date" label="Data inicial" /><DateField name="deadline" label="Prazo (opcional)" optional /></div>
      <SelectField name="account_id" label="Conta vinculada" options={useAccountOptions(edit?.account_id)} emptyLabel="Nenhuma" hint="Os aportes ficam limitados ao saldo livre desta conta." />
      {edit && <SelectField name="status" label="Status" options={goalStatusOptions} />}
      <TextareaField name="description" label="Descrição" />
      <ColorField name="color" label="Cor" />
      {!edit && <p className="text-xs text-muted-foreground">Já tem algo guardado? Crie a meta e registre como primeiro aporte.</p>}
    </FormModal>
  )
}

const entrySchema = z.object({ amount: zod.money, date: zod.date.refine((d) => d <= today(), "A data não pode ser futura"), notes: zod.optionalText(500) })
function EntryModal({ open, onOpenChange, goal, kind }: { open: boolean; onOpenChange: (open: boolean) => void; goal: Goal; kind: GoalEntry["kind"] }) {
  const account = byId(useAccounts().data).get(goal.account_id ?? ""), deposit = kind === "deposit"
  const save = useAction((v: z.infer<typeof entrySchema>) => rpc("add_goal_entry", { p_goal_id: goal.id, p_kind: kind, p_amount: v.amount, p_date: v.date, p_notes: v.notes }), deposit ? "Aporte registrado" : "Retirada registrada")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title={deposit ? `Aporte em ${goal.name}` : `Retirada de ${goal.name}`} description="Reserva dinheiro que já está nas suas contas, sem alterar o saldo delas."
      schema={entrySchema} defaults={{ amount: 0, date: today(), notes: "" }} submitLabel={deposit ? "Registrar aporte" : "Registrar retirada"} onSubmit={save.mutateAsync}>
      <MoneyField name="amount" label="Valor" large autoFocus hint={deposit ? account && `Livre em ${account.name}: ${formatMoney(sub(account.balance, account.reserved))}` : `Acumulado: ${formatMoney(goal.current_amount)}`} />
      <DateField name="date" label="Data" max={today()} /><TextField name="notes" label="Observação" />
    </FormModal>
  )
}

/** Projeção pelo ritmo médio de aportes desde o início da meta. */
export function estimate(goal: Goal, now = today()): string {
  const left = sub(goal.target_amount, goal.current_amount)
  if (left <= 0) return "Valor alcançado"
  const months = Math.max(1, diffDays(goal.start_date, now) / 30.44), pace = goal.current_amount / months
  if (pace <= 0) return "Sem ritmo para estimar"
  const needed = Math.ceil(left / pace)
  return needed > 600 ? "Mais de 50 anos no ritmo atual" : `Previsão: ${formatMonth(addMonths(now, needed)).toLowerCase()}`
}

export default function GoalsPage() {
  const goals = useGoals(), entries = useGoalEntries(), accounts = byId(useAccounts().data)
  const modal = useModal<Goal>(), entry = useModal<{ goal: Goal; kind: GoalEntry["kind"] }>(), history = useModal<string>(), confirm = useConfirm()
  const remove = useAction((id: string) => run(supabase.from("goals").delete().eq("id", id)), "Meta excluída")
  const removeEntry = useAction((id: string) => rpc("delete_goal_entry", { p_id: id }), "Lançamento excluído")
  const list = goals.data ?? [], open = list.filter((g) => g.status !== "cancelled"), shown = list.find((g) => g.id === history.item)
  return (
    <>
      <PageHeader title="Metas financeiras" description="Separe o que você já tem para o que você quer."><Button onClick={() => modal.show()}>Nova meta</Button></PageHeader>
      <Loaded queries={[goals, entries]}>{() => list.length === 0 ? <Panel><EmptyState icon={Target} title="Qual é o próximo objetivo?" description="Reserva de emergência, viagem, um carro. Defina o valor e acompanhe cada aporte."><Button onClick={() => modal.show()}>Nova meta</Button></EmptyState></Panel> : (
        <>
          <StatStrip className="mb-4 grid-cols-2 lg:grid-cols-3"><Stat label="Acumulado" value={sumBy(open, (g) => g.current_amount)} tone="income" /><Stat label="Falta juntar" value={sumBy(open, (g) => Math.max(0, sub(g.target_amount, g.current_amount)))} /><Stat className="max-lg:col-span-2" label="Metas em andamento" value={String(list.filter((g) => g.status === "active").length)} /></StatStrip>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">{list.map((g) => {
            const percent = (g.current_amount / g.target_amount) * 100, left = sub(g.target_amount, g.current_amount), late = g.status === "active" && g.deadline && g.deadline < today() && left > 0
            const perMonth = g.deadline && left > 0 && g.deadline > today() ? left / Math.max(1, diffDays(today(), g.deadline) / 30.44) : null
            return (
              <li key={g.id} className="flex flex-col rounded-xl border bg-card p-4">
                <div className="flex items-start gap-3"><EntityIcon icon="piggy-bank" color={g.color} />
                  <div className="min-w-0 flex-1"><p className="flex items-center gap-2 font-medium"><span className="truncate">{g.name}</span>{g.status !== "active" ? <Pill tone={g.status === "completed" ? "green" : "neutral"}>{GOAL_STATUS[g.status]}</Pill> : late ? <Pill tone="red">Prazo vencido</Pill> : left <= 0 && <Pill tone="green">Alcançada</Pill>}</p>
                    <p className="truncate text-xs text-muted-foreground">{accounts.get(g.account_id ?? "")?.name ?? "Sem conta vinculada"}{g.deadline && ` · até ${formatDate(g.deadline)}`}</p></div>
                  <RowMenu label={g.name} actions={[{ label: "Ver lançamentos", icon: Target, onSelect: () => history.show(g.id) }, { label: "Editar", icon: Pencil, onSelect: () => modal.show(g) },
                    { label: "Excluir", icon: Trash2, danger: true, onSelect: () => void confirm({ title: `Excluir ${g.name}?`, description: "A meta e seus aportes somem. O dinheiro continua nas suas contas, agora livre.", confirm: "Excluir", danger: true }).then((ok) => { if (ok) remove.mutate(g.id) }) }]} /></div>
                {g.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{g.description}</p>}
                <div className="mt-4 flex items-baseline justify-between gap-3"><span><Money value={g.current_amount} className="text-lg font-semibold tracking-tight" /><span className="text-sm text-muted-foreground"> de <Money value={g.target_amount} /></span></span><span className="text-sm font-medium tabular-nums">{formatPercent(percent)}</span></div>
                <Meter className="my-2.5" label={`Progresso de ${g.name}`} value={g.current_amount} max={g.target_amount} color={g.color} />
                <p className="text-xs text-muted-foreground">{left > 0 && <>Faltam <Money value={left} /> · </>}{estimate(g)}{perMonth && <> · guarde <Money value={Math.ceil(perMonth * 100) / 100} />/mês para cumprir o prazo</>}</p>
                {g.status !== "cancelled" && <div className="mt-auto flex gap-2 pt-4"><Button size="sm" variant="secondary" onClick={() => entry.show({ goal: g, kind: "deposit" })}><Plus /> Aporte</Button><Button size="sm" variant="ghost" disabled={g.current_amount <= 0} onClick={() => entry.show({ goal: g, kind: "withdraw" })}><Minus /> Retirada</Button></div>}
              </li>)
          })}</ul>
        </>
      )}</Loaded>
      <GoalModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} edit={modal.item} />
      {entry.item && <EntryModal key={`e${entry.key}`} open={entry.open} onOpenChange={entry.onOpenChange} {...entry.item} />}
      {shown && <Modal open={history.open} onOpenChange={history.onOpenChange} title={shown.name} description="Aportes e retiradas">
        {(() => { const rows = (entries.data ?? []).filter((e) => e.goal_id === shown.id); return rows.length === 0 ? <EmptyState icon={Target} title="Nenhum aporte ainda" /> : <ul className="divide-y">{rows.map((e) => (
          <li key={e.id} className="flex items-center gap-3 py-2"><div className="min-w-0 flex-1"><p className="text-sm">{e.kind === "deposit" ? "Aporte" : "Retirada"}</p><p className="truncate text-xs text-muted-foreground">{formatDate(e.entry_date)}{e.notes && ` · ${e.notes}`}</p></div>
            <Money value={e.kind === "deposit" ? e.amount : -e.amount} signed tone="auto" className="text-sm font-medium" /><Button variant="ghost" size="icon-sm" aria-label="Excluir lançamento" disabled={removeEntry.isPending} onClick={() => void confirm({ title: "Excluir lançamento da meta?", description: "O valor acumulado será recalculado. O saldo das contas não muda.", confirm: "Excluir", danger: true }).then((ok) => { if (ok) removeEntry.mutate(e.id) })}><Trash2 /></Button></li>))}</ul> })()}
      </Modal>}
    </>
  )
}
