import type { AccountType, CardBrand, Commitment, DebtKind, GoalStatus } from "@/types/domain"

const options = <T extends string>(labels: Record<T, string>) =>
  (Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }))

export const ACCOUNT_TYPES: Record<AccountType, string> = {
  checking: "Conta corrente", savings: "Conta poupança", wallet: "Carteira digital", cash: "Dinheiro físico", investment: "Investimentos", other: "Outros",
}
export const CARD_BRANDS: Record<CardBrand, string> = {
  visa: "Visa", mastercard: "Mastercard", elo: "Elo", amex: "American Express", hipercard: "Hipercard", other: "Outra",
}
export const DEBT_KINDS: Record<DebtKind, string> = {
  loan: "Empréstimo", financing: "Financiamento", personal: "Pessoal (amigos/família)", renegotiation: "Renegociação", other: "Outra",
}
export const GOAL_STATUS: Record<GoalStatus, string> = { active: "Em andamento", paused: "Pausada", completed: "Concluída", cancelled: "Cancelada" }
export const COMMITMENT_TYPES: Record<Commitment["type"], string> = { payable: "Conta a pagar", receivable: "A receber", invoice: "Fatura", debt: "Dívida" }

export const accountTypeOptions = options(ACCOUNT_TYPES)
export const cardBrandOptions = options(CARD_BRANDS)
export const debtKindOptions = options(DEBT_KINDS)
export const goalStatusOptions = options(GOAL_STATUS)

export const COLORS = ["#10B981", "#00A888", "#338CED", "#5FA8D3", "#9887EF", "#8B3FD9", "#E24D8B", "#EB6263", "#E76624", "#D28E05", "#B08968", "#94A39A"]
