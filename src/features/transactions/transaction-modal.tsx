import { useEffect, useRef, useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"
import { DateField, FormModal, MoneyField, NumberField, Segmented, SelectField, SwitchField, TextareaField, TextField } from "@/components/shared/form"
import { useAccounts, useAction } from "@/hooks/queries"
import { useAccountOptions, useCategoryOptions } from "@/hooks/options"
import { today } from "@/lib/date"
import { FREQUENCIES } from "@/lib/recurrence"
import type { Kind, Transaction } from "@/types/domain"
import { saveTransaction, transactionSchema, type TransactionForm } from "./save"

export interface TransactionModalInput { kind?: Kind; edit?: Transaction; duplicate?: Transaction; pending?: boolean }

const LAST_ACCOUNT = "meusaldo:ultima-conta"

function Fields({ editing }: { editing?: Transaction }) {
  const { setValue, getValues, control } = useFormContext<TransactionForm>()
  const [mode, kind, situation, repeat, categoryId, accountId] = useWatch({ control, name: ["mode", "kind", "situation", "repeat", "category_id", "account_id"] })
  const dueDate = useWatch({ control, name: "due_date" })
  // A competência acompanha o vencimento até a pessoa escolher outra data para ela.
  const previousDue = useRef(dueDate)
  useEffect(() => {
    if (getValues("competence_date") === previousDue.current) setValue("competence_date", dueDate)
    previousDue.current = dueDate
  }, [dueDate, getValues, setValue])
  const categories = useCategoryOptions(kind, categoryId)
  const accounts = useAccountOptions(accountId)
  const expense = kind === "expense"
  const settledLabel = expense ? "Pago" : "Recebido"
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Segmented label="Tipo" className="flex-1" value={kind} options={[{ value: "expense", label: "Despesa" }, { value: "income", label: "Receita" }]}
          onChange={(v) => { if (v !== kind) { setValue("kind", v); setValue("category_id", null as never) } }} />
        {!editing && <Segmented label="Modo de cadastro" className="flex-1" value={mode} options={[{ value: "quick", label: "Rápido" }, { value: "full", label: "Completo" }]} onChange={(v) => { if (v === "full") setValue("due_date", getValues("competence_date")); setValue("mode", v) }} />}
      </div>
      <MoneyField name="amount" label="Valor" large autoFocus />
      <TextField name="description" label="Descrição" placeholder={expense ? "Ex.: Mercado do mês" : "Ex.: Salário"} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField name="category_id" label="Categoria" options={categories} />
        <SelectField name="account_id" label="Conta" options={accounts} emptyLabel="Definir depois" />
      </div>
      {mode === "quick" ? (
        <>
          <DateField name="competence_date" label="Data" />
          <SwitchField name="situation" on="settled" off="pending" label={expense ? "Já foi pago" : "Já foi recebido"}
            hint={situation === "settled" ? "Atualiza o saldo da conta." : "Fica pendente e aparece nos vencimentos."} />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <DateField name="due_date" label="Vencimento" />
            <DateField name="competence_date" label="Competência" hint="Mês em que conta no dashboard e nos relatórios. Acompanha o vencimento." />
            {situation === "settled" && <DateField name="paid_date" label={expense ? "Pagamento" : "Recebimento"} max={today()} />}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField name="situation" label="Status" options={[{ value: "pending", label: "Pendente" }, { value: "settled", label: settledLabel }, { value: "cancelled", label: "Cancelado" }]} />
            <TextField name="counterparty" label={expense ? "Favorecido" : "Origem"} placeholder={expense ? "Quem recebe" : "Quem paga"} />
          </div>
          {!editing && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SelectField name="repeat" label="Recorrência" options={[{ value: "none", label: "Não se repete" }, ...FREQUENCIES]} />
              {repeat !== "none" && <NumberField name="occurrences" label="Repetições" min={2} max={60} suffix="vezes" hint="Cada uma vira um lançamento próprio." />}
            </div>
          )}
          <TextareaField name="notes" label="Observações" />
          {editing?.recurrence_id && editing.recurrence_index! < editing.recurrence_total! && (
            <SelectField name="scope" label="Aplicar alterações" options={[{ value: "one", label: "Somente neste lançamento" }, { value: "following", label: "Neste e nos próximos pendentes" }]}
              hint="Datas e status mudam somente neste lançamento." />
          )}
        </>
      )}
    </>
  )
}

export function TransactionModal({ open, onOpenChange, input }: { open: boolean; onOpenChange: (open: boolean) => void; input: TransactionModalInput }) {
  const { edit, duplicate } = input
  const source = edit ?? duplicate
  const { data: accounts } = useAccounts()
  const [lastAccount] = useState(() => localStorage.getItem(LAST_ACCOUNT))
  const save = useAction((v: TransactionForm) => saveTransaction(v, edit), edit ? "Lançamento atualizado" : "Lançamento registrado")
  const active = (accounts ?? []).filter((a) => a.is_active)
  const now = today()
  const defaults: Partial<TransactionForm> = {
    mode: edit || duplicate || input.pending ? "full" : "quick",
    kind: source?.kind ?? input.kind ?? "expense",
    description: source?.description ?? "",
    amount: source?.amount ?? 0,
    category_id: source?.category_id ?? undefined,
    account_id: source ? source.account_id : ((active.find((a) => a.id === lastAccount) ?? active[0])?.id ?? null),
    competence_date: edit?.competence_date ?? now,
    due_date: edit?.due_date ?? now,
    paid_date: edit?.paid_date ?? now,
    situation: edit ? (edit.status === "paid" || edit.status === "received" ? "settled" : edit.status) : duplicate || input.pending ? "pending" : "settled",
    counterparty: source?.counterparty ?? "",
    notes: source?.notes ?? "",
    repeat: "none",
    occurrences: 12,
    scope: "one",
  }
  return (
    <FormModal
      open={open} onOpenChange={onOpenChange} wide
      title={edit ? "Editar lançamento" : duplicate ? "Duplicar lançamento" : input.pending ? (input.kind === "income" ? "Nova conta a receber" : "Nova conta a pagar") : "Novo lançamento"}
      schema={transactionSchema} defaults={defaults} submitLabel={edit ? "Salvar alterações" : "Registrar"}
      onSubmit={async (v) => { if (v.account_id) localStorage.setItem(LAST_ACCOUNT, v.account_id); await save.mutateAsync(v) }}
    >
      <Fields editing={edit} />
    </FormModal>
  )
}
