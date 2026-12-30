import * as z from "zod"
import { ColorField, FormModal, MoneyField, NumberField, SelectField, SwitchField, TextField, zod } from "@/components/shared/form"
import { run, useAction } from "@/hooks/queries"
import { cardBrandOptions } from "@/lib/labels"
import { supabase } from "@/lib/supabase"
import type { CreditCard } from "@/types/domain"

const day = z.number("Informe o dia").int().min(1, "De 1 a 31").max(31, "De 1 a 31")
const schema = z.object({
  name: zod.text("Dê um nome ao cartão", 60), institution: zod.optionalText(60), brand: z.enum(["visa", "mastercard", "elo", "amex", "hipercard", "other"], "Escolha a bandeira"),
  credit_limit: z.number().min(0), closing_day: day, due_day: day, color: z.string(), is_active: z.boolean(),
}).refine((v) => v.closing_day !== v.due_day, { path: ["due_day"], message: "Precisa ser diferente do fechamento" })
type Values = z.infer<typeof schema>

export function CardModal({ open, onOpenChange, edit }: { open: boolean; onOpenChange: (open: boolean) => void; edit?: CreditCard }) {
  const save = useAction((v: Values) => run(edit ? supabase.from("credit_cards").update(v).eq("id", edit.id) : supabase.from("credit_cards").insert(v)), edit ? "Cartão atualizado" : "Cartão criado")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title={edit ? "Editar cartão" : "Novo cartão"} schema={schema} onSubmit={save.mutateAsync} submitLabel={edit ? "Salvar alterações" : "Criar cartão"}
      defaults={edit ? { name: edit.name, institution: edit.institution, brand: edit.brand, credit_limit: edit.credit_limit, closing_day: edit.closing_day, due_day: edit.due_day, color: edit.color, is_active: edit.is_active }
        : { name: "", institution: "", brand: "mastercard", credit_limit: 0, color: "#8B3FD9", is_active: true }}>
      <TextField name="name" label="Nome do cartão" placeholder="Ex.: Nubank Ultravioleta" autoFocus />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><TextField name="institution" label="Instituição" /><SelectField name="brand" label="Bandeira" options={cardBrandOptions} /></div>
      <MoneyField name="credit_limit" label="Limite total" />
      <div className="grid grid-cols-2 gap-4"><NumberField name="closing_day" label="Dia de fechamento" min={1} max={31} /><NumberField name="due_day" label="Dia de vencimento" min={1} max={31} /></div>
      <p className="-mt-2 text-xs text-muted-foreground">Compras feitas no dia do fechamento entram na fatura seguinte.{edit && " Mudanças de dia valem só para faturas ainda abertas."}</p>
      <ColorField name="color" label="Cor" />
      {edit && <SwitchField name="is_active" label="Cartão ativo" hint="Inativo não recebe novas compras; as faturas continuam." />}
    </FormModal>
  )
}
