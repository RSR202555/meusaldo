import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import type { ISODate } from "@/lib/date"
import { errorMessage } from "@/lib/errors"
import { supabase } from "@/lib/supabase"
import type {
  Account, AccountMovement, Budget, CardInstallment, CardPurchase, Category, Commitment, CreditCard, Debt, DebtInstallment, Goal, GoalEntry,
  HistoryPoint, Invoice, InvoicePayment, Kind, LedgerEntry, LedgerSummaryRow, Profile, Transaction, Transfer,
} from "@/types/domain"

const PAGE = 1000

interface PageResult { data: unknown; error: unknown }
interface Rangeable { range(from: number, to: number): PromiseLike<PageResult> }

/** O PostgREST corta respostas em 1.000 linhas. Busca todas as páginas para não somar pela metade. */
export async function all<T>(query: () => Rangeable): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1)
    if (error) throw error
    const page = data as T[]
    rows.push(...page)
    if (page.length < PAGE) return rows
  }
}

export interface Paged<T> { rows: T[]; count: number }

/** Leitura e escrita com erro lançado, para o TanStack Query tratar. */
export async function run<T = unknown>(request: PromiseLike<PageResult>): Promise<T> {
  const { data, error } = await request
  if (error) throw error
  return data as T
}

export const rpc = <T = unknown>(name: string, args: Record<string, unknown>) => run<T>(supabase.rpc(name, args))

/**
 * Toda escrita passa por aqui. Um pagamento mexe em saldo, fatura, limite, orçamento e gráficos
 * ao mesmo tempo, então invalidamos tudo: simples e impossível de deixar uma tela desatualizada.
 */
export function useAction<A = void>(action: (args: A) => Promise<unknown>, success?: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: action,
    onSuccess: () => {
      if (success) toast.success(success)
      // Sem await: o formulário fecha assim que grava e as telas se atualizam em seguida.
      void client.invalidateQueries()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}

export const useProfile = () =>
  useQuery({ queryKey: ["profile"], queryFn: () => run<Profile>(supabase.from("profiles").select("*").single()) })

export const useCategories = () =>
  useQuery({ queryKey: ["categories"], queryFn: () => all<Category>(() => supabase.from("categories").select("*").order("name").order("id")) })

export const useAccounts = () =>
  useQuery({ queryKey: ["accounts"], queryFn: () => all<Account>(() => supabase.from("account_summaries").select("*").order("name").order("id")) })

export const useCards = () =>
  useQuery({ queryKey: ["cards"], queryFn: () => all<CreditCard>(() => supabase.from("card_summaries").select("*").order("name").order("id")) })

export interface TransactionFilters {
  kind?: Kind
  search?: string
  from?: ISODate
  to?: ISODate
  category?: string
  account?: string
  status?: "pending" | "overdue" | "paid" | "received" | "cancelled"
  sort: "competence_date" | "due_date" | "paid_date" | "amount"
  ascending: boolean
  page: number
  pageSize: number
  settledOnly?: boolean
}

export const useTransactions = (f: TransactionFilters, now: ISODate) =>
  useQuery({
    queryKey: ["transactions", f, now],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Paged<Transaction>> => {
      let q = supabase.from("transactions").select("*", { count: "exact" })
      if (f.kind) q = q.eq("kind", f.kind)
      if (f.search) q = q.ilike("description", `%${f.search.replace(/[\\%_]/g, "\\$&")}%`)
      if (f.from) q = q.gte("competence_date", f.from)
      if (f.to) q = q.lte("competence_date", f.to)
      if (f.category) q = q.eq("category_id", f.category)
      if (f.account) q = q.eq("account_id", f.account)
      if (f.settledOnly) q = q.in("status", ["paid", "received"])
      // "Atrasado" não é gravado: é um pendente cujo vencimento passou.
      if (f.status === "overdue") q = q.eq("status", "pending").lt("due_date", now)
      else if (f.status === "pending") q = q.eq("status", "pending").gte("due_date", now)
      else if (f.status) q = q.eq("status", f.status)
      const start = f.page * f.pageSize
      const { data, count, error } = await q.order(f.sort, { ascending: f.ascending }).order("created_at", { ascending: false }).order("id")
        .range(start, start + f.pageSize - 1)
      if (error) throw error
      return { rows: data as Transaction[], count: count ?? 0 }
    },
  })

export const usePendingTransactions = (kind: Kind) =>
  useQuery({
    queryKey: ["transactions", "pending", kind],
    queryFn: () => all<Transaction>(() => supabase.from("transactions").select("*").eq("kind", kind).eq("status", "pending").order("due_date").order("id")),
  })

export const useSettledTransactions = (kind: Kind, from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: ["transactions", "settled", kind, from, to],
    queryFn: () => all<Transaction>(() => supabase.from("transactions").select("*").eq("kind", kind).in("status", ["paid", "received"])
      .gte("paid_date", from).lte("paid_date", to).order("paid_date", { ascending: false }).order("id")),
  })

