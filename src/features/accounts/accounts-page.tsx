import { ArrowLeftRight, ChevronRight, Wallet } from "lucide-react"
import { Link } from "react-router"
import { useEntry } from "@/components/layout/entry-context"
import { useModal } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { EmptyState, Loaded, Money, PageHeader, Panel, Pill, Stat, StatStrip } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { useAccounts } from "@/hooks/queries"
import { ACCOUNT_TYPES } from "@/lib/labels"
import { sub, sumBy } from "@/lib/money"
import { AccountModal } from "./account-modal"

export default function AccountsPage() {
  const query = useAccounts(), modal = useModal(), entry = useEntry()
  const accounts = [...(query.data ?? [])].sort((a, b) => Number(b.is_active) - Number(a.is_active))
  const total = sumBy(accounts, (a) => a.balance), reserved = sumBy(accounts, (a) => a.reserved)
  return (
    <>
      <PageHeader title="Contas e carteiras" description="Onde seu dinheiro está.">
        <Button variant="outline" disabled={accounts.filter((a) => a.is_active).length < 2} onClick={() => entry.transfer()}><ArrowLeftRight /> Transferir</Button>
        <Button onClick={() => modal.show()}>Nova conta</Button>
      </PageHeader>
      <Loaded queries={[query]}>{() => accounts.length === 0 ? (
        <Panel><EmptyState icon={Wallet} title="Cadastre sua primeira conta" description="Banco, carteira digital ou dinheiro físico. Informe o saldo de hoje e comece a lançar."><Button onClick={() => modal.show()}>Nova conta</Button></EmptyState></Panel>
      ) : (
        <>
          <StatStrip className="mb-4 sm:grid-cols-3">
            <Stat label="Saldo total" value={total} /><Stat label="Reservado em metas" value={reserved} /><Stat label="Livre para usar" value={sub(total, reserved)} tone="auto" />
          </StatStrip>
          <Panel bodyClassName="p-0"><ul className="divide-y">{accounts.map((a) => (
            <li key={a.id}><Link to={`/contas/${a.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-accent/40 focus-visible:bg-accent">
              <EntityIcon icon={a.icon} color={a.color} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{a.name}</span>{!a.is_active && <Pill>Inativa</Pill>}</p>
                <p className="truncate text-xs text-muted-foreground">{ACCOUNT_TYPES[a.type]}{a.institution && a.institution !== a.name && ` · ${a.institution}`}</p>
              </div>
              <div className="text-right"><Money value={a.balance} tone={a.balance < 0 ? "expense" : "plain"} className="text-sm font-semibold" />{a.reserved > 0 && <p className="text-xs text-muted-foreground"><Money value={a.reserved} /> em metas</p>}</div>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </Link></li>))}</ul></Panel>
        </>
      )}</Loaded>
      <AccountModal key={modal.key} open={modal.open} onOpenChange={modal.onOpenChange} />
    </>
  )
}
