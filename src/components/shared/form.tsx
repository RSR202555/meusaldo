import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { useId, useState, type ReactNode } from "react"
import { Controller, FormProvider, useForm, useFormContext, type DefaultValues, type FieldValues, type Resolver } from "react-hook-form"
import * as z from "zod"
import pt from "zod/v4/locales/pt.js"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { COLORS } from "@/lib/labels"
import { formatMoney } from "@/lib/money"
import { cn } from "@/lib/utils"
import { EntityIcon, ICONS } from "./icons"

z.config(pt())

export const zod = {
  text: (message: string, max = 160) => z.string().trim().min(1, message).max(max, `Use no máximo ${max} caracteres`),
  optionalText: (max = 160) => z.string().trim().max(max, `Use no máximo ${max} caracteres`),
  money: z.number("Informe um valor").positive("Informe um valor maior que zero").max(999_999_999_999, "Valor alto demais"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data"),
  id: (message: string) => z.string(message).min(1, message),
  optionalId: z.string().nullable(),
}

export interface Option { value: string; label: string; icon?: string; color?: string }

interface FormProps<T extends FieldValues> {
  schema: z.ZodType<T>
  defaults: DefaultValues<NoInfer<T>>
  onSubmit: (values: T) => Promise<unknown>
  submitLabel?: string
  children: ReactNode
  onCancel?: () => void
}

/** Se onSubmit falhar, o formulário continua aberto com os dados (o aviso já foi exibido por useAction). */
export function Form<T extends FieldValues>({ schema, defaults, onSubmit, submitLabel = "Salvar", children, onCancel }: FormProps<T>) {
  const form = useForm<T>({ resolver: zodResolver(schema as never) as unknown as Resolver<T>, defaultValues: defaults })
  const submit = form.handleSubmit(async (values) => { try { await onSubmit(values as T) } catch { /* tratado em useAction */ } })
  const { isSubmitting } = form.formState
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={(e) => { e.stopPropagation(); void submit(e) }} className="grid grid-cols-1 gap-4">
        {children}
        <div className="mt-1 flex justify-end gap-2">
          {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>}
          <Button type="submit" disabled={isSubmitting} className={cn(!onCancel && "w-full")}>{isSubmitting && <Loader2 className="animate-spin" />}{submitLabel}</Button>
        </div>
      </form>
    </FormProvider>
  )
}

export function Modal({ open, onOpenChange, title, description, wide, children }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: ReactNode; wide?: boolean; children: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn(
          "max-h-[92dvh] overflow-y-auto bg-panel p-5",
          // No celular vira uma folha presa à base da tela, ao alcance do polegar.
          "max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        <DialogHeader className="text-left">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

export function FormModal<T extends FieldValues>({ open, onOpenChange, title, description, wide, onSubmit, ...form }: FormProps<T> & {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: ReactNode; wide?: boolean
}) {
  return (
    <Modal {...{ open, onOpenChange, title, description, wide }}>
      <Form {...form} onCancel={() => onOpenChange(false)} onSubmit={async (values) => { await onSubmit(values); onOpenChange(false) }} />
    </Modal>
  )
}

interface FieldProps { name: string; label: string; hint?: ReactNode; className?: string }
interface Render { value: any; onChange: (value: unknown) => void; onBlur: () => void; id: string; invalid: boolean; describedBy?: string } // eslint-disable-line @typescript-eslint/no-explicit-any

function Field({ name, label, hint, className, render }: FieldProps & { render: (field: Render) => ReactNode }) {
  const { control } = useFormContext()
  const id = useId()
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState: { error } }) => (
        <div className={cn("grid content-start gap-1.5", className)}>
          <Label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</Label>
          {render({ value: field.value, onChange: field.onChange, onBlur: field.onBlur, id, invalid: Boolean(error), describedBy: error || hint ? `${id}-help` : undefined })}
          {error ? <p id={`${id}-help`} role="alert" className="text-xs text-danger">{error.message}</p>
            : hint ? <p id={`${id}-help`} className="text-xs text-muted-foreground">{hint}</p> : null}
        </div>
      )}
    />
  )
}

export const TextField = ({ type = "text", placeholder, autoComplete, autoFocus, ...field }: FieldProps & { type?: string; placeholder?: string; autoComplete?: string; autoFocus?: boolean }) => (
  <Field {...field} render={({ value, onChange, onBlur, id, invalid, describedBy }) => (
    <Input id={id} type={type} value={value ?? ""} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} placeholder={placeholder}
      autoComplete={autoComplete ?? "off"} autoFocus={autoFocus} aria-invalid={invalid} aria-describedby={describedBy} />
  )} />
)

export const DateField = ({ max, optional, ...field }: FieldProps & { max?: string; optional?: boolean }) => (
  <Field {...field} render={({ value, onChange, onBlur, id, invalid, describedBy }) => (
    <Input id={id} type="date" max={max} value={value ?? ""} onChange={(e) => onChange(e.target.value || (optional ? null : ""))} onBlur={onBlur}
      className="tabular-nums" aria-invalid={invalid} aria-describedby={describedBy} />
  )} />
)

export const NumberField = ({ min, max, step = 1, suffix, ...field }: FieldProps & { min?: number; max?: number; step?: number; suffix?: string }) => (
  <Field {...field} render={({ value, onChange, onBlur, id, invalid, describedBy }) => (
    <div className="relative">
      <Input id={id} type="number" inputMode={step < 1 ? "decimal" : "numeric"} min={min} max={max} step={step} value={Number.isNaN(value) ? "" : (value ?? "")}
        onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.valueAsNumber)} onBlur={onBlur}
        className={cn("tabular-nums", suffix && "pr-14")} aria-invalid={invalid} aria-describedby={describedBy} />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">{suffix}</span>}
    </div>
  )} />
)

