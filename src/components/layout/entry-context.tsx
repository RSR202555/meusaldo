import { createContext, useContext, useMemo, type ReactNode } from "react"
import { useModal } from "@/components/shared/form"
import { TransferModal } from "@/features/accounts/transfer-modal"
import { PaymentModal, type PaymentInput } from "@/features/bills/payment-modal"
import { PurchaseModal } from "@/features/cards/purchase-modal"
import { TransactionModal, type TransactionModalInput } from "@/features/transactions/transaction-modal"
import type { CardPurchase } from "@/types/domain"

interface Entry {
  transaction: (input?: TransactionModalInput) => void
  purchase: (input?: { cardId?: string; edit?: CardPurchase }) => void
  transfer: (input?: { from?: string }) => void
  pay: (input: PaymentInput) => void
}
const Context = createContext<Entry | null>(null)

/** Os formulários de lançamento vivem aqui para abrirem de qualquer tela. */
export function EntryProvider({ children }: { children: ReactNode }) {
  const transaction = useModal<TransactionModalInput>()
  const purchase = useModal<{ cardId?: string; edit?: CardPurchase }>()
  const transfer = useModal<{ from?: string }>()
  const payment = useModal<PaymentInput>()
  const entry = useMemo<Entry>(() => ({ transaction: transaction.show, purchase: purchase.show, transfer: transfer.show, pay: payment.show }),
    // Os setters por trás de show() são estáveis.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [])
  return (
    <Context value={entry}>
      {children}
      <TransactionModal key={`t${transaction.key}`} open={transaction.open} onOpenChange={transaction.onOpenChange} input={transaction.item ?? {}} />
      <PurchaseModal key={`c${purchase.key}`} open={purchase.open} onOpenChange={purchase.onOpenChange} {...purchase.item} />
      <TransferModal key={`f${transfer.key}`} open={transfer.open} onOpenChange={transfer.onOpenChange} {...transfer.item} />
      {payment.item && <PaymentModal key={`p${payment.key}`} open={payment.open} onOpenChange={payment.onOpenChange} input={payment.item} />}
    </Context>
  )
}
export const useEntry = () => {
  const entry = useContext(Context)
  if (!entry) throw new Error("useEntry precisa estar dentro de EntryProvider")
  return entry
}
