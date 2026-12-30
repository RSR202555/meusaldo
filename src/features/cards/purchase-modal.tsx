import { useWatch } from "react-hook-form"
import * as z from "zod"
import { DateField, FormModal, MoneyField, NumberField, SelectField, TextareaField, TextField, zod } from "@/components/shared/form"
import { useCardOptions, useCategoryOptions } from "@/hooks/options"
import { byId, rpc, useAction, useCards } from "@/hooks/queries"
import { today } from "@/lib/date"
import { formatMoney, splitInstallments, sub } from "@/lib/money"
import type { CardPurchase } from "@/types/domain"

const schema = z.object({
  card_id: zod.id("Escolha o cartão"), description: zod.text("Descreva a compra"), amount: zod.money, category_id: zod.id("Escolha uma categoria"),
  purchase_date: zod.date, installments: z.number("Informe as parcelas").int().min(1, "Mínimo de 1").max(72, "Máximo de 72"), notes: zod.optionalText(2000),
}).refine((v) => v.amount >= v.installments * 0.01, { path: ["installments"], message: "Valor pequeno demais para tantas parcelas" })
type Values = z.infer<typeof schema>

function Fields({ edit }: { edit?: CardPurchase }) {
  const [cardId, amount, installments, categoryId] = useWatch<Values, ["card_id", "amount", "installments", "category_id"]>({ name: ["card_id", "amount", "installments", "category_id"] })
  const cardOptions = useCardOptions()
  const categories = useCategoryOptions("expense", categoryId)
  const card = byId(useCards().data).get(cardId)
  const parts = amount > 0 && installments >= 1 && installments <= 72 ? splitInstallments(amount, installments) : []
  const first = parts[0], last = parts.at(-1)
  const over = card && !edit && amount > card.available
  return (
    <>
      <MoneyField name="amount" label="Valor total" large autoFocus />
      <TextField name="description" label="Descrição" placeholder="Ex.: Tênis" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!edit && <SelectField name="card_id" label="Cartão" options={cardOptions} hint={card && `Disponível: ${formatMoney(card.available)}`} />}
        <SelectField name="category_id" label="Categoria" options={categories} />
        <DateField name="purchase_date" label="Data da compra" />
        <NumberField name="installments" label="Parcelas" min={1} max={72} suffix="vezes"
          hint={first !== undefined && installments > 1 ? (first === last ? `${installments}x de ${formatMoney(first)}` : `Primeiras de ${formatMoney(first)}, demais de ${formatMoney(last!)}`) : undefined} />
      </div>
      {over && <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">Esta compra passa {formatMoney(sub(amount, card.available))} do limite disponível.</p>}
      <TextareaField name="notes" label="Observações" />
    </>
  )
}

export function PurchaseModal({ open, onOpenChange, cardId, edit }: { open: boolean; onOpenChange: (open: boolean) => void; cardId?: string; edit?: CardPurchase }) {
  const cards = useCardOptions()
  const save = useAction((v: Values) => {
    const common = { p_description: v.description, p_amount: v.amount, p_category_id: v.category_id, p_purchase_date: v.purchase_date, p_installments: v.installments, p_notes: v.notes }
    return edit ? rpc("update_card_purchase", { p_id: edit.id, ...common }) : rpc("create_card_purchase", { p_card_id: v.card_id, ...common })
  }, edit ? "Compra atualizada" : "Compra registrada")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} wide title={edit ? "Editar compra" : "Compra no cartão"} schema={schema} submitLabel={edit ? "Salvar alterações" : "Registrar compra"} onSubmit={save.mutateAsync}
      description="As parcelas entram sozinhas nas faturas certas, conforme o dia de fechamento."
      defaults={{ card_id: edit?.card_id ?? cardId ?? cards[0]?.value, description: edit?.description ?? "", amount: edit?.amount ?? 0, category_id: edit?.category_id ?? undefined,
        purchase_date: edit?.purchase_date ?? today(), installments: edit?.installments_count ?? 1, notes: edit?.notes ?? "" }}>
      <Fields edit={edit} />
    </FormModal>
  )
}
