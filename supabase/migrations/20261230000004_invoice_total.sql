-- MeuSaldo · Valor da fatura informado direto, sem detalhar compra por compra.
-- Ele é uma compra especial presa a uma fatura (invoice_id): guarda só o que falta para o total
-- informado além das compras já detalhadas, então nada é contado duas vezes.

alter table public.card_purchases
  add column invoice_id uuid,
  add constraint card_purchases_invoice_fk foreign key (invoice_id, user_id) references public.card_invoices (id, user_id),
  add constraint card_purchases_invoice_single check (invoice_id is null or installments_count = 1);
create unique index card_purchases_invoice_key on public.card_purchases (invoice_id) where invoice_id is not null;

create or replace function app_private.build_installments(p_card public.credit_cards, p public.card_purchases) returns void
language plpgsql set search_path = '' as $$
declare
  v_month date := date_trunc('month', p.purchase_date)::date;
  v_closing date;
  v_base numeric(14,2) := trunc(p.amount / p.installments_count, 2);
  v_extra int := ((p.amount - v_base * p.installments_count) * 100)::int;
begin
  -- Valor da fatura: fica sempre na fatura escolhida, seja qual for a data.
  if p.invoice_id is not null then
    insert into public.card_installments (user_id, purchase_id, invoice_id, number, total, amount)
    values (p.user_id, p.id, p.invoice_id, 1, 1, p.amount);
    return;
  end if;

  select closing_date into v_closing from public.card_invoices where card_id = p_card.id and reference_month = v_month;
  v_closing := coalesce(v_closing, app_private.day_in_month(v_month, p_card.closing_day));
  if p.purchase_date >= v_closing then v_month := (v_month + interval '1 month')::date; end if;

  for n in 1 .. p.installments_count loop
    insert into public.card_installments (user_id, purchase_id, invoice_id, number, total, amount)
    values (p.user_id, p.id,
      app_private.ensure_invoice(p_card, (v_month + (n - 1) * interval '1 month')::date),
      n, p.installments_count, v_base + case when n <= v_extra then 0.01 else 0 end);
  end loop;
end $$;

-- p_due_month = mês do VENCIMENTO. Informar de novo substitui o valor anterior.
create function public.set_invoice_total(p_card_id uuid, p_due_month date, p_total numeric, p_category_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app_private.uid(); v_card public.credit_cards; v_invoice public.card_invoices; v public.card_purchases;
  v_month date := date_trunc('month', p_due_month)::date; v_detailed numeric; v_diff numeric; v_id uuid;
begin
  v_card := app_private.lock_card(p_card_id, v_user);
  if v_month is null then raise exception 'Escolha o mês da fatura.'; end if;
  perform app_private.check_purchase(v_user, p_total, p_category_id, 1);

  select * into v_invoice from public.card_invoices
  where card_id = v_card.id and due_date >= v_month and due_date < (v_month + interval '1 month')::date
  order by due_date limit 1;
  if not found then
    if not v_card.is_active then raise exception 'Este cartão está inativo.'; end if;
    -- Em dois passos: a fatura recém-criada não é visível na mesma consulta que a cria.
    v_id := app_private.ensure_invoice(v_card,
      case when v_card.due_day > v_card.closing_day then v_month else (v_month - interval '1 month')::date end);
    select * into v_invoice from public.card_invoices where id = v_id;
  end if;

  select coalesce(sum(ci.amount), 0) into v_detailed
  from public.card_installments ci join public.card_purchases p on p.id = ci.purchase_id
  where ci.invoice_id = v_invoice.id and p.invoice_id is null;
  v_diff := p_total - v_detailed;
  if v_diff < 0 then
    raise exception 'As compras já lançadas nesta fatura somam mais que o valor informado. Confira o total ou exclua alguma compra.';
  end if;

  delete from public.card_purchases where invoice_id = v_invoice.id;
  if v_diff > 0 then
    insert into public.card_purchases (user_id, card_id, description, amount, category_id, purchase_date, invoice_id)
    values (v_user, v_card.id, 'Valor da fatura', v_diff, p_category_id, v_invoice.due_date, v_invoice.id) returning * into v;
    perform app_private.build_installments(v_card, v);
  end if;
  if (select coalesce(sum(amount), 0) from public.invoice_payments where invoice_id = v_invoice.id) > p_total then
    raise exception 'Esta fatura já tem pagamentos maiores que o valor informado. Estorne o pagamento antes de diminuir o total.';
  end if;
  return v_invoice.id;
end $$;
revoke all on function public.set_invoice_total(uuid, date, numeric, uuid) from public, anon;
grant execute on function public.set_invoice_total(uuid, date, numeric, uuid) to authenticated;

-- O valor da fatura conta como despesa no vencimento: se o vencimento mudar, a data acompanha.
create function app_private.sync_invoice_total_date() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.card_purchases set purchase_date = new.due_date where invoice_id = new.id;
  return null;
end $$;
revoke all on function app_private.sync_invoice_total_date() from public;
create trigger card_invoices_sync_total after update of due_date on public.card_invoices
  for each row when (old.due_date <> new.due_date) execute function app_private.sync_invoice_total_date();

-- No patrimônio, o valor da fatura vira dívida no fechamento (ou no pagamento, se vier antes).
create or replace function public.financial_history(p_from date, p_to date)
returns table (month date, balance numeric, card_debt numeric, debts numeric, net_worth numeric)
language sql stable set search_path = '' as $$
  with points as (
    select m::date as month, least((m + interval '1 month - 1 day')::date, public.app_today()) as at
    from generate_series(date_trunc('month', p_from), date_trunc('month', least(p_to, public.app_today())), interval '1 month') m
  ), purchases as (
    select c.amount, case when c.invoice_id is null then c.purchase_date
      else least(i.closing_date, (select min(ip.paid_date) from public.invoice_payments ip where ip.invoice_id = i.id)) end as date
    from public.card_purchases c left join public.card_invoices i on i.id = c.invoice_id
  ), pos as (
    select p.month,
      coalesce((select sum(a.initial_balance) from public.accounts a where a.initial_balance_date <= p.at), 0)
        + coalesce((select sum(m.amount) from public.account_movements m where m.affects_balance and m.date <= p.at), 0) as balance,
      coalesce((select sum(c.amount) from purchases c where c.date <= p.at), 0)
        - coalesce((select sum(ip.amount) from public.invoice_payments ip where ip.paid_date <= p.at), 0) as card_debt,
      coalesce((select sum(i.amount) from public.debt_installment_details i join public.debts d on d.id = i.debt_id
        where d.status = 'active' and d.start_date <= p.at and not i.paid_before
          and (i.paid_date is null or i.paid_date > p.at)), 0) as debts
    from points p
  )
  select pos.month, pos.balance, pos.card_debt, pos.debts, pos.balance - pos.card_debt - pos.debts from pos order by 1
$$;
