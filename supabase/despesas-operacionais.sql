begin;

create table if not exists public.operational_expenses (
  id uuid primary key default gen_random_uuid(),
  incurred_on date not null,
  unit text not null check (length(btrim(unit)) between 1 and 100),
  category text not null check (length(btrim(category)) between 1 and 100),
  description text not null check (length(btrim(description)) between 1 and 2000),
  supplier text,
  reference text,
  amount numeric(14,2) not null,
  expected_amount numeric(14,2) check (expected_amount >= 0),
  justification text,
  action_plan text,
  action_owner text,
  action_due date,
  action_done boolean not null default false,
  status text not null default 'pendente',
  decided_by uuid default null references auth.users(id) on delete set null,
  decided_at timestamptz,
  source_key text unique,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source_key is not null or expected_amount is null or amount <= expected_amount
    or nullif(btrim(justification), '') is not null),
  check (nullif(btrim(action_plan), '') is null
    or (nullif(btrim(action_owner), '') is not null and action_due is not null)),
  check (not action_done or nullif(btrim(action_plan), '') is not null)
);

alter table public.operational_expenses
  add column if not exists entry_type text not null default 'request'
    check (entry_type in ('request', 'direct')),
  add column if not exists revision_reason text,
  add column if not exists planned_on date,
  add column if not exists planned_destination text,
  add column if not exists planned_owner text;

alter table public.operational_expenses
  drop constraint if exists operational_expenses_amount_check,
  drop constraint if exists operational_expenses_status_check,
  drop constraint if exists operational_expenses_historical_zero_check,
  drop constraint if exists operational_expenses_entry_type_check,
  drop constraint if exists operational_expenses_weekly_fields_check;

alter table public.operational_expenses
  add constraint operational_expenses_amount_check check (amount > 0
    or (amount = 0 and source_key is not null and status = 'sem_realizacao')),
  add constraint operational_expenses_status_check
    check (status in ('planejada', 'pendente', 'autorizada', 'recusada', 'cancelada', 'realizada', 'sem_realizacao')),
  add constraint operational_expenses_entry_type_check
    check (entry_type in ('request', 'direct', 'weekly')),
  add constraint operational_expenses_weekly_fields_check check (
    (entry_type = 'weekly' and source_key is null and planned_on is not null
      and expected_amount > 0 and expected_amount is not null
      and length(coalesce(btrim(planned_owner), '')) between 1 and 100
      and length(coalesce(btrim(planned_destination), '')) <= 100
      and (status in ('planejada', 'autorizada', 'recusada', 'cancelada', 'realizada'))
      and (status = 'realizada' or incurred_on = planned_on))
    or (entry_type <> 'weekly' and planned_on is null and planned_owner is null
      and planned_destination is null and status not in ('planejada', 'cancelada'))
  ),
  add constraint operational_expenses_historical_zero_check check (status <> 'sem_realizacao'
    or (amount = 0 and expected_amount is not null and expected_amount > 0 and source_key is not null));

create index if not exists operational_expenses_period_idx
  on public.operational_expenses (incurred_on, id);
create index if not exists operational_expenses_week_idx
  on public.operational_expenses (planned_on, id) where planned_on is not null;

create table if not exists public.operational_expense_revisions (
  id bigint generated always as identity primary key,
  expense_id uuid not null references public.operational_expenses(id),
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  reason text not null,
  previous_record jsonb not null,
  revised_record jsonb not null
);

alter table public.operational_expense_revisions enable row level security;
drop policy if exists "admin reads expense revisions" on public.operational_expense_revisions;
create policy "admin reads expense revisions" on public.operational_expense_revisions
  for select to authenticated using (public.current_a2m_role() = 'admin');
revoke all on public.operational_expense_revisions from public, anon, authenticated;
grant select on public.operational_expense_revisions to authenticated;

create table if not exists public.operational_expense_budgets (
  period date primary key check (extract(day from period) = 1),
  amount numeric(14,2) not null check (amount >= 0),
  justification text,
  action_plan text,
  action_owner text,
  action_due date,
  action_done boolean not null default false,
  updated_at timestamptz not null default now(),
  check (nullif(btrim(action_plan), '') is null
    or (nullif(btrim(action_owner), '') is not null and action_due is not null)),
  check (not action_done or nullif(btrim(action_plan), '') is not null)
);

