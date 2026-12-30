import { Input } from "@/components/ui/input"
import { isOpenEnded, PRESETS, periodLabel, presetPeriod, shiftMonth, type Period, type Preset } from "@/lib/period"
import { Picker } from "./form"
import { Stepper } from "./ui"

export function PeriodPicker({ value, onChange, presets = PRESETS }: { value: Period; onChange: (period: Period) => void; presets?: typeof PRESETS }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Picker ariaLabel="Período" className="w-48 bg-panel" value={value.preset} options={presets}
        onChange={(v) => { const preset = v as Preset; onChange(preset === "custom" ? { ...(isOpenEnded(value) ? presetPeriod("month") : value), preset } : presetPeriod(preset)) }} />
      {value.preset === "custom" && (
        <div className="flex items-center gap-1.5">
          <Input type="date" aria-label="De" className="w-36 bg-panel" value={value.from} max={value.to}
            onChange={(e) => e.target.value && e.target.value <= value.to && onChange({ ...value, from: e.target.value })} />
          <span className="text-xs text-muted-foreground">a</span>
          <Input type="date" aria-label="Até" className="w-36 bg-panel" value={value.to} min={value.from}
            onChange={(e) => e.target.value && e.target.value >= value.from && onChange({ ...value, to: e.target.value })} />
        </div>
      )}
      <Stepper label={periodLabel(value)} onPrevious={() => onChange(shiftMonth(value, -1))} onNext={() => onChange(shiftMonth(value, 1))} />
    </div>
  )
}
