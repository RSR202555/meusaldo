import type { PGlite } from "@electric-sql/pglite"
import { beforeAll, beforeEach, describe, expect, it } from "vitest"
import { asUser, createDb } from "./db.ts"

let db: PGlite
let user: string
let nubank: string
let bb: string
let n = 0

type Row = Record<string, any>
const q = async (sql: string, params: unknown[] = []) => (await asUser<Row>(db, user, sql, params)).rows
const one = async (sql: string, params: unknown[] = []) => (await q(sql, params))[0]!
const newUser = async () =>
  (await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [`u${n++}@teste.local`])).rows[0]!.id
const account = async (name: string, balance: number, date = "2020-01-01") =>
  (await one("insert into accounts (name, type, initial_balance, initial_balance_date) values ($1,'checking',$2,$3) returning id", [name, balance, date])).id as string
const balance = async (id: string) => (await one("select balance from account_summaries where id=$1", [id])).balance
const category = async (name: string) => (await one("select id from categories where name=$1", [name])).id as string
const card = async (limit = 5000, closing = 5, due = 12) =>
  (await one("insert into credit_cards (name, credit_limit, closing_day, due_day) values ('Roxo',$1,$2,$3) returning id", [limit, closing, due])).id as string
const buy = async (cardId: string, amount: number, date: string, times = 1) =>
  (await one("select create_card_purchase($1,'Compra',$2,$3,$4,$5) id", [cardId, amount, await category("Compras"), date, times])).id as string
const today = async () => (await one("select app_today()::text d")).d as string
const totals = async (from = "2000-01-01", to = "2100-01-01") => {
  const rows = await q("select kind, sum(total) total from ledger_summary($1,$2) group by kind", [from, to])
  return { income: rows.find((r) => r.kind === "income")?.total ?? 0, expense: rows.find((r) => r.kind === "expense")?.total ?? 0 }
}

beforeAll(async () => { db = await createDb() }, 60_000)
beforeEach(async () => {
  user = await newUser()
  nubank = await account("Nubank", 1000)
  bb = await account("Banco do Brasil", 0)
})

describe("contas, movimentações e transferências", () => {
  it("cria perfil e as 17 categorias padrão no cadastro", async () => {
    expect((await one("select count(*)::int c from categories")).c).toBe(17)
    expect((await one("select card_accounting m from profiles")).m).toBe("purchase")
  })

  it("só movimenta o saldo quando o lançamento é efetivado", async () => {
    await q("insert into transactions (kind, description, amount, competence_date) values ('expense','Luz',150,'2025-01-10')")
    expect(await balance(nubank)).toBe(1000)
    await q("insert into transactions (kind, description, amount, account_id, status, paid_date) values ('income','Salário',500,$1,'received','2025-01-10')", [nubank])
    expect(await balance(nubank)).toBe(1500)
  })

  it("ignora no saldo o que ocorreu antes da data do saldo inicial", async () => {
    const a = await account("Nova", 300, "2025-06-01")
    await q("insert into transactions (kind, description, amount, account_id, status, paid_date) values ('expense','Antiga',50,$1,'paid','2025-05-31')", [a])
    expect(await balance(a)).toBe(300)
  })

  it("transfere sem criar receita nem despesa", async () => {
    await q("insert into transfers (from_account_id, to_account_id, amount, transfer_date) values ($1,$2,500,'2025-01-10')", [nubank, bb])
    expect([await balance(nubank), await balance(bb)]).toEqual([500, 500])
    expect(await totals()).toEqual({ income: 0, expense: 0 })
  })

  it("impede transferir para a mesma conta e valores não positivos", async () => {
    await expect(q("insert into transfers (from_account_id, to_account_id, amount) values ($1,$1,10)", [nubank])).rejects.toThrow(/distinct_accounts/)
    await expect(q("insert into transfers (from_account_id, to_account_id, amount) values ($1,$2,0)", [nubank, bb])).rejects.toThrow()
  })

  it("recusa status e categoria incompatíveis com o tipo", async () => {
    await expect(q("insert into transactions (kind, description, amount, account_id, status, paid_date) values ('income','x',1,$1,'paid','2025-01-01')", [nubank])).rejects.toThrow(/status_kind/)
    await expect(q("insert into transactions (kind, description, amount, status) values ('expense','x',1,'paid')")).rejects.toThrow(/settled/)
    await expect(q("insert into transactions (kind, description, amount, category_id) values ('income','x',1,$1)", [await category("Moradia")])).rejects.toThrow(/foreign key/)
  })
})

