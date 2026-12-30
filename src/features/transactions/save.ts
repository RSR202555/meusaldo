import * as z from "zod"
import { zod } from "@/components/shared/form"
import { run } from "@/hooks/queries"
import { today } from "@/lib/date"
import { occurrence } from "@/lib/recurrence"
import { supabase } from "@/lib/supabase"
import type { Transaction } from "@/types/domain"

export const transactionSchema = z.object({
  mode: z.enum(["quick", "full"]),
  kind: z.enum(["income", "expense"]),
  description: zod.text("Descreva o lançamento"),
  amount: zod.money,
  category_id: zod.id("Escolha uma categoria"),
  account_id: zod.optionalId,
  competence_date: zod.date,
  due_date: zod.date,
  paid_date: z.string(),
  situation: z.enum(["pending", "settled", "cancelled"]),
  counterparty: zod.optionalText(120),
  notes: zod.optionalText(2000),
  repeat: z.enum(["none", "weekly", "biweekly", "monthly", "yearly"]),
  occurrences: z.number("Informe a quantidade").int().min(2, "Mínimo de 2").max(60, "Máximo de 60"),
  scope: z.enum(["one", "following"]),
}).superRefine((v, ctx) => {
  if (v.situation !== "settled") return
  if (!v.account_id) ctx.addIssue({ code: "custom", path: ["account_id"], message: v.kind === "expense" ? "De qual conta saiu o dinheiro?" : "Em qual conta entrou o dinheiro?" })
  const field = v.mode === "quick" ? "competence_date" : "paid_date"
  if (!v[field]) ctx.addIssue({ code: "custom", path: [field], message: "Informe uma data" })
  else if (v[field] > today()) ctx.addIssue({ code: "custom", path: [field], message: "A data não pode ser futura. Deixe como pendente." })
})
export type TransactionForm = z.infer<typeof transactionSchema>

export function toRows(v: TransactionForm) {
  const quick = v.mode === "quick"
  const settled = v.situation === "settled"
  const base = {
    kind: v.kind,
    description: v.description,
    amount: v.amount,
    category_id: v.category_id,
    account_id: v.account_id,
    competence_date: v.competence_date,
    due_date: quick ? v.competence_date : v.due_date,
    status: settled ? (v.kind === "expense" ? "paid" : "received") : v.situation,
    paid_date: settled ? (quick ? v.competence_date : v.paid_date) : null,
    counterparty: v.counterparty,
    notes: v.notes,
  }
  if (quick || v.repeat === "none") return [base]
  const frequency = v.repeat
  const recurrence_id = crypto.randomUUID()
  return Array.from({ length: v.occurrences }, (_, i) => ({
    ...base,
    competence_date: occurrence(v.competence_date, frequency, i),
    due_date: occurrence(v.due_date, frequency, i),
    // Só a primeira pode nascer paga; as próximas são compromissos futuros.
    ...(i > 0 && settled ? { status: "pending", paid_date: null } : {}),
    recurrence_id, recurrence_frequency: frequency, recurrence_index: i + 1, recurrence_total: v.occurrences,
  }))
}

export async function saveTransaction(v: TransactionForm, editing?: Transaction) {
  if (!editing) return run(supabase.from("transactions").insert(toRows(v)))
  const row = toRows({ ...v, repeat: "none" })[0]!
  await run(supabase.from("transactions").update(row).eq("id", editing.id))
  if (v.scope === "following" && editing.recurrence_id) {
    const { description, amount, category_id, account_id, counterparty, notes } = row
    await run(supabase.from("transactions").update({ description, amount, category_id, account_id, counterparty, notes })
      .eq("recurrence_id", editing.recurrence_id).gt("recurrence_index", editing.recurrence_index!).eq("status", "pending"))
  }
}

export async function deleteTransaction(t: Transaction, following: boolean) {
  if (following && t.recurrence_id)
    return run(supabase.from("transactions").delete().eq("recurrence_id", t.recurrence_id).gte("recurrence_index", t.recurrence_index!).eq("status", "pending"))
  return run(supabase.from("transactions").delete().eq("id", t.id))
}
