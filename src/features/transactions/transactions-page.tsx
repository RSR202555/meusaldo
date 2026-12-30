import { ArrowDown, ArrowLeftRight, ArrowUp, Ban, Check, Copy, Pencil, ReceiptText, Repeat, RotateCcw, Search, Trash2 } from "lucide-react"
import { useDeferredValue, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { useEntry } from "@/components/layout/entry-context"
import { useConfirm } from "@/components/shared/confirm"
import { Modal, Picker, Segmented, useModal, type Option } from "@/components/shared/form"
import { EntityIcon } from "@/components/shared/icons"
import { PeriodPicker } from "@/components/shared/period-picker"
import { EmptyState, Loaded, Money, PageHeader, Pagination, Panel, RowMenu, StatusPill, type RowAction } from "@/components/shared/ui"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { byId, run, useAccounts, useAction, useCategories, useTransactions, useTransfers, type TransactionFilters } from "@/hooks/queries"
import { formatDate, today } from "@/lib/date"
import { LIST_PRESETS, presetPeriod } from "@/lib/period"
import { FREQUENCIES } from "@/lib/recurrence"
import { supabase } from "@/lib/supabase"
import { cn } from "@/lib/utils"
import type { Transaction } from "@/types/domain"
import { deleteTransaction } from "./save"

export const displayStatus = (t: Transaction) => (t.status === "pending" && t.due_date < today() ? "overdue" : t.status)

/** Ações de um lançamento, iguais em Movimentações, Contas a pagar e Contas a receber. */
export function useTransactionActions() {
  const entry = useEntry()
  const confirm = useConfirm()
  const setStatus = useAction((v: { id: string; status: "pending" | "cancelled" }) => run(supabase.from("transactions").update({ status: v.status }).eq("id", v.id)), "Lançamento atualizado")
  const remove = useAction((v: { t: Transaction; following: boolean }) => deleteTransaction(v.t, v.following), "Lançamento excluído")
  const pay = (t: Transaction) => entry.pay({ type: t.kind === "expense" ? "payable" : "receivable", id: t.id, description: t.description, amount: t.amount, accountId: t.account_id })
  const actions = (t: Transaction): RowAction[] => {
    const pending = t.status === "pending", settled = t.status === "paid" || t.status === "received"
    const ask = async (following: boolean) => {
      const ok = await confirm({
        title: following ? "Excluir este e os próximos?" : "Excluir lançamento?", danger: true, confirm: "Excluir",
        description: following ? "Os lançamentos pendentes desta série, a partir deste, serão removidos. Os já pagos ficam."
          : `"${t.description}" será removido${settled ? " e o saldo da conta será recalculado" : ""}. Não dá para desfazer.`,
      })
      if (ok) remove.mutate({ t, following })
    }
    return [
      { label: t.kind === "expense" ? "Marcar como pago" : "Confirmar recebimento", icon: Check, onSelect: () => pay(t), hidden: !pending },
      { label: "Editar", icon: Pencil, onSelect: () => entry.transaction({ edit: t }) },
      { label: "Duplicar", icon: Copy, onSelect: () => entry.transaction({ duplicate: t }) },
      { label: settled ? "Estornar (voltar a pendente)" : "Reabrir", icon: RotateCcw, onSelect: () => setStatus.mutate({ id: t.id, status: "pending" }), hidden: pending },
      { label: "Cancelar", icon: Ban, onSelect: () => setStatus.mutate({ id: t.id, status: "cancelled" }), hidden: !pending },
      { label: "Excluir", icon: Trash2, onSelect: () => void ask(false), danger: true },
      { label: "Excluir este e os próximos", icon: Trash2, onSelect: () => void ask(true), danger: true, hidden: !t.recurrence_id || !pending },
    ]
  }
  return { actions, pay }
}

export function TransactionDetails({ t, open, onOpenChange }: { t: Transaction; open: boolean; onOpenChange: (open: boolean) => void }) {
  const category = byId(useCategories().data).get(t.category_id ?? ""), account = byId(useAccounts().data).get(t.account_id ?? "")
  const rows: [string, ReactNode][] = [
    ["Status", <StatusPill status={displayStatus(t)} />], ["Categoria", category?.name ?? "Sem categoria"], ["Conta", account?.name ?? "A definir"],
    [t.kind === "expense" ? "Favorecido" : "Origem", t.counterparty || "—"], ["Competência", formatDate(t.competence_date)], ["Vencimento", formatDate(t.due_date)],
    [t.kind === "expense" ? "Pagamento" : "Recebimento", t.paid_date ? formatDate(t.paid_date) : "—"],
  ]
  if (t.recurrence_id) rows.push(["Recorrência", `${FREQUENCIES.find((f) => f.value === t.recurrence_frequency)?.label} · ${t.recurrence_index} de ${t.recurrence_total}`])
  if (t.notes) rows.push(["Observações", <span className="whitespace-pre-wrap">{t.notes}</span>])
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t.description}>
      <Money value={t.kind === "expense" ? -t.amount : t.amount} tone="auto" className="text-2xl font-semibold tracking-tight" />
      <dl className="divide-y text-sm">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-6 py-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-right">{value}</dd></div>)}</dl>
    </Modal>
  )
}