describe("contas a pagar e a receber", () => {
  it("baixa uma única vez, com conta, data e valor", async () => {
    const { id } = await one("insert into transactions (kind, description, amount) values ('expense','Aluguel',400) returning id")
    await q("select settle_transaction($1,$2,'2025-01-05',410)", [id, nubank])
    await expect(q("select settle_transaction($1,$2,'2025-01-05')", [id, nubank])).rejects.toThrow(/já foi baixado/)
    expect(await balance(nubank)).toBe(590)
    expect((await totals()).expense).toBe(410)
    expect(await one("select status, paid_date from transactions where id=$1", [id])).toEqual({ status: "paid", paid_date: "2025-01-05" })
  })

  it("recebimento vira 'received' e reabrir devolve o saldo", async () => {
    const { id } = await one("insert into transactions (kind, description, amount) values ('income','Reembolso',80) returning id")
    await q("select settle_transaction($1,$2,'2025-01-05')", [id, bb])
    expect(await balance(bb)).toBe(80)
    await q("update transactions set status='pending' where id=$1", [id])
    expect(await balance(bb)).toBe(0)
  })

  it("recusa data futura", async () => {
    const { id } = await one("insert into transactions (kind, description, amount) values ('expense','x',1) returning id")
    await expect(q("select settle_transaction($1,$2,app_today()+1)", [id, nubank])).rejects.toThrow(/futura/)
  })
})

