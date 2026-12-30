-- MeuSaldo · 1/3 · Tabelas, integridade e RLS
-- Dinheiro sempre em numeric(14,2). Toda tabela tem user_id e RLS; as FKs compostas
-- (id, user_id) impedem, no próprio banco, vincular registros de usuários diferentes.

create schema if not exists app_private;
revoke all on schema app_private from public;

-- "Hoje" no fuso do Brasil (o relógio do servidor é UTC e viraria o dia às 21h).
create function public.app_today() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create function app_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 120),
  -- purchase: a compra pesa inteira na data da compra.
  -- installment: cada parcela pesa no mês de vencimento da sua fatura.
  card_accounting text not null default 'purchase' check (card_accounting in ('purchase', 'installment')),
  budget_alerts int[] not null default '{70,90,100}'
    check (cardinality(budget_alerts) = 3 and budget_alerts[1] > 0
      and budget_alerts[1] < budget_alerts[2] and budget_alerts[2] < budget_alerts[3]
      and budget_alerts[3] <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null check (kind in ('income', 'expense')),
  color text not null default '#94A39A' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text not null default 'tag',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (id, user_id, kind)
);
create unique index categories_name_uq on public.categories (user_id, kind, lower(trim(name)));

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  institution text not null default '',
  type text not null check (type in ('checking', 'savings', 'wallet', 'cash', 'investment', 'other')),
  initial_balance numeric(14,2) not null default 0,
  initial_balance_date date not null default public.app_today(),
  color text not null default '#10B981' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text not null default 'landmark',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

-- Fonte única de receitas, despesas, contas a pagar e a receber. Uma conta a pagar É uma
-- despesa pendente: pagar muda o status do mesmo registro, então não há como duplicar.
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  description text not null check (length(trim(description)) between 1 and 160),
  counterparty text not null default '' check (length(counterparty) <= 120),
  amount numeric(14,2) not null check (amount > 0),
  category_id uuid,
  account_id uuid,
  competence_date date not null default public.app_today(),
  due_date date not null,
  paid_date date,
  status text not null default 'pending' check (status in ('pending', 'paid', 'received', 'cancelled')),
  notes text not null default '' check (length(notes) <= 2000),
  recurrence_id uuid,
  recurrence_frequency text check (recurrence_frequency in ('weekly', 'biweekly', 'monthly', 'yearly')),
  recurrence_index int,
  recurrence_total int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, user_id, kind) references public.categories (id, user_id, kind),
  foreign key (account_id, user_id) references public.accounts (id, user_id),
  constraint transactions_status_kind check (
    (status <> 'paid' or kind = 'expense') and (status <> 'received' or kind = 'income')),
  constraint transactions_settled check (
    status not in ('paid', 'received') or (account_id is not null and paid_date is not null)),
  constraint transactions_unsettled check (status in ('paid', 'received') or paid_date is null)
);
create index transactions_competence_idx on public.transactions (user_id, competence_date desc);
create index transactions_pending_idx on public.transactions (user_id, due_date) where status = 'pending';
create index transactions_account_idx on public.transactions (account_id, paid_date);
create index transactions_category_idx on public.transactions (category_id);
create index transactions_recurrence_idx on public.transactions (recurrence_id) where recurrence_id is not null;

create function app_private.normalize_transaction() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.due_date := coalesce(new.due_date, new.competence_date);
  if new.status in ('pending', 'cancelled') then new.paid_date := null; end if;
  return new;
end $$;
create trigger transactions_normalize before insert or update on public.transactions
  for each row execute function app_private.normalize_transaction();

-- Uma linha por transferência: débito e crédito nascem do mesmo registro.
create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  transfer_date date not null default public.app_today(),
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  foreign key (from_account_id, user_id) references public.accounts (id, user_id),
  foreign key (to_account_id, user_id) references public.accounts (id, user_id),
  constraint transfers_distinct_accounts check (from_account_id <> to_account_id)
);
create index transfers_user_idx on public.transfers (user_id, transfer_date desc);
create index transfers_from_idx on public.transfers (from_account_id);
create index transfers_to_idx on public.transfers (to_account_id);

