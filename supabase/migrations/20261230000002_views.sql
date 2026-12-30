-- MeuSaldo · 2/3 · Views de cálculo (security_invoker: respeitam a RLS de quem consulta)

-- Tudo que entra ou sai de uma conta. É a única fonte dos saldos.
create view public.account_movements with (security_invoker = true) as
with moves as (
  select t.id, t.user_id, t.account_id, 'transaction' as origin, t.kind as direction, t.description,
    t.paid_date as date, case t.kind when 'income' then t.amount else -t.amount end as amount, t.category_id, t.created_at
  from public.transactions t where t.status in ('paid', 'received')
  union all
  select tr.id, tr.user_id, tr.from_account_id, 'transfer', 'out', 'Transferência para ' || d.name,
    tr.transfer_date, -tr.amount, null, tr.created_at
  from public.transfers tr join public.accounts d on d.id = tr.to_account_id
  union all
  select tr.id, tr.user_id, tr.to_account_id, 'transfer', 'in', 'Transferência de ' || o.name,
    tr.transfer_date, tr.amount, null, tr.created_at
  from public.transfers tr join public.accounts o on o.id = tr.from_account_id
  union all
  select p.id, p.user_id, p.account_id, 'invoice_payment', 'out', 'Pagamento de fatura · ' || c.name,
    p.paid_date, -p.amount, null, p.created_at
  from public.invoice_payments p
  join public.card_invoices i on i.id = p.invoice_id join public.credit_cards c on c.id = i.card_id
  union all
  select p.id, p.user_id, p.account_id, 'debt_payment', 'out',
    d.name || ' · parcela ' || i.number || '/' || d.installments_count, p.paid_date, -p.amount, d.category_id, p.created_at
  from public.debt_payments p
  join public.debt_installments i on i.id = p.installment_id join public.debts d on d.id = i.debt_id
  union all
  select d.id, d.user_id, d.deposit_account_id, 'debt_deposit', 'in', 'Crédito de empréstimo · ' || d.name,
    d.start_date, d.original_amount, null, d.created_at
  from public.debts d where d.deposit_account_id is not null
)
select m.*, (m.date >= a.initial_balance_date and m.date <= public.app_today()) as affects_balance
from moves m join public.accounts a on a.id = m.account_id;

create view public.goal_summaries with (security_invoker = true) as
select g.*, coalesce(e.total, 0)::numeric(14,2) as current_amount
from public.goals g
left join (
  select goal_id, sum(case kind when 'deposit' then amount else -amount end) as total
  from public.goal_entries group by goal_id
) e on e.goal_id = g.id;

create view public.account_summaries with (security_invoker = true) as
select a.*,
  (case when a.initial_balance_date <= public.app_today() then a.initial_balance else 0 end
    + coalesce(m.total, 0))::numeric(14,2) as balance,
  coalesce(r.total, 0)::numeric(14,2) as reserved
from public.accounts a
left join (select account_id, sum(amount) as total from public.account_movements where affects_balance group by account_id) m
  on m.account_id = a.id
left join (select account_id, sum(current_amount) as total from public.goal_summaries where status <> 'cancelled' group by account_id) r
  on r.account_id = a.id;

-- Status da fatura é derivado: nunca fica desatualizado.
create view public.invoice_summaries with (security_invoker = true) as
select i.*, c.name as card_name, c.color as card_color, s.total, s.paid, (s.total - s.paid)::numeric(14,2) as remaining,
  case
    when s.total > 0 and s.paid >= s.total then 'paid'
    when public.app_today() < i.closing_date then 'open'
    when s.total = 0 then 'closed'
    when public.app_today() > i.due_date then 'overdue'
    when s.paid > 0 or i.due_date - public.app_today() <= 5 then 'pending'
    else 'closed'
  end as status
from public.card_invoices i
join public.credit_cards c on c.id = i.card_id
cross join lateral (
  select
    coalesce((select sum(ci.amount) from public.card_installments ci where ci.invoice_id = i.id), 0)::numeric(14,2) as total,
    coalesce((select sum(p.amount) from public.invoice_payments p where p.invoice_id = i.id), 0)::numeric(14,2) as paid
) s;

-- Limite usado = todas as parcelas (inclusive futuras) - tudo que já foi pago.
create view public.card_summaries with (security_invoker = true) as
select c.*, u.used, (c.credit_limit - u.used)::numeric(14,2) as available
from public.credit_cards c
cross join lateral (
  select coalesce(sum(i.remaining), 0)::numeric(14,2) as used from public.invoice_summaries i where i.card_id = c.id
) u;

