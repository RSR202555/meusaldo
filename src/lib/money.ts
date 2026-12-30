const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 })

export const formatMoney = (value: number) => brl.format(value === 0 ? 0 : value)
export const formatCompact = (value: number) => compact.format(value)
export const formatPercent = (value: number) => `${Math.round(value)}%`

/** Soma em centavos inteiros para não acumular erro de ponto flutuante. */
export const sum = (values: Iterable<number>) => {
  let cents = 0
  for (const v of values) cents += Math.round(v * 100)
  return cents / 100
}
export const sumBy = <T,>(items: readonly T[], pick: (item: T) => number) => sum(items.map(pick))
export const sub = (a: number, b: number) => sum([a, -b])

/** Prévia das parcelas, com a mesma regra do banco: centavos restantes nas primeiras. */
export function splitInstallments(amount: number, count: number): number[] {
  const cents = Math.round(amount * 100)
  const base = Math.floor(cents / count)
  const extra = cents - base * count
  return Array.from({ length: count }, (_, i) => (base + (i < extra ? 1 : 0)) / 100)
}