export const useSalaries = (categoryId: string | undefined) =>
  useQuery({
    queryKey: ["transactions", "salary", categoryId],
    enabled: Boolean(categoryId),
    queryFn: () => all<Transaction>(() => supabase.from("transactions").select("*").eq("kind", "income").eq("category_id", categoryId!).neq("status", "cancelled").order("due_date").order("id")),
  })

export const useTransfers = () =>
  useQuery({ queryKey: ["transfers"], queryFn: () => all<Transfer>(() => supabase.from("transfers").select("*").order("transfer_date", { ascending: false }).order("id")) })

export const useAccountMovements = (accountId: string, page: number, pageSize: number) =>
  useQuery({
    queryKey: ["movements", accountId, page, pageSize],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Paged<AccountMovement>> => {
      const { data, count, error } = await supabase.from("account_movements").select("*", { count: "exact" }).eq("account_id", accountId)
        .order("date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(page * pageSize, (page + 1) * pageSize - 1)
      if (error) throw error
      return { rows: data as AccountMovement[], count: count ?? 0 }
    },
  })

export const useInvoices = (cardId?: string) =>
  useQuery({
    queryKey: ["invoices", cardId ?? "all"],
    queryFn: () => all<Invoice>(() => {
      let q = supabase.from("invoice_summaries").select("*")
      if (cardId) q = q.eq("card_id", cardId)
      return q.order("due_date").order("id")
    }),
  })

export const useInstallments = (cardId: string) =>
  useQuery({
    queryKey: ["installments", cardId],
    queryFn: () => all<CardInstallment>(() => supabase.from("installment_details").select("*").eq("card_id", cardId)
      .order("purchase_date", { ascending: false }).order("purchase_id").order("number")),
  })

export const usePurchases = (cardId: string) =>
  useQuery({
    queryKey: ["purchases", cardId],
    enabled: Boolean(cardId),
    queryFn: () => all<CardPurchase>(() => supabase.from("card_purchases").select("*").eq("card_id", cardId).order("purchase_date", { ascending: false }).order("id")),
  })

export const useInvoicePayments = (invoiceId: string | undefined) =>
  useQuery({
    queryKey: ["invoice-payments", invoiceId],
    enabled: Boolean(invoiceId),
    queryFn: () => all<InvoicePayment>(() => supabase.from("invoice_payments").select("*").eq("invoice_id", invoiceId!).order("paid_date").order("id")),
  })

export const useBudgets = (from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: ["budgets", from, to],
    queryFn: () => all<Budget>(() => supabase.from("budgets").select("*").gte("month", from).lte("month", to).order("month").order("id")),
  })

export const useGoals = () =>
  useQuery({ queryKey: ["goals"], queryFn: () => all<Goal>(() => supabase.from("goal_summaries").select("*").order("created_at").order("id")) })

export const useGoalEntries = () =>
  useQuery({ queryKey: ["goal-entries"], queryFn: () => all<GoalEntry>(() => supabase.from("goal_entries").select("*").order("entry_date", { ascending: false }).order("id")) })

export const useDebts = () =>
  useQuery({ queryKey: ["debts"], queryFn: () => all<Debt>(() => supabase.from("debt_summaries").select("*").order("created_at").order("id")) })

export const useDebtInstallments = (debtId: string) =>
  useQuery({
    queryKey: ["debt-installments", debtId],
    queryFn: () => all<DebtInstallment>(() => supabase.from("debt_installment_details").select("*").eq("debt_id", debtId).order("number")),
  })

export const useCommitments = () =>
  useQuery({ queryKey: ["commitments"], queryFn: () => all<Commitment>(() => supabase.from("commitments").select("*").order("due_date").order("id")) })

export const useLedgerSummary = (from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: ["ledger-summary", from, to],
    placeholderData: keepPreviousData,
    queryFn: () => all<LedgerSummaryRow>(() => supabase.rpc("ledger_summary", { p_from: from, p_to: to })),
  })

export const useHistory = (from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: ["history", from, to],
    placeholderData: keepPreviousData,
    queryFn: () => all<HistoryPoint>(() => supabase.rpc("financial_history", { p_from: from, p_to: to })),
  })

export const useRecentEntries = (from: ISODate, to: ISODate, limit: number) =>
  useQuery({
    queryKey: ["ledger", from, to, limit],
    placeholderData: keepPreviousData,
    queryFn: () => run<LedgerEntry[]>(supabase.from("ledger_entries").select("*").gte("date", from).lte("date", to)
      .order("date", { ascending: false }).order("id").limit(limit)),
  })

/** Mapa id → item, para resolver nomes sem joins no servidor. */
export const byId = <T extends { id: string }>(items: readonly T[] | undefined) => new Map((items ?? []).map((i) => [i.id, i]))