const PAGE_SIZE = 25
const STATUSES: Option[] = [{ value: "pending", label: "Pendente" }, { value: "overdue", label: "Atrasado" }, { value: "paid", label: "Pago" }, { value: "received", label: "Recebido" }, { value: "cancelled", label: "Cancelado" }]
const KINDS: Option[] = [{ value: "income", label: "Receitas" }, { value: "expense", label: "Despesas" }]
type Sort = Pick<TransactionFilters, "sort" | "ascending">

function Entries() {
  const [params] = useSearchParams()
  const [period, setPeriod] = useState(() => presetPeriod("onward"))
  const [search, setSearch] = useState("")
  const [filters, setFilters] = useState<Pick<TransactionFilters, "kind" | "category" | "account" | "status">>({ account: params.get("conta") ?? undefined })
  const [sort, setSort] = useState<Sort>({ sort: "competence_date", ascending: true })
  const [page, setPage] = useState(0)
  const details = useModal<Transaction>()
  const entry = useEntry()
  const { actions } = useTransactionActions()
  const term = useDeferredValue(search.trim())
  const query = useTransactions({ ...filters, ...sort, search: term || undefined, from: period.from, to: period.to, page, pageSize: PAGE_SIZE }, today())
  const { data: categories = [] } = useCategories(), { data: accounts = [] } = useAccounts()
  const categoryMap = byId(categories), accountMap = byId(accounts)
  const filtered = Boolean(term || filters.kind || filters.category || filters.account || filters.status)
  const set = (patch: typeof filters) => { setFilters((f) => ({ ...f, ...patch })); setPage(0) }
  const by = (column: Sort["sort"]) => { setSort((s) => ({ sort: column, ascending: s.sort === column && !s.ascending })); setPage(0) }
  const SortIcon = sort.ascending ? ArrowUp : ArrowDown
  const header = (column: Sort["sort"], label: string, className?: string) => (
    <button type="button" onClick={() => by(column)} className={cn("inline-flex items-center gap-1 hover:text-foreground", sort.sort === column && "text-foreground", className)}
      aria-label={`Ordenar por ${label.toLowerCase()}`}>{label}{sort.sort === column && <SortIcon className="size-3" />}</button>
  )
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <PeriodPicker presets={LIST_PRESETS} value={period} onChange={(p) => { setPeriod(p); setPage(0) }} />
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input type="search" aria-label="Pesquisar por descrição" placeholder="Pesquisar" className="bg-panel pl-8" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} />
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Picker ariaLabel="Tipo" className="bg-panel" value={filters.kind} emptyLabel="Receitas e despesas" options={KINDS} onChange={(v) => set({ kind: (v ?? undefined) as never })} />
        <Picker ariaLabel="Categoria" className="bg-panel" value={filters.category} emptyLabel="Todas as categorias" onChange={(v) => set({ category: v ?? undefined })}
          options={categories.filter((c) => !filters.kind || c.kind === filters.kind).map((c) => ({ value: c.id, label: c.name, icon: c.icon, color: c.color }))} />
        <Picker ariaLabel="Conta" className="bg-panel" value={filters.account} emptyLabel="Todas as contas" onChange={(v) => set({ account: v ?? undefined })} options={accounts.map((a) => ({ value: a.id, label: a.name, icon: a.icon, color: a.color }))} />
        <Picker ariaLabel="Status" className="bg-panel" value={filters.status} emptyLabel="Todos os status" options={STATUSES} onChange={(v) => set({ status: (v ?? undefined) as never })} />
      </div>
      <Panel bodyClassName="p-0" className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}>
        <Loaded queries={[query]} rows={8}>{() => {
          const { rows, count } = query.data!
          if (!rows.length) return (
            <EmptyState icon={ReceiptText} title={filtered ? "Nada encontrado com esses filtros" : "Nenhum lançamento neste período"} description={filtered ? "Ajuste a busca, os filtros ou o período." : "Registre uma receita ou despesa para começar."}>
              {filtered ? <Button variant="outline" onClick={() => { setSearch(""); setFilters({}) }}>Limpar filtros</Button> : <Button onClick={() => entry.transaction()}>Novo lançamento</Button>}
            </EmptyState>)
          return (
            <>
              <div className="hidden grid-cols-[6rem_1fr_10rem_9rem_7rem_8rem_2rem] items-center gap-3 border-b px-4 py-2.5 text-xs text-muted-foreground lg:grid">
                {header("competence_date", "Data")}<span>Descrição</span><span>Conta</span>{header("due_date", "Vencimento")}<span>Status</span>{header("amount", "Valor", "justify-end")}<span />
              </div>
              <ul className="divide-y">
                {rows.map((t) => {
                  const category = categoryMap.get(t.category_id ?? ""), account = accountMap.get(t.account_id ?? "")
                  return (
                    <li key={t.id} onClick={() => details.show(t)} className="grid cursor-pointer grid-cols-[1fr_auto_2rem] items-center gap-x-3 px-4 py-2.5 transition-colors hover:bg-accent/40 lg:grid-cols-[6rem_1fr_10rem_9rem_7rem_8rem_2rem]">
                      <span className="hidden text-sm text-muted-foreground tabular-nums lg:block">{formatDate(t.competence_date)}</span>
                      <div className="flex min-w-0 items-center gap-3">
                        <EntityIcon icon={category?.icon ?? "tag"} color={category?.color ?? "#94A39A"} />
                        <div className="min-w-0">
                          <button type="button" className="flex max-w-full items-center gap-1.5 text-left text-sm font-medium outline-none focus-visible:underline"><span className="truncate">{t.description}</span>
                            {t.recurrence_id && <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-normal text-muted-foreground"><Repeat className="size-3" />{t.recurrence_index}/{t.recurrence_total}</span>}</button>
                          <p className="truncate text-xs text-muted-foreground">{category?.name ?? "Sem categoria"}<span className="lg:hidden"> · {formatDate(t.competence_date)}</span></p>
                        </div>
                      </div>
                      <span className="hidden truncate text-sm text-muted-foreground lg:block">{account?.name ?? "A definir"}</span>
                      <span className="hidden text-sm text-muted-foreground tabular-nums lg:block">{formatDate(t.due_date)}</span>
                      <span className="hidden lg:block"><StatusPill status={displayStatus(t)} /></span>
                      <div className="flex flex-col items-end gap-1">
                        <Money value={t.kind === "expense" ? -t.amount : t.amount} tone={t.status === "cancelled" ? "muted" : "auto"} signed className={cn("text-sm font-medium", t.status === "cancelled" && "line-through")} />
                        <span className="lg:hidden"><StatusPill status={displayStatus(t)} /></span>
                      </div>
                      <RowMenu label={t.description} actions={actions(t)} />
                    </li>
                  )
                })}
              </ul>
              <Pagination page={page} pageSize={PAGE_SIZE} count={count} onPage={setPage} />
            </>
          )
        }}</Loaded>
      </Panel>
      {details.item && <TransactionDetails t={details.item} open={details.open} onOpenChange={details.onOpenChange} />}
    </>
  )
}

