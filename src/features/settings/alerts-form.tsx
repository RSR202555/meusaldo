import * as z from "zod"
import { Form, NumberField } from "@/components/shared/form"
import { run, useAction } from "@/hooks/queries"
import { supabase } from "@/lib/supabase"
import type { Profile } from "@/types/domain"

const percent = z.number("Informe um percentual").int("Use um número inteiro").min(1, "Mínimo de 1%").max(200, "Máximo de 200%")
const schema = z.object({ first: percent, second: percent, third: percent })
  .refine((v) => v.first < v.second, { path: ["second"], message: "Precisa ser maior que o primeiro" })
  .refine((v) => v.second < v.third, { path: ["third"], message: "Precisa ser maior que o segundo" })

export function AlertsForm({ profile, onDone }: { profile: Profile; onDone?: () => void }) {
  const [first, second, third] = profile.budget_alerts
  const save = useAction((v: z.infer<typeof schema>) => run(supabase.from("profiles").update({ budget_alerts: [v.first, v.second, v.third] }).eq("id", profile.id)), "Alertas atualizados")
  return (
    <Form schema={schema} defaults={{ first, second, third }} submitLabel="Salvar alertas" onSubmit={async (v) => { await save.mutateAsync(v); onDone?.() }}>
      <div className="grid grid-cols-3 gap-3"><NumberField name="first" label="Atenção" suffix="%" /><NumberField name="second" label="Quase no limite" suffix="%" /><NumberField name="third" label="Limite" suffix="%" /></div>
    </Form>
  )
}
