import { Download, Eye, EyeOff, Pencil } from "lucide-react"
import { useState } from "react"
import * as z from "zod"
import { ColorField, Form, FormModal, IconField, Segmented, SelectField, TextField, useModal, zod } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { Loaded, PageHeader, Panel, Pill } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/features/auth/auth-context"
import { newPasswordSchema } from "@/features/auth/pages"
import { all, run, useAction, useCategories, useProfile } from "@/hooks/queries"
import { today } from "@/lib/date"
import { download } from "@/lib/export"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"
import type { Category, Kind, Profile } from "@/types/domain"
import { AlertsForm } from "./alerts-form"

const categorySchema = z.object({ name: zod.text("Dê um nome à categoria", 60), color: z.string(), icon: z.string() })
function CategoryModal({ open, onOpenChange, edit, kind }: { open: boolean; onOpenChange: (open: boolean) => void; edit?: Category; kind: Kind }) {
  const save = useAction((v: z.infer<typeof categorySchema>) => run(edit ? supabase.from("categories").update(v).eq("id", edit.id) : supabase.from("categories").insert({ ...v, kind })), edit ? "Categoria atualizada" : "Categoria criada")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title={edit ? "Editar categoria" : kind === "income" ? "Nova categoria de receita" : "Nova categoria de despesa"} schema={categorySchema} defaults={{ name: edit?.name ?? "", color: edit?.color ?? "#10B981", icon: edit?.icon ?? "tag" }} onSubmit={save.mutateAsync}>
      <TextField name="name" label="Nome" autoFocus /><ColorField name="color" label="Cor" /><IconField name="icon" label="Ícone" />
    </FormModal>)
}

function Categories() {
  const [kind, setKind] = useState<Kind>("expense")
  const query = useCategories(), modal = useModal<Category>()
  const toggle = useAction((c: Category) => run(supabase.from("categories").update({ is_active: !c.is_active }).eq("id", c.id)), "Categoria atualizada")
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><Segmented label="Tipo" value={kind} onChange={setKind} options={[{ value: "expense", label: "Despesas" }, { value: "income", label: "Receitas" }]} /><Button onClick={() => modal.show()}>Nova categoria</Button></div>
      <Panel bodyClassName="p-0"><Loaded queries={[query]}>{() => <ul className="divide-y">{query.data!.filter((c) => c.kind === kind).map((c) => (
        <li key={c.id} className="flex items-center gap-3 px-4 py-2.5"><EntityIcon icon={c.icon} color={c.color} className={cn(!c.is_active && "opacity-40")} /><span className={cn("flex flex-1 items-center gap-2 truncate text-sm", !c.is_active && "text-muted-foreground")}>{c.name}{!c.is_active && <Pill>Inativa</Pill>}</span>
          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${c.name}`} onClick={() => modal.show(c)}><Pencil /></Button><Button variant="ghost" size="icon-sm" aria-label={`${c.is_active ? "Desativar" : "Reativar"} ${c.name}`} title={c.is_active ? "Desativar" : "Reativar"} disabled={toggle.isPending} onClick={() => toggle.mutate(c)}>{c.is_active ? <EyeOff /> : <Eye />}</Button></li>))}</ul>}</Loaded></Panel>
      <CategoryModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} edit={modal.item} kind={kind} />
    </>)
}

const nameSchema = z.object({ full_name: zod.text("Informe seu nome", 120) })
const accountingSchema = z.object({ card_accounting: z.enum(["purchase", "installment"]) })
const TABLES = ["profiles", "categories", "accounts", "transactions", "transfers", "credit_cards", "card_invoices", "card_purchases", "card_installments", "invoice_payments", "budgets", "goals", "goal_entries", "debts", "debt_installments", "debt_payments"]

function ProfileTab({ profile }: { profile: Profile }) {
  const { session } = useAuth()
  const [passwordKey, setPasswordKey] = useState(0)
  const saveName = useAction((v: z.infer<typeof nameSchema>) => run(supabase.from("profiles").update(v).eq("id", profile.id)), "Perfil atualizado")
  const savePassword = useAction(async (v: z.infer<typeof newPasswordSchema>) => { const { error } = await supabase.auth.updateUser({ password: v.password }); if (error) throw error }, "Senha alterada")
  const backup = useAction(async () => {
    const data = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await all(() => supabase.from(t).select("*").order("id"))] as const)))
    download(`meusaldo-backup-${today()}.json`, JSON.stringify({ exported_at: new Date().toISOString(), ...data }, null, 2), "application/json")
  }, "Backup baixado")
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Panel title="Perfil" hint={session?.user.email}><Form schema={nameSchema} defaults={{ full_name: profile.full_name }} onSubmit={saveName.mutateAsync}><TextField name="full_name" label="Nome" autoComplete="name" /></Form></Panel>
      <Panel title="Senha"><Form key={passwordKey} schema={newPasswordSchema} defaults={{ password: "", confirm: "" }} submitLabel="Alterar senha" onSubmit={async (v) => { await savePassword.mutateAsync(v); setPasswordKey((k) => k + 1) }}><TextField name="password" type="password" label="Nova senha" autoComplete="new-password" hint="Pelo menos 8 caracteres." /><TextField name="confirm" type="password" label="Repita a nova senha" autoComplete="new-password" /></Form></Panel>
      <Panel title="Seus dados" className="lg:col-span-2" hint="Uma cópia completa de tudo que está registrado, em JSON. Guarde em local seguro."><Button variant="outline" disabled={backup.isPending} onClick={() => backup.mutate()}><Download /> Baixar backup</Button></Panel>
    </div>)
}

function Preferences({ profile }: { profile: Profile }) {
  const save = useAction((v: z.infer<typeof accountingSchema>) => run(supabase.from("profiles").update(v).eq("id", profile.id)), "Preferência salva")
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Panel title="Compras no cartão"><Form schema={accountingSchema} defaults={{ card_accounting: profile.card_accounting }} onSubmit={save.mutateAsync}>
        <SelectField name="card_accounting" label="Quando uma compra parcelada conta como despesa?" options={[{ value: "purchase", label: "Inteira, na data da compra" }, { value: "installment", label: "Parcela a parcela, no vencimento da fatura" }]} hint="Muda relatórios, orçamentos e o dashboard, inclusive de meses passados. Pagar a fatura nunca conta como despesa." /></Form></Panel>
      <Panel title="Alertas de orçamento" hint="Percentuais de consumo que disparam aviso"><AlertsForm profile={profile} /></Panel>
    </div>)
}

export default function SettingsPage() {
  const [tab, setTab] = useState<"categories" | "preferences" | "profile">("categories")
  const profile = useProfile()
  return (
    <>
      <PageHeader title="Configurações" />
      <Segmented label="Seção" className="mb-5 sm:w-fit" value={tab} onChange={setTab} options={[{ value: "categories", label: "Categorias" }, { value: "preferences", label: "Preferências" }, { value: "profile", label: "Perfil e dados" }]} />
      {tab === "categories" ? <Categories /> : <Loaded queries={[profile]}>{() => tab === "preferences" ? <Preferences profile={profile.data!} /> : <ProfileTab profile={profile.data!} />}</Loaded>}
    </>)
}
