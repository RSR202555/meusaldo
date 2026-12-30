import * as z from "zod"
import { DateField, FormModal, MoneyField, SelectField, TextField, zod } from "@/components/shared/form"
import { useAccountOptions } from "@/hooks/options"
import { run, useAction } from "@/hooks/queries"
import { today } from "@/lib/date"
import { supabase } from "@/lib/supabase"

const schema = z.object({
  from_account_id: zod.id("Escolha a conta de origem"), to_account_id: zod.id("Escolha a conta de destino"),
  amount: zod.money, transfer_date: zod.date.refine((d) => d <= today(), "A data não pode ser futura"), notes: zod.optionalText(500),
}).refine((v) => v.from_account_id !== v.to_account_id, { path: ["to_account_id"], message: "Escolha uma conta diferente da origem" })

export function TransferModal({ open, onOpenChange, from }: { open: boolean; onOpenChange: (open: boolean) => void; from?: string }) {
  const accounts = useAccountOptions()
  const save = useAction((v: z.infer<typeof schema>) => run(supabase.from("transfers").insert(v)), "Transferência registrada")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title="Transferir entre contas" description="Não conta como receita nem como despesa."
      schema={schema} defaults={{ from_account_id: from, amount: 0, transfer_date: today(), notes: "" }} submitLabel="Transferir" onSubmit={save.mutateAsync}>
      <MoneyField name="amount" label="Valor" large autoFocus />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField name="from_account_id" label="De" options={accounts} />
        <SelectField name="to_account_id" label="Para" options={accounts} />
      </div>
      <DateField name="transfer_date" label="Data" max={today()} />
      <TextField name="notes" label="Observação" />
    </FormModal>
  )
}
