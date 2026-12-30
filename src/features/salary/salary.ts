import { addMonths, endOfMonth, startOfMonth, type ISODate } from "@/lib/date"
import type { Category } from "@/types/domain"

/** Salário é toda receita da categoria "Salário", inclusive as lançadas por outras telas. */
export const salaryCategory = (categories: Category[] | undefined) => {
  const income = (categories ?? []).filter((c) => c.kind === "income")
  return income.find((c) => c.name.trim().toLowerCase() === "salário") ?? income.find((c) => c.icon === "briefcase")
}

/** Mesmo dia em cada mês; onde ele não existe, usa o último dia (31 → 28/fev → 31/mar). */
export const salaryDates = (firstMonth: ISODate, day: number, months: number): ISODate[] =>
  Array.from({ length: months }, (_, i) => {
    const month = addMonths(startOfMonth(firstMonth), i), last = endOfMonth(month)
    return day >= Number(last.slice(8)) ? last : `${month.slice(0, 8)}${String(day).padStart(2, "0")}`
  })
