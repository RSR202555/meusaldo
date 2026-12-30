import * as z from "zod"
import { ColorField, DateField, FormModal, IconField, MoneyField, SelectField, SwitchField, TextField, zod } from "@/components/shared/form"
import { ACCOUNT_ICONS } from "@/components/shared/icons"
import { run, useAction } from "@/hooks/queries"
import { today } from "@/lib/date"
import { accountTypeOptions } from "@/lib/labels"
import { supabase } from "@/lib/supabase"
import type { Account } from "@/types/domain"

const schema = z.object({
  name: zod.text("Dê um nome à conta", 60), institution: zod.optionalText(60), type: z.enum(["checking", "savings", "wallet", "cash", "investment", "other"], "Escolha o tipo"),
  initial_balance: z.number(), initial_balance_date: zod.date.refine((d) => d <= today(), "A data não pode ser futura"), color: z.string(), icon: z.string(), is_active: z.boolean(),
})
type Values = z.infer<typeof schema>

export function AccountModal({ open, onOpenChange, edit }: { open: boolean; onOpenChange: (open: boolean) => void; edit?: Account }) {
  const save = useAction((v: Values) => run(edit ? supabase.from("accounts").update(v).eq("id", edit.id) : supabase.from("accounts").insert(v)), edit ? "Conta atualizada" : "Conta criada")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title={edit ? "Editar conta" : "Nova conta"} schema={schema} onSubmit={save.mutateAsync} submitLabel={edit ? "Salvar alterações" : "Criar conta"}
      defaults={edit ? { name: edit.name, institution: edit.institution, type: edit.type, initial_balance: edit.initial_balance, initial_balance_date: edit.initial_balance_date, color: edit.color, icon: edit.icon, is_active: edit.is_active }
        : { name: "", institution: "", type: "checking", initial_balance: 0, initial_balance_date: today(), color: "#10B981", icon: "landmark", is_active: true }}>
      <TextField name="name" label="Nome da conta" placeholder="Ex.: Nubank" autoFocus />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField name="institution" label="Instituição financeira" />
        <SelectField name="type" label="Tipo de conta" options={accountTypeOptions} />
        <MoneyField name="initial_balance" label="Saldo inicial" allowNegative />
        <DateField name="initial_balance_date" label="Data do saldo inicial" max={today()} />
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">O que foi pago ou recebido antes desta data não altera o saldo, pois já está incluído nele.</p>
      <ColorField name="color" label="Cor" />
      <IconField name="icon" label="Ícone" icons={ACCOUNT_ICONS} />
      {edit && <SwitchField name="is_active" label="Conta ativa" hint="Contas inativas somem dos formulários, mas o histórico e o saldo continuam." />}
    </FormModal>
  )
}