create view public.installment_details with (security_invoker = true) as
select ci.*, p.description, p.purchase_date, p.category_id, p.amount as purchase_amount, p.card_id,
  i.reference_month, i.closing_date, i.due_date, i.status as invoice_status,
  case i.status when 'paid' then 'paid' when 'overdue' then 'overdue' else 'pending' end as status
from public.card_installments ci
join public.card_purchases p on p.id = ci.purchase_id
join public.invoice_summaries i on i.id = ci.invoice_id;

create view public.debt_installment_details with (security_invoker = true) as
select i.*, d.name as debt_name, d.installments_count, d.status as debt_status,
  p.id as payment_id, p.amount as paid_amount, p.paid_date, p.account_id as paid_account_id,
  case
    when i.paid_before or p.id is not null then 'paid'
    when i.due_date < public.app_today() then 'overdue'
    else 'pending'
  end as status
from public.debt_installments i
join public.debts d on d.id = i.debt_id
left join public.debt_payments p on p.installment_id = i.id;

create view public.debt_summaries with (security_invoker = true) as
select d.*, s.total_amount, s.remaining, s.paid_total, s.paid_count, s.overdue_count, s.next_due_date,
  case when d.status = 'cancelled' then 'cancelled' when s.remaining = 0 then 'settled'
    when s.overdue_count > 0 then 'overdue' else 'active' end as situation
from public.debts d
cross join lateral (
  select sum(i.amount)::numeric(14,2) as total_amount,
    coalesce(sum(i.amount) filter (where i.status <> 'paid'), 0)::numeric(14,2) as remaining,
    coalesce(sum(coalesce(i.paid_amount, i.amount)) filter (where i.status = 'paid'), 0)::numeric(14,2) as paid_total,
    count(*) filter (where i.status = 'paid')::int as paid_count,
    count(*) filter (where i.status = 'overdue')::int as overdue_count,
    min(i.due_date) filter (where i.status <> 'paid') as next_due_date
  from public.debt_installment_details i where i.debt_id = d.id
) s;

-- Razão por competência: o que conta como receita/despesa. Transferências, pagamentos de
-- fatura e aportes em metas ficam de fora por definição.
create view public.ledger_entries with (security_invoker = true) as
select t.id, t.user_id, 'transaction' as origin, t.kind, t.description, t.category_id, t.account_id, null::uuid as card_id,
  t.competence_date as date, t.amount, (t.status = 'pending') as is_pending
from public.transactions t where t.status <> 'cancelled'
union all
select p.id, p.user_id, 'card', 'expense', p.description, p.category_id, null, p.card_id, p.purchase_date, p.amount, false
from public.card_purchases p join public.profiles f on f.id = p.user_id and f.card_accounting = 'purchase'
union all
select ci.id, ci.user_id, 'card', 'expense',
  p.description || case when ci.total > 1 then ' (' || ci.number || '/' || ci.total || ')' else '' end,
  p.category_id, null, p.card_id, i.due_date, ci.amount, false
from public.card_installments ci
join public.card_purchases p on p.id = ci.purchase_id
join public.card_invoices i on i.id = ci.invoice_id
join public.profiles f on f.id = ci.user_id and f.card_accounting = 'installment'
union all
select p.id, p.user_id, 'debt', 'expense', d.name || ' · parcela ' || i.number || '/' || d.installments_count,
  d.category_id, p.account_id, null, p.paid_date, p.amount, false
from public.debt_payments p
join public.debt_installments i on i.id = p.installment_id
join public.debts d on d.id = i.debt_id and d.count_as_expense;

-- Compromissos em aberto, para alertas e próximos vencimentos.
create view public.commitments with (security_invoker = true) as
select t.id, t.user_id, case t.kind when 'expense' then 'payable' else 'receivable' end as type,
  t.description, t.due_date, t.amount, null::uuid as parent_id
from public.transactions t where t.status = 'pending'
union all
select i.id, i.user_id, 'invoice', 'Fatura ' || i.card_name, i.due_date, i.remaining, i.card_id
from public.invoice_summaries i where i.remaining > 0
union all
select i.id, i.user_id, 'debt', i.debt_name || ' · parcela ' || i.number || '/' || i.installments_count, i.due_date, i.amount, i.debt_id
from public.debt_installment_details i where i.status <> 'paid' and i.debt_status = 'active';

do $$
declare v text;
begin
  foreach v in array array['account_movements','goal_summaries','account_summaries','invoice_summaries','card_summaries',
    'installment_details','debt_installment_details','debt_summaries','ledger_entries','commitments'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', v);
    execute format('grant select on public.%I to authenticated', v);
  end loop;
end $$;