create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  institution text not null default '',
  brand text not null default 'other' check (brand in ('visa', 'mastercard', 'elo', 'amex', 'hipercard', 'other')),
  credit_limit numeric(14,2) not null check (credit_limit >= 0),
  closing_day int not null check (closing_day between 1 and 31),
  due_day int not null check (due_day between 1 and 31),
  color text not null default '#10B981' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  constraint credit_cards_distinct_days check (closing_day <> due_day)
);

-- reference_month = mês do FECHAMENTO (primeiro dia).
create table public.card_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null,
  reference_month date not null check (extract(day from reference_month) = 1),
  closing_date date not null,
  due_date date not null,
  created_at timestamptz not null default now(),
  unique (card_id, reference_month),
  unique (id, user_id),
  check (due_date >= closing_date),
  foreign key (card_id, user_id) references public.credit_cards (id, user_id)
);
create index card_invoices_user_idx on public.card_invoices (user_id, due_date);

create table public.card_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null,
  description text not null check (length(trim(description)) between 1 and 160),
  amount numeric(14,2) not null check (amount > 0),
  category_id uuid,
  purchase_date date not null,
  installments_count int not null default 1 check (installments_count between 1 and 72),
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (amount >= installments_count * 0.01),
  foreign key (card_id, user_id) references public.credit_cards (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id)
);
create index card_purchases_user_idx on public.card_purchases (user_id, purchase_date desc);
create index card_purchases_card_idx on public.card_purchases (card_id);

create table public.card_installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purchase_id uuid not null,
  invoice_id uuid not null,
  number int not null check (number >= 1),
  total int not null check (total >= number),
  amount numeric(14,2) not null check (amount > 0),
  unique (purchase_id, number),
  foreign key (purchase_id, user_id) references public.card_purchases (id, user_id) on delete cascade,
  foreign key (invoice_id, user_id) references public.card_invoices (id, user_id)
);
create index card_installments_invoice_idx on public.card_installments (invoice_id);

-- Pagamento de fatura = baixa de obrigação + saída da conta. Nunca é despesa.
create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  invoice_id uuid not null,
  account_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  paid_date date not null,
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  foreign key (invoice_id, user_id) references public.card_invoices (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id)
);
create index invoice_payments_invoice_idx on public.invoice_payments (invoice_id);
create index invoice_payments_account_idx on public.invoice_payments (account_id);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id uuid not null,
  month date not null check (extract(day from month) = 1),
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, category_id, month),
  foreign key (category_id, user_id) references public.categories (id, user_id)
);

-- Metas não têm saldo próprio: os aportes apenas reservam dinheiro que já está nas contas.
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  target_amount numeric(14,2) not null check (target_amount > 0),
  start_date date not null default public.app_today(),
  deadline date,
  account_id uuid,
  color text not null default '#10B981' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (deadline is null or deadline >= start_date),
  foreign key (account_id, user_id) references public.accounts (id, user_id)
);

create table public.goal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  goal_id uuid not null,
  kind text not null check (kind in ('deposit', 'withdraw')),
  amount numeric(14,2) not null check (amount > 0),
  entry_date date not null,
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade
);
create index goal_entries_goal_idx on public.goal_entries (goal_id);

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  creditor text not null default '' check (length(creditor) <= 120),
  kind text not null default 'loan' check (kind in ('loan', 'financing', 'personal', 'renegotiation', 'other')),
  original_amount numeric(14,2) not null check (original_amount > 0),
  interest_rate numeric(7,4) not null default 0 check (interest_rate >= 0),
  installments_count int not null check (installments_count between 1 and 480),
  start_date date not null,
  -- Se o dinheiro do empréstimo caiu numa conta, ele soma ao saldo sem virar receita.
  deposit_account_id uuid,
  -- false quando a compra original já foi lançada como despesa (evita contar duas vezes).
  count_as_expense boolean not null default true,
  category_id uuid,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (deposit_account_id, user_id) references public.accounts (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id)
);
create index debts_user_idx on public.debts (user_id);

