import type { ISODate } from "@/lib/date"

export type Kind = "income" | "expense"
export type Frequency = "weekly" | "biweekly" | "monthly" | "yearly"
export type TransactionStatus = "pending" | "paid" | "received" | "cancelled"
export type AccountType = "checking" | "savings" | "wallet" | "cash" | "investment" | "other"
export type InvoiceStatus = "open" | "closed" | "pending" | "paid" | "overdue"
export type GoalStatus = "active" | "paused" | "completed" | "cancelled"
export type DebtKind = "loan" | "financing" | "personal" | "renegotiation" | "other"
export type CardBrand = "visa" | "mastercard" | "elo" | "amex" | "hipercard" | "other"

export interface Profile {
  id: string
  full_name: string
  card_accounting: "purchase" | "installment"
  budget_alerts: [number, number, number]
}
export interface Category { id: string; name: string; kind: Kind; color: string; icon: string; is_active: boolean }
export interface Account {
  id: string
  name: string
  institution: string
  type: AccountType
  initial_balance: number
  initial_balance_date: ISODate
  color: string
  icon: string
  is_active: boolean
  balance: number
  reserved: number
}
export interface Transaction {
  id: string
  kind: Kind
  description: string
  counterparty: string
  amount: number
  category_id: string | null
  account_id: string | null
  competence_date: ISODate
  due_date: ISODate
  paid_date: ISODate | null
  status: TransactionStatus
  notes: string
  recurrence_id: string | null
  recurrence_frequency: Frequency | null
  recurrence_index: number | null
  recurrence_total: number | null
  created_at: string
}
export interface Transfer { id: string; from_account_id: string; to_account_id: string; amount: number; transfer_date: ISODate; notes: string }
export interface AccountMovement {
  id: string
  account_id: string
  origin: "transaction" | "transfer" | "invoice_payment" | "debt_payment" | "debt_deposit"
  direction: "income" | "expense" | "in" | "out"
  description: string
  date: ISODate
  amount: number
  category_id: string | null
  affects_balance: boolean
}
export interface CreditCard {
  id: string
  name: string
  institution: string
  brand: CardBrand
  credit_limit: number
  closing_day: number
  due_day: number
  color: string
  is_active: boolean
  used: number
  available: number
}
export interface Invoice {
  id: string
  card_id: string
  card_name: string
  card_color: string
  reference_month: ISODate
  closing_date: ISODate
  due_date: ISODate
  total: number
  paid: number
  remaining: number
  status: InvoiceStatus
}
export interface CardPurchase {
  id: string
  card_id: string
  description: string
  amount: number
  category_id: string | null
  purchase_date: ISODate
  installments_count: number
  notes: string
  /** Preenchido só no valor da fatura informado direto. */
  invoice_id: string | null
}
export interface CardInstallment {
  id: string
  purchase_id: string
  invoice_id: string
  card_id: string
  number: number
  total: number
  amount: number
  description: string
  purchase_date: ISODate
  purchase_amount: number
  category_id: string | null
  due_date: ISODate
  status: "paid" | "pending" | "overdue"
}
export interface InvoicePayment { id: string; invoice_id: string; account_id: string; amount: number; paid_date: ISODate; notes: string }
export interface Budget { id: string; category_id: string; month: ISODate; amount: number }
export interface Goal {
  id: string
  name: string
  description: string
  target_amount: number
  current_amount: number
  start_date: ISODate
  deadline: ISODate | null
  account_id: string | null
  color: string
  status: GoalStatus
}
export interface GoalEntry { id: string; goal_id: string; kind: "deposit" | "withdraw"; amount: number; entry_date: ISODate; notes: string }
export interface Debt {
  id: string
  name: string
  creditor: string
  kind: DebtKind
  original_amount: number
  interest_rate: number
  installments_count: number
  start_date: ISODate
  deposit_account_id: string | null
  count_as_expense: boolean
  category_id: string | null
  status: "active" | "cancelled"
  notes: string
  total_amount: number
  remaining: number
  paid_total: number
  paid_count: number
  overdue_count: number
  next_due_date: ISODate | null
  situation: "active" | "overdue" | "settled" | "cancelled"
}
export interface DebtInstallment {
  id: string
  debt_id: string
  number: number
  due_date: ISODate
  amount: number
  paid_before: boolean
  payment_id: string | null
  paid_amount: number | null
  paid_date: ISODate | null
  paid_account_id: string | null
  status: "paid" | "pending" | "overdue"
}
export interface LedgerEntry {
  id: string
  origin: "transaction" | "card" | "debt"
  kind: Kind
  description: string
  category_id: string | null
  account_id: string | null
  card_id: string | null
  date: ISODate
  amount: number
  is_pending: boolean
}
export interface LedgerSummaryRow { month: ISODate; kind: Kind; category_id: string | null; total: number; pending: number; card: number }
export interface HistoryPoint { month: ISODate; balance: number; card_debt: number; debts: number; net_worth: number }
export interface Commitment {
  id: string
  type: "payable" | "receivable" | "invoice" | "debt"
  description: string
  due_date: ISODate
  amount: number
  parent_id: string | null
}
