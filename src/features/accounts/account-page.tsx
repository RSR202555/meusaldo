import { ArrowLeft, ArrowLeftRight, Pencil, Power, ReceiptText } from "lucide-react"
import { useState } from "react"
import { Link, useParams } from "react-router"
import { useEntry } from "@/components/layout/entry-context"
import { useConfirm } from "@/components/shared/confirm"
import { useModal } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { EmptyState, Loaded, Money, Pagination, Panel, Pill, Stat, StatStrip } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { byId, run, useAccountMovements, useAccounts, useAction, useCategories } from "@/hooks/queries"
import { formatDate, today } from "@/lib/date"
import { ACCOUNT_TYPES } from "@/lib/labels"
import { sub } from "@/lib/money"
import { supabase } from "@/lib/supabase"
import { AccountModal } from "./account-modal"

const PAGE_SIZE = 30
const ORIGIN_ICON = { transaction: "tag", transfer: "repeat", invoice_payment: "credit-card", debt_payment: "banknote", debt_deposit: "banknote" }

export default function AccountPage() {
  const { id = "" } = useParams()
  const [page, setPage] = useState(0)
  const accounts = useAccounts(), movements = useAccountMovements(id, page, PAGE_SIZE), categories = byId(useCategories().data)
  const modal = useModal(), entry = useEntry(), confirm = useConfirm()
  const toggle = useAction((active: boolean) => run(supabase.from("accounts").update({ is_active: active }).eq("id", id)), "Conta atualizada")
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground"><Link to="/contas"><ArrowLeft /> Contas</Link></Button>
      <Loaded queries={[accounts]}>{() => {
        const account = accounts.data!.find((a) => a.id === id)
        if (!account) return <Panel><EmptyState icon={ReceiptText} title="Conta não encontrada" /></Panel>
        const deactivate = async () => {
          if (!account.is_active) return toggle.mutate(true)
          if (await confirm({ title: `Desativar ${account.name}?`, description: "Ela deixa de aparecer nos novos lançamentos. O histórico e o saldo são mantidos e você pode reativá-la.", confirm: "Desativar" })) toggle.mutate(false)
        }
        return (
          <>
            <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3"><EntityIcon icon={account.icon} color={account.color} /><div>
                <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">{account.name}{!account.is_active && <Pill>Inativa</Pill>}</h1>
                <p className="text-sm text-muted-foreground">{ACCOUNT_TYPES[account.type]}{account.institution && ` · ${account.institution}`}</p></div></div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void deactivate()}><Power /> {account.is_active ? "Desativar" : "Reativar"}</Button>
                <Button variant="outline" onClick={() => modal.show()}><Pencil /> Editar</Button>
                {account.is_active && <Button onClick={() => entry.transfer({ from: account.id })}><ArrowLeftRight /> Transferir</Button>}
              </div>
            </header>
            <StatStrip className="mb-4 sm:grid-cols-3">
              <Stat label="Saldo atual" value={account.balance} tone={account.balance < 0 ? "expense" : undefined} />
              <Stat label="Livre para usar" value={sub(account.balance, account.reserved)} hint={account.reserved > 0 ? <><Money value={account.reserved} /> reservado em metas</> : undefined} />
              <Stat label="Saldo inicial" value={account.initial_balance} hint={`em ${formatDate(account.initial_balance_date)}`} />
            </StatStrip>
            <Panel title="Histórico" bodyClassName="p-0 pt-2"
              action={<Button asChild variant="link" size="sm" className="text-muted-foreground"><Link to={`/movimentacoes?conta=${id}`}>Ver lançamentos</Link></Button>}>
              <Loaded queries={[movements]}>{() => movements.data!.count === 0 ? <EmptyState icon={ReceiptText} title="Nada passou por esta conta ainda" /> : (
                <>
                  <ul className="divide-y border-t">{movements.data!.rows.map((m) => {
                    const category = categories.get(m.category_id ?? "")
                    return (
                      <li key={`${m.origin}${m.id}`} className="flex items-center gap-3 px-4 py-2.5">
                        <EntityIcon icon={category?.icon ?? ORIGIN_ICON[m.origin]} color={category?.color ?? "#94A39A"} />
                        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{m.description}</p><p className="text-xs text-muted-foreground">{formatDate(m.date)}{category && ` · ${category.name}`}
                          {!m.affects_balance && (m.date > today() ? " · futuro, ainda não afeta o saldo" : " · anterior ao saldo inicial")}</p></div>
                        <Money value={m.amount} signed tone={m.affects_balance ? "auto" : "muted"} className="text-sm font-medium" />
                      </li>)
                  })}</ul>
                  <Pagination page={page} pageSize={PAGE_SIZE} count={movements.data!.count} onPage={setPage} />
                </>
              )}</Loaded>
            </Panel>
            <AccountModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} edit={account} />
          </>
        )
      }}</Loaded>
    </>
  )
}