describe("cartões, faturas e parcelamentos", () => {
  it("R$ 1.200 em 6x gera 6 parcelas de R$ 200 em faturas consecutivas", async () => {
    const c = await card()
    await buy(c, 1200, "2025-01-03", 6)
    const rows = await q("select amount, due_date from installment_details order by number")
    expect(rows.map((r) => r.amount)).toEqual(Array(6).fill(200))
    expect(rows.map((r) => r.due_date)).toEqual(["2025-01-12", "2025-02-12", "2025-03-12", "2025-04-12", "2025-05-12", "2025-06-12"])
  })

  it.each([[100, 3], [0.1, 7], [999.99, 12], [1234.57, 72]])("a soma das parcelas é exata: %s em %sx", async (amount, times) => {
    const c = await card()
    await buy(c, amount, "2025-01-03", times)
    const r = await one("select sum(amount) s, max(amount)-min(amount) d, count(*)::int c from card_installments")
    expect(r.s).toBe(amount)
    expect(r.c).toBe(times)
    expect(r.d).toBeLessThanOrEqual(0.01)
  })

  it("compra no dia do fechamento cai na próxima fatura; vencimento menor que fechamento vira o mês", async () => {
    const c = await card(5000, 25, 5)
    await buy(c, 10, "2025-01-24")
    await buy(c, 20, "2025-01-25")
    expect(await q("select total, due_date from invoice_summaries order by due_date")).toEqual([
      { total: 10, due_date: "2025-02-05" }, { total: 20, due_date: "2025-03-05" }])
  })

  it("ajusta dias inexistentes ao fim do mês", async () => {
    const c = await card(5000, 31, 10)
    await buy(c, 10, "2025-02-10")
    expect(await one("select closing_date, due_date from card_invoices")).toEqual({ closing_date: "2025-02-28", due_date: "2025-03-10" })
  })

  it("pagar a fatura debita a conta, libera limite e NÃO gera segunda despesa", async () => {
    const c = await card(1000)
    await buy(c, 600, "2025-01-03", 2)
    expect((await one("select available a from card_summaries")).a).toBe(400)
    const inv = await one("select id from invoice_summaries order by due_date limit 1")
    await q("select pay_invoice($1,$2,300,'2025-01-12')", [inv.id, nubank])
    expect(await balance(nubank)).toBe(700)
    expect((await totals()).expense).toBe(600)
    expect((await one("select available a from card_summaries")).a).toBe(700)
    expect((await one("select status s from invoice_summaries where id=$1", [inv.id])).s).toBe("paid")
    await expect(q("select pay_invoice($1,$2,1,'2025-01-12')", [inv.id, nubank])).rejects.toThrow(/não tem valor em aberto/)
  })

  it("aceita pagamento parcial e recusa excedente", async () => {
    const c = await card()
    await buy(c, 100, "2025-01-03")
    const { id } = await one("select id from card_invoices")
    await q("select pay_invoice($1,$2,40,'2025-01-10')", [id, nubank])
    await expect(q("select pay_invoice($1,$2,60.01,'2025-01-10')", [id, nubank])).rejects.toThrow(/maior que o valor/)
    expect(await one("select remaining, status from invoice_summaries")).toEqual({ remaining: 60, status: "overdue" })
  })

  it("bloqueia alterar compra de fatura paga, e permite após estorno", async () => {
    const c = await card()
    const p = await buy(c, 100, "2025-01-03")
    const { id } = await one("select id from card_invoices")
    const { pay } = await one("select pay_invoice($1,$2,100,'2025-01-10') pay", [id, nubank])
    await expect(q("select delete_card_purchase($1)", [p])).rejects.toThrow(/Estorne/)
    await expect(q("select update_card_purchase($1,'x',50,null,'2025-01-03',1)", [p])).rejects.toThrow(/Estorne/)
    expect((await one("select sum(amount) s from card_installments")).s).toBe(100)
    await q("select update_card_purchase($1,'Novo nome',100,null,'2025-01-03',1)", [p])
    await q("delete from invoice_payments where id=$1", [pay])
    await q("select delete_card_purchase($1)", [p])
    expect(await balance(nubank)).toBe(1000)
    expect((await one("select available a from card_summaries")).a).toBe(5000)
  })

  it("respeita o modelo de contabilização escolhido, sem mudar o total", async () => {
    const c = await card()
    await buy(c, 1200, "2025-01-03", 6)
    expect((await totals("2025-01-01", "2025-01-31")).expense).toBe(1200)
    await q("update profiles set card_accounting='installment'")
    expect((await totals("2025-01-01", "2025-01-31")).expense).toBe(200)
    expect((await totals()).expense).toBe(1200)
  })

  it("mudar o fechamento só afeta faturas ainda abertas", async () => {
    const c = await card()
    await buy(c, 10, "2025-01-03")
    await buy(c, 10, await today(), 3)
    await q("update credit_cards set closing_day=8, due_day=20")
    const rows = await q("select closing_date, due_date, closing_date > app_today() as open from card_invoices")
    expect(rows.find((r) => r.due_date.startsWith("2025-01"))!.closing_date).toBe("2025-01-05")
    expect(rows.filter((r) => r.open).length).toBeGreaterThan(0)
    for (const r of rows.filter((x) => x.open)) expect(r.closing_date.slice(8)).toBe("08")
  })

  const setTotal = (c: string, month: string, total: number, cat: string | null = null) => q("select set_invoice_total($1,$2,$3,$4)", [c, month, total, cat])

  it("valor da fatura informado direto cai no mês do vencimento e é pago sem segunda despesa", async () => {
    const c = await card(10000, 29, 11)
    await setTotal(c, "2025-01-01", 850.5, await category("Outros"))
    expect(await one("select total, closing_date, due_date from invoice_summaries")).toEqual({ total: 850.5, closing_date: "2024-12-29", due_date: "2025-01-11" })
    expect((await totals("2025-01-01", "2025-01-31")).expense).toBe(850.5)
    expect((await one("select available a from card_summaries")).a).toBe(9149.5)
    const { id } = await one("select id from card_invoices")
    await q("select pay_invoice($1,$2,850.5,'2025-01-11')", [id, nubank])
    expect(await balance(nubank)).toBe(149.5)
    expect((await totals()).expense).toBe(850.5)
    await expect(setTotal(c, "2025-01-01", 800)).rejects.toThrow(/Estorne/)
    const history = await q("select card_debt from financial_history('2024-11-01','2025-01-31')")
    expect(history.map((h) => h.card_debt)).toEqual([0, 850.5, 0])
  })

  it("valor da fatura completa as compras detalhadas sem contar em dobro, e informar de novo substitui", async () => {
    const c = await card()
    await buy(c, 300, "2025-01-03", 3)
    await setTotal(c, "2025-01-01", 500)
    await setTotal(c, "2025-01-20", 450)
    expect((await q("select total from invoice_summaries order by due_date")).map((r) => r.total)).toEqual([450, 100, 100])
    await buy(c, 50, "2025-01-04")
    await setTotal(c, "2025-01-01", 450)
    expect((await one("select amount a from card_purchases where invoice_id is not null")).a).toBe(300)
    await expect(setTotal(c, "2025-01-01", 149.99)).rejects.toThrow(/somam mais/)
    await setTotal(c, "2025-01-01", 150)
    expect((await one("select count(*)::int n from card_purchases where invoice_id is not null")).n).toBe(0)
  })

  it("valor da fatura não muda de fatura ao ser editado nem aceita cartão de outro usuário", async () => {
    const c = await card()
    await setTotal(c, "2025-01-01", 100)
    const p = await one("select id from card_purchases")
    await q("select update_card_purchase($1,'Valor da fatura',120,null,'2025-06-20',1)", [p.id])
    expect(await one("select total, due_date from invoice_summaries")).toEqual({ total: 120, due_date: "2025-01-12" })
    for (const bad of [0, -5, 1.234]) await expect(setTotal(c, "2025-01-01", bad)).rejects.toThrow(/valor válido/)
    user = await newUser()
    await expect(setTotal(c, "2025-01-01", 100)).rejects.toThrow(/não encontrado/)
  })

  it("mudar o vencimento do cartão leva junto a data do valor informado", async () => {
    const c = await card(5000, 5, 12)
    const month = (await one("select (date_trunc('month', app_today()) + interval '2 months')::date::text m")).m as string
    await setTotal(c, month, 100)
    await q("update credit_cards set closing_day=25, due_day=3")
    const r = await one("select p.purchase_date, i.due_date from card_purchases p join card_invoices i on i.id = p.invoice_id")
    expect(r.purchase_date).toBe(r.due_date)
    expect(r.due_date.slice(8)).toBe("03")
  })

  it("fatura futura fica aberta", async () => {
    await buy(await card(), 10, await today())
    expect((await one("select status s from invoice_summaries")).s).toMatch(/open/)
  })
})

