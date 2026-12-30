import { useWatch } from "react-hook-form"
import * as z from "zod"
import { FormModal, MoneyField, NumberField, SelectField, TextField, zod } from "@/components/shared/form"
import { useAccountOptions } from "@/hooks/options"
import { run, useAction, useCategories, useSalaries } from "@/hooks/queries"
import { addMonths, formatDate, formatMonth, startOfMonth, today } from "@/lib/date"
import { formatMoney, sum } from "@/lib/money"
import { supabase } from "@/lib/supabase"
import { salaryCategory, salaryDates } from "./salary"

const schema = z.object({
  amount: zod.money, description: zod.text("Dê um nome", 160), day: z.number("Informe o dia").int().min(1, "De 1 a 31").max(31, "De 1 a 31"),
  month: zod.date, months: z.number("Informe a quantidade").int().min(1, "Mínimo de 1").max(60, "Máximo de 60"), account_id: zod.id("Escolha a conta"),
})
type Values = z.infer<typeof schema>

function Fields() {
  const [amount, day, month, months] = useWatch<Values, ["amount", "day", "month", "months"]>({ name: ["amount", "day", "month", "months"] })
  const accounts = useAccountOptions(), now = startOfMonth(today())
  const existing = useSalaries(salaryCategory(useCategories().data)?.id)
  const valid = Number.isInteger(day) && day >= 1 && day <= 31 && Number.isInteger(months) && months >= 1 && months <= 60
  const dates = valid ? salaryDates(month, day, months) : [], first = dates[0], last = dates.at(-1)
  const covered = new Set(dates.map(startOfMonth))
  const repeated = (existing.data ?? []).filter((t) => covered.has(startOfMonth(t.due_date))).length
  return (
    <>
      <MoneyField name="amount" label="Valor que cai na conta" large autoFocus />
      <div className="grid grid-cols-2 gap-4">
        <NumberField name="day" label="Dia do recebimento" min={1} max={31} />
        <NumberField name="months" label="Por quantos meses" min={1} max={60} suffix="meses" />
        <SelectField name="month" label="Primeiro mês" options={Array.from({ length: 14 }, (_, i) => addMonths(now, i - 1)).map((m) => ({ value: m, label: formatMonth(m) }))} />
        <SelectField name="account_id" label="Conta" options={accounts} />
      </div>
      <TextField name="description" label="Nome" hint="Recebe em duas partes? Cadastre uma de cada vez, como Adiantamento e Salário." />
      {amount > 0 && first && last && <p role="status" className="rounded-lg border bg-card px-3 py-2 text-xs text-muted-foreground">
        {dates.length === 1 ? `1 recebimento de ${formatMoney(amount)} em ${formatDate(first)}.` : `${dates.length} recebimentos de ${formatMoney(amount)}, de ${formatDate(first)} a ${formatDate(last)}. Total de ${formatMoney(sum(dates.map(() => amount)))}.`}</p>}
      {repeated > 0 && <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">Já {repeated === 1 ? "existe 1 salário" : `existem ${repeated} salários`} nesses meses. Este será somado, não vai substituir.</p>}
    </>
  )
}

export function SalaryModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const category = salaryCategory(useCategories().data), accounts = useAccountOptions()
  const save = useAction((v: Values) => {
    if (!category) throw Object.assign(new Error("Crie antes uma categoria de receita chamada Salário."), { code: "P0001" })
    const recurrence_id = crypto.randomUUID()
    return run(supabase.from("transactions").insert(salaryDates(v.month, v.day, v.months).map((date, i) => ({
      kind: "income", description: v.description, amount: v.amount, category_id: category.id, account_id: v.account_id,
      competence_date: date, due_date: date, status: "pending",
      ...(v.months > 1 ? { recurrence_id, recurrence_frequency: "monthly", recurrence_index: i + 1, recurrence_total: v.months } : {}),
    }))))
  }, "Salário cadastrado")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title="Cadastrar salário" schema={schema} onSubmit={save.mutateAsync} submitLabel="Cadastrar"
      description="Informe uma vez e o app lança todos os meses. O saldo só aumenta quando você confirmar o recebimento."
      defaults={{ amount: 0, description: "Salário", month: addMonths(startOfMonth(today()), 1), months: 12, account_id: accounts[0]?.value }}>
      <Fields />
    </FormModal>
  )
}
