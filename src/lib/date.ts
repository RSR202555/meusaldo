/** Datas de negócio são sempre strings "AAAA-MM-DD", sem fuso, iguais às do banco. */
export type ISODate = string

const toISO = (d: Date) => d.toISOString().slice(0, 10)
const parse = (iso: ISODate) => new Date(`${iso.slice(0, 10)}T00:00:00Z`)

/** Hoje no fuso do Brasil, a mesma referência de app_today() no banco. */
export const today = (): ISODate => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())

export const addDays = (iso: ISODate, days: number): ISODate => {
  const d = parse(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return toISO(d)
}

/** Soma meses mantendo o dia; se ele não existir no destino, usa o último do mês. */
export const addMonths = (iso: ISODate, months: number): ISODate => {
  const d = parse(iso)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return toISO(d)
}

export const startOfMonth = (iso: ISODate): ISODate => `${iso.slice(0, 7)}-01`
export const endOfMonth = (iso: ISODate): ISODate => addDays(addMonths(startOfMonth(iso), 1), -1)
export const diffDays = (from: ISODate, to: ISODate) => Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000)

/** Primeiros dias de cada mês entre as datas, inclusive. */
export const monthsBetween = (from: ISODate, to: ISODate): ISODate[] => {
  const months: ISODate[] = []
  for (let m = startOfMonth(from); m <= to; m = addMonths(m, 1)) months.push(m)
  return months
}

const fmt = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options })
  return (iso: ISODate) => f.format(parse(iso))
}
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const longMonth = fmt({ month: "long", year: "numeric" })
const shortMonth = fmt({ month: "short", year: "2-digit" })
export const formatDate = fmt({ day: "2-digit", month: "2-digit", year: "numeric" })
export const formatDayMonth = (iso: ISODate) => fmt({ day: "2-digit", month: "short" })(iso).replace(".", "").replace(" de ", " ")
export const formatMonth = (iso: ISODate) => capitalize(longMonth(iso))
export const formatMonthShort = (iso: ISODate) => shortMonth(iso).replace(".", "").replace(" de ", "/")

/** "vence hoje", "em 3 dias", "há 2 dias" */
export const relativeDay = (iso: ISODate) => {
  const d = diffDays(today(), iso)
  if (d === 0) return "hoje"
  if (d === 1) return "amanhã"
  if (d === -1) return "ontem"
  return d > 0 ? `em ${d} dias` : `há ${-d} dias`
}