create table public.debt_installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  debt_id uuid not null,
  number int not null check (number >= 1),
  due_date date not null,
  amount numeric(14,2) not null check (amount > 0),
  -- Parcela quitada antes de começar a usar o sistema: não movimenta conta nem despesa.
  paid_before boolean not null default false,
  unique (debt_id, number),
  unique (id, user_id),
  foreign key (debt_id, user_id) references public.debts (id, user_id) on delete cascade
);

create table public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- unique: uma parcela só pode ser paga uma vez.
  installment_id uuid not null unique,
  account_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  paid_date date not null,
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  foreign key (installment_id, user_id) references public.debt_installments (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id)
);
create index debt_payments_account_idx on public.debt_payments (account_id);

do $$
declare t text;
begin
  foreach t in array array['profiles','categories','accounts','transactions','credit_cards','card_purchases','budgets','goals','debts'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app_private.touch_updated_at()', t || '_touch', t);
  end loop;

  foreach t in array array['profiles','categories','accounts','transactions','transfers','credit_cards','card_invoices','card_purchases','card_installments','invoice_payments','budgets','goals','goal_entries','debts','debt_installments','debt_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)',
      t || '_owner', t, case t when 'profiles' then 'id' else 'user_id' end, case t when 'profiles' then 'id' else 'user_id' end);
  end loop;
end $$;

-- Escrita direta só onde uma única linha basta. Faturas, parcelas, aportes e pagamentos
-- passam obrigatoriamente pelas funções do arquivo 3, que validam e gravam tudo junto.
grant update (full_name, card_accounting, budget_alerts) on public.profiles to authenticated;
grant insert, update, delete on public.categories, public.accounts, public.transactions,
  public.transfers, public.budgets, public.goals to authenticated;
grant insert, update on public.credit_cards to authenticated;
grant delete on public.invoice_payments, public.debt_payments, public.debts to authenticated;
grant update (name, creditor, kind, interest_rate, category_id, notes, status) on public.debts to authenticated;

-- Perfil + categorias padrão para cada novo usuário.
create function app_private.setup_user(p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name) values (p_user, left(coalesce(p_name, ''), 120)) on conflict do nothing;
  insert into public.categories (user_id, name, kind, color, icon) values
    (p_user, 'Salário', 'income', '#10B981', 'briefcase'),
    (p_user, 'Freelance', 'income', '#00A888', 'laptop'),
    (p_user, 'Serviços', 'income', '#338CED', 'wrench'),
    (p_user, 'Vendas', 'income', '#D28E05', 'store'),
    (p_user, 'Rendimentos', 'income', '#9887EF', 'trending-up'),
    (p_user, 'Outras receitas', 'income', '#94A39A', 'circle-plus'),
    (p_user, 'Alimentação', 'expense', '#E76624', 'utensils'),
    (p_user, 'Moradia', 'expense', '#338CED', 'house'),
    (p_user, 'Transporte', 'expense', '#D28E05', 'car'),
    (p_user, 'Saúde', 'expense', '#EB6263', 'heart-pulse'),
    (p_user, 'Educação', 'expense', '#9887EF', 'graduation-cap'),
    (p_user, 'Lazer', 'expense', '#E24D8B', 'gamepad'),
    (p_user, 'Assinaturas', 'expense', '#00A888', 'repeat'),
    (p_user, 'Compras', 'expense', '#0AAC23', 'shopping-bag'),
    (p_user, 'Contas domésticas', 'expense', '#5FA8D3', 'plug'),
    (p_user, 'Impostos', 'expense', '#B08968', 'file-text'),
    (p_user, 'Outros', 'expense', '#94A39A', 'tag')
  on conflict do nothing;
end $$;

create function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.setup_user(new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- Usuários criados antes desta migration.
select app_private.setup_user(id, raw_user_meta_data ->> 'full_name') from auth.users;
