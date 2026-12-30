import { addMonths, endOfMonth, formatDate, formatMonth, startOfMonth, today, type ISODate } from "./date"

export type Preset = "onward" | "all" | "month" | "last" | "3m" | "6m" | "year" | "custom"
export interface Period { preset: Preset; from: ISODate; to: ISODate }

export const PRESETS: { value: Preset; label: string }[] = [
  { value: "month", label: "Este mês" },
  { value: "last", label: "Mês anterior" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "6m", label: "Últimos 6 meses" },
  { value: "year", label: "Este ano" },
  { value: "custom", label: "Personalizado" },
]

/** Sem limite de data: só para listas, porque os gráficos precisam de um intervalo fechado. */
export const LIST_PRESETS: typeof PRESETS = [{ value: "onward", label: "Deste mês em diante" }, { value: "all", label: "Todas as datas" }, ...PRESETS]
const FIRST = "1900-01-01", LAST = "2999-12-31"
export const isOpenEnded = (p: Period) => p.preset === "onward" || p.preset === "all"

export function presetPeriod(preset: Exclude<Preset, "custom">, now = today()): Period {
  const start = startOfMonth(now)
  switch (preset) {
    case "onward": return { preset, from: start, to: LAST }
    case "all": return { preset, from: FIRST, to: LAST }
    case "month": return { preset, from: start, to: endOfMonth(now) }
    case "last": return { preset, from: addMonths(start, -1), to: endOfMonth(addMonths(start, -1)) }
    case "3m": return { preset, from: addMonths(start, -2), to: endOfMonth(now) }
    case "6m": return { preset, from: addMonths(start, -5), to: endOfMonth(now) }
    case "year": return { preset, from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31` }
  }
}

export const isFullMonth = (p: Period) => p.from === startOfMonth(p.from) && p.to === endOfMonth(p.from)

/** Mês vizinho ao período. Se cair no mês atual ou no anterior, volta ao atalho certo. */
export function shiftMonth(p: Period, by: number, now = today()): Period {
  if (isOpenEnded(p)) return shiftMonth(presetPeriod("month", now), by, now)
  const base = startOfMonth(by > 0 ? p.to : p.from)
  const from = isFullMonth(p) ? addMonths(p.from, by) : addMonths(base, by)
  const next = { from, to: endOfMonth(from) }
  for (const preset of ["month", "last"] as const) {
    const candidate = presetPeriod(preset, now)
    if (candidate.from === next.from) return candidate
  }
  return { preset: "custom", ...next }
}

export const periodLabel = (p: Period) => {
  if (p.preset === "all") return "Todas as datas"
  if (p.preset === "onward") return `Desde ${formatMonth(p.from).toLowerCase()}`
  return isFullMonth(p) ? formatMonth(p.from) : `${formatDate(p.from)} a ${formatDate(p.to)}`
}
