import { useWatch } from "react-hook-form"
import * as z from "zod"
import { DateField, FormModal, MoneyField, SelectField, zod } from "@/components/shared/form"
import { useAccountOptions } from "@/hooks/options"
import { byId, rpc, useAccounts, useAction } from "@/hooks/queries"
import { today } from "@/lib/date"
import { formatMoney } from "@/lib/money"

/** Uma única tela para baixar qualquer obrigação; cada tipo chama a função atômica correspondente. */
export interface PaymentInput {
  type: "payable" | "receivable" | "invoice" | "debt"
  id: string
  description: string
  amount: number
  accountId?: string | null
}
const RPC = {
  payable: ["settle_transaction", "p_id"], receivable: ["settle_transaction", "p_id"],
  invoice: ["pay_invoice", "p_invoice_id"], debt: ["pay_debt_installment", "p_installment_id"],
} as const

function BalanceHint() {
  const [accountId, amount] = useWatch({ name: ["account_id", "amount"] })
  const account = byId(useAccounts().data).get(accountId)
  if (!account || amount <= account.balance) return null
  return <p role="status" className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">O saldo de {account.name} é {formatMoney(account.balance)} e ficará negativo.</p>
}

export function PaymentModal({ open, onOpenChange, input }: { open: boolean; onOpenChange: (open: boolean) => void; input: PaymentInput }) {
  const receiving = input.type === "receivable"
  const accounts = useAccountOptions(input.accountId)
  const schema = z.object({
    amount: input.type === "invoice" ? zod.money.max(input.amount, `O valor em aberto é ${formatMoney(input.amount)}`) : zod.money,
    account_id: zod.id("Escolha a conta"), paid_date: zod.date.refine((d) => d <= today(), "A data não pode ser futura"),
  })
  const pay = useAction((v: z.infer<typeof schema>) => {
    const [name, idParam] = RPC[input.type]
    return rpc(name, { [idParam]: input.id, p_account_id: v.account_id, p_amount: v.amount, p_paid_date: v.paid_date })
  }, receiving ? "Recebimento confirmado" : "Pagamento registrado")
  return (
    <FormModal open={open} onOpenChange={onOpenChange} title={receiving ? "Confirmar recebimento" : "Registrar pagamento"} description={input.description}
      schema={schema} defaults={{ amount: input.amount, account_id: input.accountId ?? accounts[0]?.value, paid_date: today() }}
      submitLabel={receiving ? "Confirmar recebimento" : "Registrar pagamento"} onSubmit={pay.mutateAsync}>
      <MoneyField name="amount" label={receiving ? "Valor recebido" : "Valor pago"} large
        hint={input.type === "invoice" ? "Pode ser parcial. O pagamento da fatura não vira uma nova despesa." : "Ajuste se houve juros ou desconto."} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField name="account_id" label={receiving ? "Entrou na conta" : "Saiu da conta"} options={accounts} />
        <DateField name="paid_date" label="Data" max={today()} />
      </div>
      {!receiving && <BalanceHint />}
    </FormModal>
  )
}