/** Máscara de dinheiro: os dígitos entram pelos centavos, como em maquininhas e apps de banco. */
export const MoneyField = ({ allowNegative, large, autoFocus, ...field }: FieldProps & { allowNegative?: boolean; large?: boolean; autoFocus?: boolean }) => (
  <Field {...field} render={({ value, onChange, onBlur, id, invalid, describedBy }) => (
    <Input id={id} inputMode={allowNegative ? "text" : "numeric"} autoFocus={autoFocus} autoComplete="off" value={formatMoney(value ?? 0)} onBlur={onBlur}
      onChange={(e) => {
        const raw = e.target.value
        const cents = Number(raw.replace(/\D/g, "").slice(0, 14))
        const minus = allowNegative && (raw.match(/-/g)?.length ?? 0) % 2 === 1
        onChange((minus ? -cents : cents) / 100)
      }}
      onFocus={(e) => { const el = e.target; requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)) }}
      className={cn("tabular-nums", large && "h-12 text-xl font-semibold md:text-xl")} aria-invalid={invalid} aria-describedby={describedBy} />
  )} />
)

const NONE = "__none"
export function Picker({ value, onChange, options, placeholder = "Selecione", emptyLabel, id, invalid, describedBy, className, ariaLabel }: {
  value: string | null | undefined; onChange: (value: string | null) => void; options: readonly Option[]; placeholder?: string; emptyLabel?: string
  id?: string; invalid?: boolean; describedBy?: string; className?: string; ariaLabel?: string
}) {
  return (
    <Select value={value || (emptyLabel ? NONE : "")} onValueChange={(v) => onChange(v === NONE ? null : v)}>
      <SelectTrigger id={id} aria-label={ariaLabel} aria-invalid={invalid} aria-describedby={describedBy} className={cn("w-full min-w-0", className)}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent position="popper" className="max-h-72">
        {emptyLabel && <SelectItem value={NONE}>{emptyLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.icon && o.color && <EntityIcon icon={o.icon} color={o.color} size="sm" className="size-5 rounded [&_svg]:!size-3 [&_svg]:!text-current" />}
            <span className="truncate">{o.label}</span>
          </SelectItem>
        ))}
        {options.length === 0 && !emptyLabel && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nenhuma opção cadastrada</p>}
      </SelectContent>
    </Select>
  )
}

export const SelectField = ({ options, placeholder, emptyLabel, ...field }: FieldProps & { options: readonly Option[]; placeholder?: string; emptyLabel?: string }) => (
  <Field {...field} render={({ value, onChange, id, invalid, describedBy }) => (
    <Picker {...{ id, value, onChange, options, placeholder, emptyLabel, invalid, describedBy }} />
  )} />
)

export const TextareaField = (field: FieldProps) => (
  <Field {...field} render={({ value, onChange, onBlur, id, invalid, describedBy }) => (
    <Textarea id={id} rows={2} value={value ?? ""} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} aria-invalid={invalid} aria-describedby={describedBy} />
  )} />
)

/** Por padrão grava true/false; com on/off, alterna entre dois valores quaisquer. */
export function SwitchField({ name, label, hint, on = true, off = false }: FieldProps & { on?: unknown; off?: unknown }) {
  const { control } = useFormContext()
  const id = useId()
  return (
    <Controller name={name} control={control} render={({ field }) => (
      <div className="flex items-center justify-between gap-4 rounded-lg border bg-card px-3 py-2.5">
        <div><Label htmlFor={id}>{label}</Label>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div>
        <Switch id={id} checked={field.value === on} onCheckedChange={(checked) => field.onChange(checked ? on : off)} />
      </div>
    )} />
  )
}

export const ColorField = (field: FieldProps) => (
  <Field {...field} render={({ value, onChange, id }) => (
    <div id={id} role="radiogroup" aria-label={field.label} className="flex flex-wrap gap-2">
      {COLORS.map((color) => (
        <button key={color} type="button" role="radio" aria-checked={value === color} aria-label={`Cor ${color}`} onClick={() => onChange(color)}
          className={cn("size-7 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground", value === color && "ring-2 ring-foreground ring-offset-2 ring-offset-panel")}
          style={{ backgroundColor: color }} />
      ))}
    </div>
  )} />
)

export const IconField = ({ icons = Object.keys(ICONS), ...field }: FieldProps & { icons?: string[] }) => (
  <Field {...field} render={({ value, onChange, id }) => (
    <div id={id} role="radiogroup" aria-label={field.label} className="flex flex-wrap gap-1.5">
      {icons.map((name) => {
        const Icon = ICONS[name]!
        return (
          <button key={name} type="button" role="radio" aria-checked={value === name} aria-label={name} onClick={() => onChange(name)}
            className={cn("grid size-8 place-items-center rounded-md border text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4",
              value === name && "border-primary bg-primary/15 text-primary-strong")}><Icon /></button>
        )
      })}
    </div>
  )} />
)

export function Segmented<T extends string>({ value, onChange, options, label, className }: {
  value: T; onChange: (value: T) => void; options: readonly { value: T; label: string }[]; label: string; className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex rounded-lg border bg-background p-0.5", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("h-8 flex-1 rounded-md px-3 text-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            value === o.value && "bg-accent font-medium text-foreground")}>{o.label}</button>
      ))}
    </div>
  )
}

/** Abre um modal com um item opcional (editar) ou sem item (criar). */
export function useModal<T = undefined>() {
  const [state, setState] = useState<{ open: boolean; item?: T; key: number }>({ open: false, key: 0 })
  return {
    ...state,
    show: (item?: T) => setState((s) => ({ open: true, item, key: s.key + 1 })),
    onOpenChange: (open: boolean) => setState((s) => ({ ...s, open })),
  }
}
