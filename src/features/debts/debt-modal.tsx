import { useFormContext, useWatch } from "react-hook-form"
import * as z from "zod"
import { DateField, FormModal, MoneyField, NumberField, SelectField, SwitchField, TextareaField, TextField, zod } from "@/components/shared/form"
import { useAccountOptions, useCategoryOptions } from "@/hooks/options"
import { rpc, run, useAction } from "@/hooks/queries"
import { addMonths, today } from "@/lib/date"
import { debtKindOptions } from "@/lib/labels"
import { formatMoney, sub } from "@/lib/money"
import { supabase } from "@/lib/supabase"
import type { Debt } from "@/types/domain"

const kinds = z.enum(["loan", "financing", "personal", "renegotiation", "other"])
const editSchema = z.object({ name: zod.text("Dê um nome à dívida", 80), creditor: zod.optionalText(120), kind: kinds, interest_rate: z.number("Informe a taxa").min(0).max(999), category_id: zod.optionalId, notes: zod.optionalText(2000) })
const createSchema = editSchema.extend({
  original_amount: zod.money, installments: z.number("Informe as parcelas").int().min(1, "Mínimo de 1").max(480, "Máximo de 480"), installment_amount: zod.money, paid_installments: z.number("Informe a quantidade").int().min(0),
  start_date: zod.date, first_due_date: zod.date, deposit_account_id: zod.optionalId, count_as_expense: z.boolean(),
}).refine((v) => v.paid_installments <= v.installments, { path: ["paid_installments"], message: "Não pode passar do total de parcelas" })
  .refine((v) => v.first_due_date >= v.start_date, { path: ["first_due_date"], message: "Precisa ser depois da contratação" })
type CreateValues = z.infer<typeof createSchema>

const Basics = () => (
  <>
    <TextField name="name" label="Nome da dívida" placeholder="Ex.: Financiamento do carro" autoFocus />
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><TextField name="creditor" label="Credor" placeholder="Banco ou pessoa" /><SelectField name="kind" label="Tipo" options={debtKindOptions} /></div>
  </>
)

function CreateFields() {
  const { control } = useFormContext<CreateValues>()
  const [original, count, amount, asExpense] = useWatch({ control, name: ["original_amount", "installments", "installment_amount", "count_as_expense"] })
  const accounts = useAccountOptions(), categories = useCategoryOptions("expense")
  const total = Math.round((count || 0) * (amount || 0) * 100) / 100, cost = sub(total, original || 0)
  return (
    <>
      <Basics />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MoneyField name="original_amount" label="Valor original" /><NumberField name="interest_rate" label="Juros (informativo)" step={0.01} min={0} suffix="% a.m." />
        <NumberField name="installments" label="Número de parcelas" min={1} max={480} /><MoneyField name="installment_amount" label="Valor da parcela" hint={total > 0 ? `Total ${formatMoney(total)}${original > 0 && cost > 0 ? `, sendo ${formatMoney(cost)} de juros` : ""}` : undefined} />
        <DateField name="start_date" label="Data da contratação" /><DateField name="first_due_date" label="Vencimento da 1ª parcela" />
        <NumberField name="paid_installments" label="Parcelas já pagas" min={0} hint="Pagas antes de usar o MeuSaldo." />
        <SelectField name="deposit_account_id" label="Dinheiro caiu em qual conta?" options={accounts} emptyLabel="Nenhuma" hint="Soma ao saldo sem virar receita." />
      </div>
      <SwitchField name="count_as_expense" label="Contar parcelas como despesa" hint="Desligue se a compra original já foi lançada como despesa, para não contar duas vezes." />
      {asExpense && <SelectField name="category_id" label="Categoria das parcelas" options={categories} emptyLabel="Sem categoria" />}
      <TextareaField name="notes" label="Observações" />
    </>
  )
}

export function DebtModal({ open, onOpenChange, edit }: { open: boolean; onOpenChange: (open: boolean) => void; edit?: Debt }) {
  const categories = useCategoryOptions("expense", edit?.category_id)
  const create = useAction((v: CreateValues) => rpc("create_debt", {
    p_name: v.name, p_creditor: v.creditor, p_kind: v.kind, p_original_amount: v.original_amount, p_interest_rate: v.interest_rate, p_installments: v.installments, p_installment_amount: v.installment_amount, p_start_date: v.start_date,
    p_first_due_date: v.first_due_date, p_paid_installments: v.paid_installments, p_deposit_account_id: v.deposit_account_id, p_count_as_expense: v.count_as_expense, p_category_id: v.category_id, p_notes: v.notes,
  }), "Dívida registrada")
  const update = useAction((v: z.infer<typeof editSchema>) => run(supabase.from("debts").update(v).eq("id", edit!.id)), "Dívida atualizada")
  if (edit) return (
    <FormModal open={open} onOpenChange={onOpenChange} title="Editar dívida" schema={editSchema} onSubmit={update.mutateAsync} submitLabel="Salvar alterações" defaults={{ name: edit.name, creditor: edit.creditor, kind: edit.kind, interest_rate: edit.interest_rate, category_id: edit.category_id, notes: edit.notes }}>
      <Basics /><NumberField name="interest_rate" label="Juros (informativo)" step={0.01} min={0} suffix="% a.m." /><SelectField name="category_id" label="Categoria das parcelas" options={categories} emptyLabel="Sem categoria" /><TextareaField name="notes" label="Observações" />
    </FormModal>)
  return (
    <FormModal open={open} onOpenChange={onOpenChange} wide title="Nova dívida ou empréstimo" schema={createSchema} onSubmit={create.mutateAsync} submitLabel="Registrar dívida"
      defaults={{ name: "", creditor: "", kind: "loan", original_amount: 0, interest_rate: 0, installments: 12, installment_amount: 0, paid_installments: 0, start_date: today(), first_due_date: addMonths(today(), 1), deposit_account_id: null, count_as_expense: true, category_id: null, notes: "" }}><CreateFields /></FormModal>
  )
}
