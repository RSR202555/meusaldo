import type { Frequency } from "@/types/domain"
import { addDays, addMonths, type ISODate } from "./date"

export const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: "weekly", label: "Semanal" },
  { value: "biweekly", label: "Quinzenal" },
  { value: "monthly", label: "Mensal" },
  { value: "yearly", label: "Anual" },
]

/** Calcula sempre a partir da data inicial: 31/jan → 28/fev → 31/mar. */
export const occurrence = (start: ISODate, frequency: Frequency, index: number): ISODate => {
  switch (frequency) {
    case "weekly": return addDays(start, 7 * index)
    case "biweekly": return addDays(start, 14 * index)
    case "monthly": return addMonths(start, index)
    case "yearly": return addMonths(start, 12 * index)
  }
}
export const buildOccurrences = (start: ISODate, frequency: Frequency, count: number) =>
  Array.from({ length: count }, (_, i) => occurrence(start, frequency, i))
