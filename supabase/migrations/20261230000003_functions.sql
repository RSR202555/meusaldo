-- MeuSaldo · 3/3 · Operações financeiras atômicas e relatórios
-- As funções de escrita são SECURITY DEFINER porque o usuário não tem escrita direta nessas
-- tabelas; por isso TODAS filtram explicitamente por auth.uid().

create function app_private.uid() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sessão expirada. Entre novamente.'; end if;
  return auth.uid();
end $$;

create function app_private.day_in_month(p_month date, p_day int) returns date
language sql immutable set search_path = '' as $$
  select (date_trunc('month', p_month)
    + (least(p_day, extract(day from date_trunc('month', p_month) + interval '1 month - 1 day')::int) - 1) * interval '1 day')::date
$$;

create function app_private.check_payment(p_user uuid, p_account uuid, p_amount numeric, p_date date) returns void
language plpgsql set search_path = '' as $$
begin
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Informe um valor válido, maior que zero.'; end if;
  if p_date is null or p_date > public.app_today() then raise exception 'A data não pode ser futura.'; end if;
  if not exists (select 1 from public.accounts where id = p_account and user_id = p_user and is_active) then
    raise exception 'Escolha uma conta ativa.';
  end if;
end $$;

-- ---------- Contas a pagar / receber ----------
create function public.settle_transaction(p_id uuid, p_account_id uuid, p_paid_date date, p_amount numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v public.transactions;
begin
  -- O lock faz um segundo clique simultâneo esperar e então encontrar o registro já baixado.
  select * into v from public.transactions where id = p_id and user_id = v_user for update;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  if v.status in ('paid', 'received') then raise exception 'Este lançamento já foi baixado.'; end if;
  if v.status = 'cancelled' then raise exception 'Este lançamento está cancelado.'; end if;
  perform app_private.check_payment(v_user, p_account_id, coalesce(p_amount, v.amount), p_paid_date);
  update public.transactions set
    status = case v.kind when 'expense' then 'paid' else 'received' end,
    account_id = p_account_id, paid_date = p_paid_date, amount = coalesce(p_amount, amount)
  where id = p_id;
end $$;

-- ---------- Cartões ----------
create function app_private.invoice_dates(p_month date, p_closing int, p_due int, out closing_date date, out due_date date)
language sql immutable set search_path = '' as $$
  select app_private.day_in_month(p_month, p_closing),
    app_private.day_in_month(case when p_due > p_closing then p_month else (p_month + interval '1 month')::date end, p_due)
$$;

create function app_private.ensure_invoice(p_card public.credit_cards, p_month date) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.card_invoices (user_id, card_id, reference_month, closing_date, due_date)
  select p_card.user_id, p_card.id, p_month, d.closing_date, d.due_date
  from app_private.invoice_dates(p_month, p_card.closing_day, p_card.due_day) d
  on conflict (card_id, reference_month) do nothing;
  select id into v_id from public.card_invoices where card_id = p_card.id and reference_month = p_month;
  return v_id;
end $$;

-- Distribui as parcelas nas faturas. Compra feita no dia do fechamento já cai na próxima.
-- Os centavos que sobram da divisão vão para as primeiras parcelas; a soma é sempre exata.
create function app_private.build_installments(p_card public.credit_cards, p public.card_purchases) returns void
language plpgsql set search_path = '' as $$
declare
  v_month date := date_trunc('month', p.purchase_date)::date;
  v_closing date;
  v_base numeric(14,2) := trunc(p.amount / p.installments_count, 2);
  v_extra int := ((p.amount - v_base * p.installments_count) * 100)::int;
begin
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

create function app_private.assert_not_overpaid(p_card uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.card_invoices i where i.card_id = p_card
      and (select coalesce(sum(amount), 0) from public.invoice_payments where invoice_id = i.id)
        > (select coalesce(sum(amount), 0) from public.card_installments where invoice_id = i.id)
  ) then
    raise exception 'Esta compra está em uma fatura com pagamento registrado. Estorne o pagamento da fatura antes de alterar.';
  end if;
end $$;

create function app_private.lock_card(p_card uuid, p_user uuid) returns public.credit_cards
language plpgsql set search_path = '' as $$
declare v public.credit_cards;
begin
  select * into v from public.credit_cards where id = p_card and user_id = p_user for update;
  if not found then raise exception 'Cartão não encontrado.'; end if;
  return v;
end $$;

create function app_private.check_purchase(p_user uuid, p_amount numeric, p_category uuid, p_installments int) returns void
language plpgsql set search_path = '' as $$
begin
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Informe um valor válido, maior que zero.'; end if;
  if p_installments is null or p_installments not between 1 and 72 then raise exception 'O número de parcelas deve ficar entre 1 e 72.'; end if;
  if p_amount < p_installments * 0.01 then raise exception 'O valor é pequeno demais para tantas parcelas.'; end if;
  if p_category is not null and not exists (select 1 from public.categories where id = p_category and user_id = p_user and kind = 'expense') then
    raise exception 'Escolha uma categoria de despesa.';
  end if;
end $$;

create function public.create_card_purchase(p_card_id uuid, p_description text, p_amount numeric, p_category_id uuid,
  p_purchase_date date, p_installments int default 1, p_notes text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v_card public.credit_cards; v public.card_purchases;
begin
  v_card := app_private.lock_card(p_card_id, v_user);
  if not v_card.is_active then raise exception 'Este cartão está inativo.'; end if;
  perform app_private.check_purchase(v_user, p_amount, p_category_id, p_installments);
  insert into public.card_purchases (user_id, card_id, description, amount, category_id, purchase_date, installments_count, notes)
  values (v_user, p_card_id, trim(p_description), p_amount, p_category_id, p_purchase_date, p_installments, coalesce(p_notes, ''))
  returning * into v;
  perform app_private.build_installments(v_card, v);
  return v.id;
end $$;

create function public.update_card_purchase(p_id uuid, p_description text, p_amount numeric, p_category_id uuid,
  p_purchase_date date, p_installments int, p_notes text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v_old public.card_purchases; v public.card_purchases; v_card public.credit_cards;
begin
  select * into v_old from public.card_purchases where id = p_id and user_id = v_user;
  if not found then raise exception 'Compra não encontrada.'; end if;
  v_card := app_private.lock_card(v_old.card_id, v_user);
  select * into v_old from public.card_purchases where id = p_id;
  perform app_private.check_purchase(v_user, p_amount, p_category_id, p_installments);
  update public.card_purchases set description = trim(p_description), amount = p_amount, category_id = p_category_id,
    purchase_date = p_purchase_date, installments_count = p_installments, notes = coalesce(p_notes, '')
  where id = p_id returning * into v;
  -- Só refaz as parcelas se algo financeiro mudou.
  if (v.amount, v.purchase_date, v.installments_count) is distinct from (v_old.amount, v_old.purchase_date, v_old.installments_count) then
    delete from public.card_installments where purchase_id = p_id;
    perform app_private.build_installments(v_card, v);
    perform app_private.assert_not_overpaid(v_card.id);
  end if;
end $$;

create function public.delete_card_purchase(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v_card uuid;
begin
  select card_id into v_card from public.card_purchases where id = p_id and user_id = v_user;
  if not found then raise exception 'Compra não encontrada.'; end if;
  perform app_private.lock_card(v_card, v_user);
  delete from public.card_purchases where id = p_id;
  perform app_private.assert_not_overpaid(v_card);
end $$;

create function public.pay_invoice(p_invoice_id uuid, p_account_id uuid, p_amount numeric, p_paid_date date, p_notes text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v_card uuid; v_remaining numeric; v_id uuid;
begin
  select card_id into v_card from public.card_invoices where id = p_invoice_id and user_id = v_user;
  if not found then raise exception 'Fatura não encontrada.'; end if;
  perform app_private.lock_card(v_card, v_user);
  perform app_private.check_payment(v_user, p_account_id, p_amount, p_paid_date);
  select (select coalesce(sum(amount), 0) from public.card_installments where invoice_id = p_invoice_id)
       - (select coalesce(sum(amount), 0) from public.invoice_payments where invoice_id = p_invoice_id) into v_remaining;
  if v_remaining <= 0 then raise exception 'Esta fatura não tem valor em aberto.'; end if;
  if p_amount > v_remaining then raise exception 'O pagamento é maior que o valor em aberto da fatura.'; end if;
  insert into public.invoice_payments (user_id, invoice_id, account_id, amount, paid_date, notes)
  values (v_user, p_invoice_id, p_account_id, p_amount, p_paid_date, coalesce(p_notes, '')) returning id into v_id;
  return v_id;
end $$;

-- Mudou o fechamento/vencimento do cartão: só as faturas ainda abertas acompanham.
create function app_private.sync_open_invoices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.card_invoices i set
    closing_date = (app_private.invoice_dates(i.reference_month, new.closing_day, new.due_day)).closing_date,
    due_date = (app_private.invoice_dates(i.reference_month, new.closing_day, new.due_day)).due_date
  where i.card_id = new.id and i.closing_date > public.app_today();
  return null;
end $$;
create trigger credit_cards_sync_invoices after update of closing_day, due_day on public.credit_cards
  for each row when (old.closing_day <> new.closing_day or old.due_day <> new.due_day)
  execute function app_private.sync_open_invoices();

-- ---------- Metas ----------
create function public.add_goal_entry(p_goal_id uuid, p_kind text, p_amount numeric, p_date date, p_notes text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v_goal public.goals; v_current numeric; v_free numeric;
begin
  select * into v_goal from public.goals where id = p_goal_id and user_id = v_user for update;
  if not found then raise exception 'Meta não encontrada.'; end if;
  if v_goal.status = 'cancelled' then raise exception 'Esta meta está cancelada.'; end if;
  if p_kind not in ('deposit', 'withdraw') then raise exception 'Tipo de lançamento inválido.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Informe um valor válido, maior que zero.'; end if;
  if p_date is null or p_date > public.app_today() then raise exception 'A data não pode ser futura.'; end if;

  if p_kind = 'withdraw' then
    select current_amount into v_current from public.goal_summaries where id = p_goal_id;
    if p_amount > v_current then raise exception 'A retirada é maior que o valor acumulado na meta.'; end if;
  elsif v_goal.account_id is not null then
    -- Reservar mais do que a conta tem criaria dinheiro que não existe.
    perform 1 from public.accounts where id = v_goal.account_id for update;
    select balance - reserved into v_free from public.account_summaries where id = v_goal.account_id;
    if p_amount > v_free then raise exception 'A conta vinculada não tem saldo livre suficiente para este aporte.'; end if;
  end if;

  insert into public.goal_entries (user_id, goal_id, kind, amount, entry_date, notes)
  values (v_user, p_goal_id, p_kind, p_amount, p_date, coalesce(p_notes, ''));
end $$;

create function public.delete_goal_entry(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v_goal uuid;
begin
  select goal_id into v_goal from public.goal_entries where id = p_id and user_id = v_user;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  perform 1 from public.goals where id = v_goal for update;
  delete from public.goal_entries where id = p_id;
  if (select current_amount from public.goal_summaries where id = v_goal) < 0 then
    raise exception 'Excluir este aporte deixaria a meta negativa.';
  end if;
end $$;

-- ---------- Dívidas ----------
create function public.create_debt(p_name text, p_creditor text, p_kind text, p_original_amount numeric, p_interest_rate numeric,
  p_installments int, p_installment_amount numeric, p_start_date date, p_first_due_date date, p_paid_installments int default 0,
  p_deposit_account_id uuid default null, p_count_as_expense boolean default true, p_category_id uuid default null, p_notes text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v_id uuid;
begin
  if p_installments is null or p_installments not between 1 and 480 then raise exception 'O número de parcelas deve ficar entre 1 e 480.'; end if;
  if p_installment_amount is null or p_installment_amount <= 0 or p_installment_amount <> round(p_installment_amount, 2) then
    raise exception 'Informe um valor de parcela válido.'; end if;
  if p_paid_installments not between 0 and p_installments then raise exception 'Parcelas já pagas não pode passar do total.'; end if;
  if p_category_id is not null and not exists (select 1 from public.categories where id = p_category_id and user_id = v_user and kind = 'expense') then
    raise exception 'Escolha uma categoria de despesa.'; end if;
  if p_deposit_account_id is not null and not exists (select 1 from public.accounts where id = p_deposit_account_id and user_id = v_user) then
    raise exception 'Conta não encontrada.'; end if;

  insert into public.debts (user_id, name, creditor, kind, original_amount, interest_rate, installments_count, start_date,
    deposit_account_id, count_as_expense, category_id, notes)
  values (v_user, trim(p_name), coalesce(p_creditor, ''), p_kind, p_original_amount, coalesce(p_interest_rate, 0), p_installments,
    p_start_date, p_deposit_account_id, p_count_as_expense, p_category_id, coalesce(p_notes, ''))
  returning id into v_id;

  insert into public.debt_installments (user_id, debt_id, number, due_date, amount, paid_before)
  select v_user, v_id, n, (p_first_due_date + (n - 1) * interval '1 month')::date, p_installment_amount, n <= p_paid_installments
  from generate_series(1, p_installments) n;
  return v_id;
end $$;

create function public.pay_debt_installment(p_installment_id uuid, p_account_id uuid, p_amount numeric, p_paid_date date, p_notes text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := app_private.uid(); v public.debt_installments;
begin
  select * into v from public.debt_installments where id = p_installment_id and user_id = v_user for update;
  if not found then raise exception 'Parcela não encontrada.'; end if;
  if v.paid_before or exists (select 1 from public.debt_payments where installment_id = p_installment_id) then
    raise exception 'Esta parcela já foi paga.'; end if;
  perform app_private.check_payment(v_user, p_account_id, p_amount, p_paid_date);
  insert into public.debt_payments (user_id, installment_id, account_id, amount, paid_date, notes)
  values (v_user, p_installment_id, p_account_id, p_amount, p_paid_date, coalesce(p_notes, ''));
end $$;

-- ---------- Relatórios (SECURITY INVOKER: a RLS filtra) ----------
create function public.ledger_summary(p_from date, p_to date)
returns table (month date, kind text, category_id uuid, total numeric, pending numeric, card numeric)
language sql stable set search_path = '' as $$
  select date_trunc('month', l.date)::date, l.kind, l.category_id, sum(l.amount),
    coalesce(sum(l.amount) filter (where l.is_pending), 0), coalesce(sum(l.amount) filter (where l.origin = 'card'), 0)
  from public.ledger_entries l where l.date between p_from and p_to
  group by 1, 2, 3 order by 1, 2, 3
$$;

-- Posição no fim de cada mês (ou hoje, no mês corrente).
create function public.financial_history(p_from date, p_to date)
returns table (month date, balance numeric, card_debt numeric, debts numeric, net_worth numeric)
language sql stable set search_path = '' as $$
  with points as (
    select m::date as month, least((m + interval '1 month - 1 day')::date, public.app_today()) as at
    from generate_series(date_trunc('month', p_from), date_trunc('month', least(p_to, public.app_today())), interval '1 month') m
  ), pos as (
    select p.month,
      coalesce((select sum(a.initial_balance) from public.accounts a where a.initial_balance_date <= p.at), 0)
        + coalesce((select sum(m.amount) from public.account_movements m where m.affects_balance and m.date <= p.at), 0) as balance,
      coalesce((select sum(c.amount) from public.card_purchases c where c.purchase_date <= p.at), 0)
        - coalesce((select sum(ip.amount) from public.invoice_payments ip where ip.paid_date <= p.at), 0) as card_debt,
      coalesce((select sum(i.amount) from public.debt_installment_details i join public.debts d on d.id = i.debt_id
        where d.status = 'active' and d.start_date <= p.at and not i.paid_before
          and (i.paid_date is null or i.paid_date > p.at)), 0) as debts
    from points p
  )
  select pos.month, pos.balance, pos.card_debt, pos.debts, pos.balance - pos.card_debt - pos.debts from pos order by 1
$$;

-- Funções nascem executáveis por todos: libera só para usuários autenticados.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('app_today','settle_transaction','create_card_purchase','update_card_purchase',
      'delete_card_purchase','pay_invoice','add_goal_entry','delete_goal_entry','create_debt','pay_debt_installment',
      'ledger_summary','financial_history') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