function Transfers() {
  const query = useTransfers()
  const accounts = byId(useAccounts().data)
  const entry = useEntry(), confirm = useConfirm()
  const remove = useAction((id: string) => run(supabase.from("transfers").delete().eq("id", id)), "Transferência excluída")
  return (
    <Panel bodyClassName="p-0">
      <Loaded queries={[query]}>{() => query.data!.length === 0
        ? <EmptyState icon={ArrowLeftRight} title="Nenhuma transferência" description="Mova dinheiro entre suas contas sem afetar receitas e despesas."><Button onClick={() => entry.transfer()}>Nova transferência</Button></EmptyState>
        : <ul className="divide-y">{query.data!.map((t) => {
          const from = accounts.get(t.from_account_id)?.name ?? "Conta", to = accounts.get(t.to_account_id)?.name ?? "Conta"
          return (
            <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
              <EntityIcon icon="repeat" color="#94A39A" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{from} → {to}</p><p className="truncate text-xs text-muted-foreground">{formatDate(t.transfer_date)}{t.notes && ` · ${t.notes}`}</p></div>
              <Money value={t.amount} className="text-sm font-medium" />
              <RowMenu label={`transferência de ${from} para ${to}`} actions={[{ label: "Excluir", icon: Trash2, danger: true, onSelect: () => void confirm({ title: "Excluir transferência?", description: "Os saldos das duas contas voltam ao que eram.", confirm: "Excluir", danger: true }).then((ok) => { if (ok) remove.mutate(t.id) }) }]} />
            </li>)
        })}</ul>}</Loaded>
    </Panel>
  )
}

export default function TransactionsPage() {
  const [tab, setTab] = useState<"entries" | "transfers">("entries")
  const entry = useEntry()
  return (
    <>
      <PageHeader title="Movimentações" description="Receitas, despesas e transferências entre contas.">
        <Segmented label="Visão" value={tab} onChange={setTab} options={[{ value: "entries", label: "Lançamentos" }, { value: "transfers", label: "Transferências" }]} />
        {tab === "entries" ? <Button onClick={() => entry.transaction()}>Novo lançamento</Button> : <Button onClick={() => entry.transfer()}>Nova transferência</Button>}
      </PageHeader>
      {tab === "entries" ? <Entries /> : <Transfers />}
    </>
  )
}
