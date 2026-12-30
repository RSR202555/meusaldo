import type { Category, Kind, LedgerSummaryRow } from "@/types/domain"
import { monthsBetween, type ISODate } from "./date"
import { sub, sumBy } from "./money"

export interface Totals { income: number; expense: number; result: number; incomePending: number; expensePending: number; expenseCard: number }

export function totals(rows: LedgerSummaryRow[]): Totals {
  const pick = (kind: Kind, key: "total" | "pending" | "card") => sumBy(rows.filter((r) => r.kind === kind), (r) => r[key])
  const income = pick("income", "total"), expense = pick("expense", "total")
  return { income, expense, result: sub(income, expense), incomePending: pick("income", "pending"), expensePending: pick("expense", "pending"), expenseCard: pick("expense", "card") }
}

/** Uma linha por mês do intervalo, inclusive meses sem lançamentos. */
export function byMonth(rows: LedgerSummaryRow[], from: ISODate, to: ISODate) {
  return monthsBetween(from, to).map((month) => ({ month, ...totals(rows.filter((r) => r.month === month)) }))
}

export function byCategory(rows: LedgerSummaryRow[], kind: Kind, categories: Map<string, Category>) {
  const sums = new Map<string, number[]>()
  for (const r of rows) if (r.kind === kind) sums.set(r.category_id ?? "", [...(sums.get(r.category_id ?? "") ?? []), r.total])
  return [...sums].map(([id, values]) => {
    const c = categories.get(id)
    return { id: id || "none", label: c?.name ?? "Sem categoria", icon: c?.icon ?? "tag", color: c?.color ?? "#94A39A", value: sumBy(values, (v) => v) }
  }).sort((a, b) => b.value - a.value)
}