create or replace function public.track_operational_expense()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  material_change boolean;
  weekly_execution boolean := false;
  requires_revision boolean := false;
  reason text := nullif(btrim(new.revision_reason), '');
begin
  if tg_op = 'INSERT' then
    if new.entry_type = 'direct' then
      new.status := 'realizada';
    elsif new.entry_type = 'weekly' then
      new.status := 'planejada';
      new.incurred_on := new.planned_on;
      new.amount := new.expected_amount;
    elsif auth.uid() is not null and new.status <> 'pendente' then
      raise exception 'Cadastre a solicitação como pendente antes de registrar a decisão.';
    end if;
  else
    if old.entry_type is distinct from new.entry_type then
      raise exception 'O tipo de lançamento não pode ser alterado.';
    end if;
    if old.entry_type = 'weekly' then
      if old.status = 'planejada' then
        new.incurred_on := new.planned_on;
        new.amount := new.expected_amount;
      elsif (old.planned_on, old.planned_destination, old.planned_owner, old.expected_amount)
        is distinct from (new.planned_on, new.planned_destination, new.planned_owner, new.expected_amount) then
        raise exception 'O planejamento validado ou recusado fica registrado com os dados da decisão.';
      end if;
      weekly_execution := old.status = 'autorizada' and new.status = 'realizada';
      if weekly_execution and (old.unit, old.category, old.description) is distinct from
        (new.unit, new.category, new.description) then
        raise exception 'Mantenha o centro de custo, a categoria e a descrição na execução do planejamento.';
      end if;
    end if;
    material_change :=
      (old.incurred_on, old.unit, old.category, old.description, old.supplier,
       old.reference, old.amount, old.expected_amount, old.planned_on, old.planned_destination, old.planned_owner)
      is distinct from
      (new.incurred_on, new.unit, new.category, new.description, new.supplier,
       new.reference, new.amount, new.expected_amount, new.planned_on, new.planned_destination, new.planned_owner);

    if material_change and old.status <> new.status and not weekly_execution then
      raise exception 'Salve a edição antes de registrar uma mudança de situação.';
    end if;
    if old.status <> new.status and not (
      (old.status in ('planejada', 'pendente') and new.status in ('autorizada', 'recusada'))
      or (old.status = 'autorizada' and new.status = 'realizada')
      or (old.entry_type = 'weekly' and old.status = 'autorizada' and new.status = 'cancelada')
    ) then
      raise exception 'Mudança de situação inválida.';
    end if;
    if weekly_execution then
      requires_revision := true;
      reason := 'Execução de despesa do planejamento semanal.';
    elsif new.status = 'cancelada' and old.status <> 'cancelada' then
      requires_revision := true;
      if reason is null or length(reason) > 1000 then
        raise exception 'Informe o motivo do cancelamento com até 1.000 caracteres.';
      end if;
    elsif material_change and old.status not in ('pendente', 'planejada') then
      requires_revision := true;
      if reason is null or length(reason) > 1000 then
        raise exception 'Informe o motivo da correção com até 1.000 caracteres.';
      end if;
      if old.status = 'autorizada' then
        if old.entry_type = 'weekly' then
          raise exception 'Registre a execução para informar o valor e a data efetivos.';
        end if;
        new.status := 'pendente';
        new.decided_at := null;
        new.decided_by := null;
      end if;
    end if;
    if old.status in ('planejada', 'pendente') and new.status in ('autorizada', 'recusada') then
      new.decided_at := now();
      new.decided_by := auth.uid();
    end if;
  end if;
  new.revision_reason := null;
  new.updated_at := now();
  if requires_revision then
    insert into public.operational_expense_revisions
      (expense_id, changed_by, reason, previous_record, revised_record)
    values (old.id, auth.uid(), reason, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end;
$$;

drop trigger if exists track_operational_expense on public.operational_expenses;
create trigger track_operational_expense before insert or update on public.operational_expenses
  for each row execute function public.track_operational_expense();

create or replace function public.track_operational_budget()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists track_operational_budget on public.operational_expense_budgets;
create trigger track_operational_budget before update on public.operational_expense_budgets
  for each row execute function public.track_operational_budget();

alter table public.operational_expenses enable row level security;
alter table public.operational_expense_budgets enable row level security;
drop policy if exists "admin controls operational expenses" on public.operational_expenses;
create policy "admin controls operational expenses" on public.operational_expenses
  for all to authenticated using (public.current_a2m_role() = 'admin')
  with check (public.current_a2m_role() = 'admin');
drop policy if exists "admin controls operational budgets" on public.operational_expense_budgets;
create policy "admin controls operational budgets" on public.operational_expense_budgets
  for all to authenticated using (public.current_a2m_role() = 'admin')
  with check (public.current_a2m_role() = 'admin');

revoke all on public.operational_expenses, public.operational_expense_budgets from public, anon, authenticated;
grant select on public.operational_expenses, public.operational_expense_budgets to authenticated;
grant insert (incurred_on, unit, category, description, supplier, reference, amount,
  expected_amount, justification, action_plan, action_owner, action_due, action_done, entry_type,
  planned_on, planned_owner, planned_destination)
  on public.operational_expenses to authenticated;
grant update (incurred_on, unit, category, description, supplier, reference, amount,
  expected_amount, justification, action_plan, action_owner, action_due, action_done, status, revision_reason,
  planned_on, planned_owner, planned_destination)
  on public.operational_expenses to authenticated;
grant insert (period, amount, justification, action_plan, action_owner, action_due, action_done)
  on public.operational_expense_budgets to authenticated;
grant update (amount, justification, action_plan, action_owner, action_due, action_done)
  on public.operational_expense_budgets to authenticated;

create or replace function public.clean_operational_expense_option(raw_name text)
returns text language sql immutable strict set search_path = '' as $$
  select normalize(btrim(regexp_replace(raw_name, '[[:space:]]+', ' ', 'g')), NFC);
$$;

create table if not exists public.operational_expense_options (
  kind text not null check (kind in ('unit', 'category', 'supplier')),
  name text not null check (length(name) between 1 and 500
    and name = public.clean_operational_expense_option(name)),
  name_key text generated always as (lower(name)) stored,
  primary key (kind, name_key)
);

alter table public.operational_expense_options enable row level security;
drop policy if exists "admin reads operational expense options" on public.operational_expense_options;
create policy "admin reads operational expense options" on public.operational_expense_options
  for select to authenticated using (public.current_a2m_role() = 'admin');
revoke all on public.operational_expense_options from public, anon, authenticated;
grant select on public.operational_expense_options to authenticated;

insert into public.operational_expense_options (kind, name)
select choice.kind, cleaned.name
from public.operational_expenses as expense
cross join lateral (values ('unit', expense.unit), ('category', expense.category),
  ('supplier', expense.supplier)) as choice(kind, name)
cross join lateral (select public.clean_operational_expense_option(choice.name) as name) as cleaned
where length(cleaned.name) between 1 and 500
order by expense.created_at, expense.id
on conflict (kind, name_key) do nothing;

create or replace function public.capture_operational_expense_options()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.operational_expense_options (kind, name)
  select choice.kind, cleaned.name
  from (values ('unit', new.unit), ('category', new.category),
    ('supplier', new.supplier)) as choice(kind, name)
  cross join lateral (select public.clean_operational_expense_option(choice.name) as name) as cleaned
  where length(cleaned.name) between 1 and 500
  order by choice.kind
  on conflict (kind, name_key) do nothing;
  return new;
end;
$$;

revoke all on function public.capture_operational_expense_options() from public, anon, authenticated;
drop trigger if exists capture_operational_expense_options on public.operational_expenses;
create trigger capture_operational_expense_options
  after insert or update of unit, category, supplier on public.operational_expenses
  for each row execute function public.capture_operational_expense_options();

create or replace function public.register_operational_expense_option(p_kind text, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  cleaned text := public.clean_operational_expense_option(p_name);
  registered text;
begin
  if auth.uid() is null or public.current_a2m_role() is distinct from 'admin' then
    raise exception 'Cadastro disponível apenas para administradores.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('unit', 'category', 'supplier')
    or coalesce(length(cleaned), 0) not between 1 and (case when p_kind = 'supplier' then 200 else 100 end) then
    raise exception 'Informe um nome válido para o cadastro.';
  end if;
  insert into public.operational_expense_options (kind, name)
  values (p_kind, cleaned)
  on conflict (kind, name_key) do nothing;

  select name into strict registered
  from public.operational_expense_options
  where kind = p_kind and name_key = lower(cleaned);
  return registered;
end;
$$;

revoke all on function public.register_operational_expense_option(text, text) from public, anon, authenticated;
grant execute on function public.register_operational_expense_option(text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
