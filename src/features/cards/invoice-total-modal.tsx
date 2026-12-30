import { useWatch } from "react-hook-form"
import * as z from "zod"
import { FormModal, MoneyField, SelectField, zod } from "@/components/shared/form"
import { useCardOptions, useCategoryOptions } from "@/hooks/options"
import { rpc, useAction, useCategories, useInvoices, usePurchases } from "@/hooks/queries"
import { addMonths, formatDate, formatMonth, startOfMonth, today, type ISODate } from "@/lib/date"
import { formatMoney, sub } from "@/lib/money"
import type { CreditCard } from "@/types/domain"

const schema = z.object({ card_id: zod.id("Escolha o cartão"), month: zod.date, total: zod.money, category_id: zod.id("Escolha uma categoria") })
type Values = z.infer<typeof schema>

export interface InvoiceTotalInput { cardId?: string; month?: ISODate; total?: number; categoryId?: string | null }

/** Mês do próximo vencimento do cartão. */
export const nextDueMonth = (card: Pick<CreditCard, "due_day"> | undefined, now = today()): ISODate =>
  card && Number(now.slice(8)) > card.due_day ? addMonths(startOfMonth(now), 1) : startOfMonth(now)

function Fields({ fixedCard, month: initial }: { fixedCard: boolean; month: ISODate }) {
  const [cardId, month, total, categoryId] = useWatch<Values, ["card_id", "month", "total", "category_id"]>({ name: ["card_id", "month", "total", "category_id"] })
  const cards = useCardOptions(), categories = useCategoryOptions("expense", categoryId)
  const invoices = useInvoices(), purchases = usePurchases(cardId)
  const now = startOfMonth(today())
  const months = [...new Set([initial, ...Array.from({ length: 19 }, (_, i) => addMonths(now, i - 6))])].sort()
  const invoice = invoices.data?.find((i) => i.card_id === cardId && startOfMonth(i.due_date) === month)
  const direct = invoice ? (purchases.data?.find((p) => p.invoice_id === invoice.id)?.amount ?? 0) : 0
  const detailed = invoice && purchases.data ? sub(invoice.total, direct) : 0
  return (
    <>
      <MoneyField name="total" label="Valor total da fatura" large autoFocus />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!fixedCard && <SelectField name="card_id" label="Cartão" options={cards} className="sm:col-span-2" />}
        <SelectField name="month" label="Mês do vencimento" options={months.map((m) => ({ value: m, label: formatMonth(m) }))} hint={invoice && `Vence em ${formatDate(invoice.due_date)}`} />
        <SelectField name="category_id" label="Categoria" options={categories} />
      </div>
      {direct > 0 && <p className="text-xs text-muted-foreground">Esta fatura está com {formatMoney(invoice!.total)}. O novo valor substitui o atual.</p>}
      {detailed > 0 && (total > 0 && total < detailed
        ? <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">As compras já lançadas somam {formatMoney(detailed)}, mais que o valor informado.</p>
        : <p role="status" className="rounded-lg border bg-card px-3 py-2 text-xs text-muted-foreground">Já há {formatMoney(detailed)} em compras nesta fatura.{total > detailed && ` Só a diferença, ${formatMoney(sub(total, detailed))}, será lançada, sem contar em dobro.`}</p>)}
    </>
  )
}

export function InvoiceTotalModal({ open, onOpenChange, input = {}, cards }: { open: boolean; onOpenChange: (open: boolean) => void; input?: InvoiceTotalInput; cards: CreditCard[] }) {
  const { data: categories } = useCategories()
  const save = useAction((v: Values) => rpc("set_invoice_total", { p_card_id: v.card_id, p_due_month: v.month, p_total: v.total, p_category_id: v.category_id }), "Valor da fatura salvo")
  const card = cards.find((c) => c.id === input.cardId) ?? cards.find((c) => c.is_active)
  const month = input.month ? startOfMonth(input.month) : nextDueMonth(card)
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title="Valor da fatura" schema={schema} onSubmit={save.mutateAsync} submitLabel="Salvar valor"
      description="Informe só o total, sem lançar compra por compra. Ele conta como despesa no mês do vencimento."
      defaults={{ card_id: card?.id, month, total: input.total ?? 0, category_id: input.categoryId ?? categories?.find((c) => c.kind === "expense" && c.is_active && c.name === "Outros")?.id }}>
      <Fields fixedCard={Boolean(input.cardId)} month={month} />
    </FormModal>
  )
}
