import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { formatMonth, formatMonthShort } from "@/lib/date"
import { formatCompact, formatMoney, formatPercent, sumBy } from "@/lib/money"
import { cn } from "@/lib/utils"
import { EntityIcon } from "./icons"

/* Verde/vermelho da marca validados para daltonismo sobre #19221E; mesmo assim, toda série tem legenda e tooltip com nome. */
export const INCOME = "#10B981"
export const EXPENSE = "#EF4444"
const NEUTRAL = "#338CED"

export interface Series { key: string; label: string; color: string }
type Datum = { month: string } & Record<string, number | string>

interface TipProps { active?: boolean; label?: unknown; payload?: readonly { payload?: unknown }[]; series: Series[] }
function Tip({ active, label, payload, series }: TipProps) {
  const row = payload?.[0]?.payload as Datum | undefined
  if (!active || !row) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-xl">
      <p className="mb-1.5 font-medium">{formatMonth(String(label))}</p>
      {series.map((s) => (
        <p key={s.key} className="flex items-center gap-2 py-0.5"><span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
          <span className="text-muted-foreground">{s.label}</span><span className="ml-auto pl-4 font-medium tabular-nums">{formatMoney(Number(row[s.key]))}</span></p>))}
    </div>
  )
}

export const Legend = ({ series }: { series: Series[] }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />{s.label}</li>)}</ul>
)

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const
const xAxis = <XAxis dataKey="month" tickFormatter={formatMonthShort} {...axis} dy={6} minTickGap={16} />
const yAxis = <YAxis tickFormatter={formatCompact} {...axis} width={44} />
const grid = <CartesianGrid vertical={false} stroke="var(--border)" />
const margin = { top: 8, right: 8, bottom: 4, left: 0 }

export function MonthlyBars({ data, series, height = 220, label }: { data: Datum[]; series: Series[]; height?: number; label: string }) {
  return (
    <figure aria-label={label}>
      {series.length > 1 && <Legend series={series} />}
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={margin} barGap={2} maxBarSize={22}>
          {grid}{xAxis}{yAxis}
          <Tooltip cursor={{ fill: "var(--accent)", opacity: 0.6 }} content={(p) => <Tip {...(p as object)} series={series} />} />
          {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} animationDuration={400} />)}
        </BarChart>
      </ResponsiveContainer>
    </figure>
  )
}

/** Resultado do mês: acima de zero sobrou, abaixo faltou. */
export function ResultBars({ data, height = 220 }: { data: Datum[]; height?: number }) {
  const series = [{ key: "result", label: "Resultado", color: "var(--muted-foreground)" }]
  return (
    <figure aria-label="Resultado financeiro por mês">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={margin} maxBarSize={28}>
          {grid}{xAxis}{yAxis}<ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
          <Tooltip cursor={{ fill: "var(--accent)", opacity: 0.6 }} content={(p) => <Tip {...(p as object)} series={series} />} />
          <Bar dataKey="result" radius={4} animationDuration={400}>{data.map((d) => <Cell key={d.month} fill={Number(d.result) < 0 ? EXPENSE : INCOME} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  )
}

export function Trend({ data, dataKey, name, height = 220, color = INCOME, bare }: { data: Datum[]; dataKey: string; name: string; height?: number; color?: string; bare?: boolean }) {
  const id = `trend-${dataKey}`
  return (
    <figure aria-label={`${name} ao longo do tempo`}>
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={margin}>
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.18} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient></defs>
          {!bare && grid}{xAxis}{yAxis}
          <Tooltip cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} content={(p) => <Tip {...(p as object)} series={[{ key: dataKey, label: name, color }]} />} />
          <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} fill={`url(#${id})`} dot={data.length < 3 ? { r: 4, fill: color, strokeWidth: 0 } : false}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} animationDuration={400} />
        </AreaChart>
      </ResponsiveContainer>
    </figure>
  )
}

export interface RankItem { id: string; label: string; icon: string; color: string; value: number }
/** Ranking em barras horizontais: comprimento compara melhor que fatias de pizza. */
export function Ranking({ items, limit }: { items: RankItem[]; limit?: number }) {
  const total = sumBy(items, (i) => i.value), max = Math.max(...items.map((i) => i.value), 0)
  let shown = items
  if (limit && items.length > limit) {
    const rest = items.slice(limit - 1)
    shown = [...items.slice(0, limit - 1), { id: "rest", label: `Outras ${rest.length}`, icon: "tag", color: "#94A39A", value: sumBy(rest, (i) => i.value) }]
  }
  return (
    <ul className="space-y-3">{shown.map((i) => (
      <li key={i.id} className="flex items-center gap-3">
        <EntityIcon icon={i.icon} color={i.color} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm"><span className="truncate">{i.label}</span>
            <span className="shrink-0 tabular-nums"><span className="font-medium">{formatMoney(i.value)}</span><span className="ml-2 inline-block w-9 text-right text-xs text-muted-foreground">{formatPercent((i.value / total) * 100)}</span></span></div>
          <div className="h-1.5 rounded-full bg-border"><div className="h-full rounded-full bg-primary/80" style={{ width: `${max ? Math.min(100, (i.value / max) * 100) : 0}%` }} /></div>
        </div>
      </li>))}</ul>
  )
}

/** Proporção do todo em uma única barra segmentada. */
export function Distribution({ parts }: { parts: (Series & { value: number })[] }) {
  const total = sumBy(parts, (p) => p.value)
  const visible = parts.filter((p) => p.value > 0)
  return (
    <figure aria-label="Distribuição dos gastos">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">{visible.map((p) => <div key={p.key} title={`${p.label}: ${formatMoney(p.value)}`} style={{ flexGrow: p.value, backgroundColor: p.color }} className="min-w-1" />)}</div>
      <ul className="mt-4 divide-y text-sm">{parts.map((p) => (
        <li key={p.key} className="flex items-center gap-2 py-2"><span className="size-2 rounded-full" style={{ backgroundColor: p.color }} /><span className={cn("flex-1", !p.value && "text-muted-foreground")}>{p.label}</span>
          <span className="font-medium tabular-nums">{formatMoney(p.value)}</span><span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{formatPercent(total ? (p.value / total) * 100 : 0)}</span></li>))}</ul>
    </figure>
  )
}
export const DISTRIBUTION_COLORS = [NEUTRAL, "#E76624", "#00A888"] as const
