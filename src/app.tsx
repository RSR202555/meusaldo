import { lazy } from "react"
import { Navigate, Route, Routes } from "react-router"
import { AppLayout } from "@/components/layout/app-layout"
import { PrivateRoute, PublicRoute } from "@/features/auth/auth-context"
import { ForgotPage, LoginPage, ResetPage, SignupPage } from "@/features/auth/pages"

const Dashboard = lazy(() => import("@/features/dashboard/dashboard-page"))
const Transactions = lazy(() => import("@/features/transactions/transactions-page"))
const Accounts = lazy(() => import("@/features/accounts/accounts-page"))
const AccountDetail = lazy(() => import("@/features/accounts/account-page"))
const Cards = lazy(() => import("@/features/cards/cards-page"))
const CardDetail = lazy(() => import("@/features/cards/card-page"))
const Bills = lazy(() => import("@/features/bills/bills-page"))
const Salary = lazy(() => import("@/features/salary/salary-page"))
const Budgets = lazy(() => import("@/features/budgets/budgets-page"))
const Goals = lazy(() => import("@/features/goals/goals-page"))
const Debts = lazy(() => import("@/features/debts/debts-page"))
const DebtDetail = lazy(() => import("@/features/debts/debt-page"))
const Reports = lazy(() => import("@/features/reports/reports-page"))
const SettingsPage = lazy(() => import("@/features/settings/settings-page"))

export function App() {
  return (
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/entrar" element={<LoginPage />} />
        <Route path="/cadastro" element={<SignupPage />} />
        <Route path="/recuperar-senha" element={<ForgotPage />} />
      </Route>
      <Route path="/redefinir-senha" element={<ResetPage />} />
      <Route element={<PrivateRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="movimentacoes" element={<Transactions />} />
          <Route path="contas" element={<Accounts />} />
          <Route path="contas/:id" element={<AccountDetail />} />
          <Route path="cartoes" element={<Cards />} />
          <Route path="cartoes/:id" element={<CardDetail />} />
          <Route path="pagar" element={<Bills key="expense" kind="expense" />} />
          <Route path="receber" element={<Bills key="income" kind="income" />} />
          <Route path="salario" element={<Salary />} />
          <Route path="planejamento" element={<Budgets />} />
          <Route path="metas" element={<Goals />} />
          <Route path="dividas" element={<Debts />} />
          <Route path="dividas/:id" element={<DebtDetail />} />
          <Route path="relatorios" element={<Reports />} />
          <Route path="configuracoes" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