describe("metas", () => {
  it("aporte reserva sem mexer no saldo e não passa do saldo livre", async () => {
    const { id } = await one("insert into goals (name, target_amount, account_id) values ('Reserva',5000,$1) returning id", [nubank])
    await q("select add_goal_entry($1,'deposit',800,'2025-01-10')", [id])
    expect(await one("select balance, reserved from account_summaries where id=$1", [nubank])).toEqual({ balance: 1000, reserved: 800 })
    await expect(q("select add_goal_entry($1,'deposit',201,'2025-01-10')", [id])).rejects.toThrow(/saldo livre/)
    await expect(q("select add_goal_entry($1,'withdraw',801,'2025-01-10')", [id])).rejects.toThrow(/maior que o valor acumulado/)
    await q("select add_goal_entry($1,'withdraw',300,'2025-01-10')", [id])
    expect((await one("select current_amount c from goal_summaries")).c).toBe(500)
    const dep = await one("select id from goal_entries where kind='deposit'")
    await expect(q("select delete_goal_entry($1)", [dep.id])).rejects.toThrow(/negativa/)
  })
})

describe("dívidas", () => {
  const debt = (asExpense: boolean, deposit: string | null = null) =>
    one("select create_debt('Empréstimo','Banco','loan',1000,2,4,300,'2025-01-01','2025-01-31',1,$1,$2) id", [deposit, asExpense])

  it("gera parcelas, considera as já pagas e impede pagamento duplicado", async () => {
    const { id } = await debt(true)
    expect((await q("select due_date from debt_installments order by number")).map((r) => r.due_date)).toEqual(["2025-01-31", "2025-02-28", "2025-03-31", "2025-04-30"])
    expect(await one("select remaining, paid_count, total_amount from debt_summaries")).toEqual({ remaining: 900, paid_count: 1, total_amount: 1200 })
    const i = await one("select id from debt_installments where number=2")
    await q("select pay_debt_installment($1,$2,310,'2025-03-02')", [i.id, nubank])
    await expect(q("select pay_debt_installment($1,$2,300,'2025-03-02')", [i.id, nubank])).rejects.toThrow(/já foi paga/)
    expect(await balance(nubank)).toBe(690)
    expect((await totals()).expense).toBe(310)
    await expect(q("delete from debts where id=$1", [id])).rejects.toThrow(/foreign key/)
  })

  it("crédito do empréstimo entra no saldo sem virar receita; parcela pode não contar como despesa", async () => {
    await debt(false, bb)
    expect(await balance(bb)).toBe(1000)
    const i = await one("select id from debt_installments where number=2")
    await q("select pay_debt_installment($1,$2,300,'2025-03-02')", [i.id, bb])
    expect(await balance(bb)).toBe(700)
    expect(await totals()).toEqual({ income: 0, expense: 0 })
  })
})

describe("relatórios", () => {
  it("evolução patrimonial desconta cartão e dívidas", async () => {
    await buy(await card(), 200, "2025-02-01")
    await one("select create_debt('D','','loan',500,0,1,500,'2025-03-01','2025-04-01')")
    const rows = await q("select * from financial_history('2025-01-01','2025-03-31')")
    expect(rows.map((r) => [r.balance, r.card_debt, r.debts, r.net_worth])).toEqual([[1000, 0, 0, 1000], [1000, 200, 0, 800], [1000, 200, 500, 300]])
  })

  it("compromissos reúnem pendências sem duplicar", async () => {
    await q("insert into transactions (kind, description, amount) values ('expense','Luz',50),('income','Venda',70)")
    await buy(await card(), 200, "2025-02-01")
    await one("select create_debt('D','','loan',500,0,2,250,'2025-03-01','2025-04-01')")
    const rows = await q("select type, sum(amount) total from commitments group by type order by type")
    expect(rows).toEqual([{ type: "debt", total: 500 }, { type: "invoice", total: 200 }, { type: "payable", total: 50 }, { type: "receivable", total: 70 }])
  })
})

describe("segurança", () => {
  it("um usuário não lê, altera nem referencia dados de outro", async () => {
    const c = await card()
    const p = await buy(c, 100, "2025-01-03")
    const inv = await one("select id from card_invoices")
    const goal = await one("insert into goals (name, target_amount) values ('G',10) returning id")
    const tx = await one("insert into transactions (kind, description, amount) values ('expense','x',1) returning id")
    user = await newUser()
    const mine = await account("Minha", 100)
    for (const t of ["accounts", "account_summaries", "account_movements", "transactions", "credit_cards", "card_summaries", "card_purchases", "card_installments",
      "installment_details", "invoice_summaries", "goals", "goal_summaries", "ledger_entries", "commitments", "debt_summaries"])
      expect((await q(`select * from ${t} where user_id <> $1`, [user])).length, t).toBe(0)
    expect((await q("select * from profiles")).length).toBe(1)
    await expect(q("select delete_card_purchase($1)", [p])).rejects.toThrow(/não encontrada/)
    await expect(q("select pay_invoice($1,$2,1,'2025-01-10')", [inv.id, mine])).rejects.toThrow(/não encontrada/)
    await expect(q("select add_goal_entry($1,'deposit',1,'2025-01-10')", [goal.id])).rejects.toThrow(/não encontrada/)
    await expect(q("select settle_transaction($1,$2,'2025-01-10')", [tx.id, mine])).rejects.toThrow(/não encontrado/)
    await expect(q("insert into transfers (from_account_id, to_account_id, amount) values ($1,$2,10)", [nubank, mine])).rejects.toThrow(/foreign key/)
    await expect(q("insert into accounts (user_id, name, type) values ($1,'x','cash')", [await newUser()])).rejects.toThrow(/row-level security/)
  })

  it("anônimo não acessa nada e o usuário não escreve direto em faturas e parcelas", async () => {
    for (const sql of ["select * from accounts", "select * from account_summaries", "select * from ledger_summary('2025-01-01','2025-01-02')"])
      await expect(asUser(db, null, sql)).rejects.toThrow(/permission denied/)
    for (const t of ["card_invoices", "card_purchases", "card_installments", "invoice_payments", "goal_entries", "debt_payments", "debt_installments"])
      await expect(q(`insert into ${t} (user_id) values ($1)`, [user]), t).rejects.toThrow(/permission denied/)
    await expect(q("select app_private.setup_user($1,'x')", [user])).rejects.toThrow(/permission denied/)
  })

  it("excluir o usuário remove todos os dados dele", async () => {
    const c = await card()
    await buy(c, 100, "2025-01-03", 3)
    const { id } = await one("select id from card_invoices limit 1")
    await q("select pay_invoice($1,$2,10,'2025-01-10')", [id, nubank])
    await q("insert into transactions (kind, description, amount, account_id, status, paid_date) values ('expense','x',1,$1,'paid','2025-01-01')", [nubank])
    await db.query("delete from auth.users where id=$1", [user])
    expect((await db.query("select 1 from accounts where user_id=$1", [user])).rows.length).toBe(0)
  })
})
