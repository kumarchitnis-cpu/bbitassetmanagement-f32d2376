
create type public.app_role as enum ('admin','it_asset_manager','procurement_officer','finance_officer','approver','employee','auditor');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default 'Workspace user',
  department text not null default 'General',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.my_role()
returns public.app_role language sql stable security definer set search_path = public as $$
  select role from public.user_roles where user_id = auth.uid()
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare assigned public.app_role;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', 'Workspace user'));
  if (select count(*) from public.user_roles) = 0 then assigned := 'admin'; else assigned := 'employee'; end if;
  insert into public.user_roles (user_id, role) values (new.id, assigned);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create policy "profiles select" on public.profiles for select to authenticated using (true);
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(),'admin'))
  with check (id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "roles select" on public.user_roles for select to authenticated using (true);

create table public.sequences (name text primary key, value integer not null default 0);
grant all on public.sequences to service_role;
alter table public.sequences enable row level security;
insert into public.sequences (name) values ('ticket'),('purchase_request'),('receipt'),('employee_request');

create or replace function public.next_number(_name text)
returns integer language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  update public.sequences set value = value + 1 where name = _name returning value into v;
  if v is null then raise exception 'Unknown sequence %', _name; end if;
  return v;
end;
$$;

create table public.it_assets (
  id uuid primary key default gen_random_uuid(),
  asset_tag text not null unique,
  category text not null,
  manufacturer text not null,
  model text not null,
  serial_number text not null,
  status text not null check (status in ('ASSIGNED','AVAILABLE','UNDER_MAINTENANCE','QUARANTINED','RETIRED')),
  condition text not null check (condition in ('NEW','GOOD','DAMAGED')) default 'GOOD',
  custodian text not null,
  location text not null,
  purchase_cost numeric not null default 0 check (purchase_cost >= 0),
  warranty_start date,
  warranty_end date,
  purchase_order text,
  department text not null,
  last_audited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.it_assets to authenticated;
grant all on public.it_assets to service_role;
alter table public.it_assets enable row level security;
create policy "assets select" on public.it_assets for select to authenticated using (public.is_active_user());
create policy "assets insert" on public.it_assets for insert to authenticated with check (public.my_role() in ('admin','it_asset_manager'));
create policy "assets update" on public.it_assets for update to authenticated using (public.my_role() in ('admin','it_asset_manager'));
create policy "assets delete" on public.it_assets for delete to authenticated using (public.has_role(auth.uid(),'admin'));

create table public.it_asset_events (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.it_assets(id) on delete restrict,
  event_type text not null check (event_type in ('REGISTERED','ASSIGNED','RETURNED','TRANSFERRED','MAINTENANCE_STARTED','MAINTENANCE_COMPLETED','QUARANTINED','RETIRED','AUDITED')),
  from_status text, to_status text, from_custodian text, to_custodian text,
  location text, notes text,
  actor_id uuid not null,
  created_at timestamptz not null default now()
);
grant select on public.it_asset_events to authenticated;
grant all on public.it_asset_events to service_role;
alter table public.it_asset_events enable row level security;
create policy "asset events select" on public.it_asset_events for select to authenticated using (public.is_active_user());

create table public.it_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  vendor text not null,
  purchase_order text not null default '',
  total numeric not null check (total >= 0),
  currency_code text not null default 'INR',
  status text not null check (status in ('PENDING','UNDER_REVIEW','PROCESSED','ON_HOLD','REJECTED')),
  confidence numeric not null default 0 check (confidence between 0 and 100),
  issue text,
  invoice_date date not null default current_date,
  extraction_status text not null default 'VALIDATED',
  extracted_fields jsonb not null default '{}',
  document_id uuid,
  matched_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.it_invoices to authenticated;
grant all on public.it_invoices to service_role;
alter table public.it_invoices enable row level security;
create policy "invoices select" on public.it_invoices for select to authenticated using (public.is_active_user());
create policy "invoices insert" on public.it_invoices for insert to authenticated with check (public.my_role() in ('admin','finance_officer'));
create policy "invoices update" on public.it_invoices for update to authenticated using (public.my_role() in ('admin','finance_officer'));
create policy "invoices delete" on public.it_invoices for delete to authenticated using (public.has_role(auth.uid(),'admin'));

create table public.it_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  title text not null,
  category text not null default 'Other',
  priority text not null check (priority in ('LOW','MEDIUM','HIGH','URGENT')),
  status text not null check (status in ('OPEN','IN_PROGRESS','WAITING','RESOLVED')),
  assignee text not null default 'Service Desk',
  requester text not null,
  due_label text not null default 'Due in 3 days',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.it_tickets to authenticated;
grant all on public.it_tickets to service_role;
alter table public.it_tickets enable row level security;
create policy "tickets select" on public.it_tickets for select to authenticated using (public.is_active_user());
create policy "tickets insert" on public.it_tickets for insert to authenticated with check (public.is_active_user());
create policy "tickets update" on public.it_tickets for update to authenticated using (public.my_role() in ('admin','it_asset_manager'));
create policy "tickets delete" on public.it_tickets for delete to authenticated using (public.has_role(auth.uid(),'admin'));

create table public.it_purchase_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique,
  title text not null,
  requester text not null,
  department text not null,
  amount numeric not null check (amount >= 0),
  status text not null check (status in ('PENDING_APPROVAL','APPROVED','RETURNED','ORDERED')),
  needed_by text not null,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.it_purchase_requests to authenticated;
grant all on public.it_purchase_requests to service_role;
alter table public.it_purchase_requests enable row level security;
create policy "pr select" on public.it_purchase_requests for select to authenticated using (public.is_active_user());
create policy "pr insert" on public.it_purchase_requests for insert to authenticated with check (public.my_role() in ('admin','procurement_officer','employee'));
create policy "pr update" on public.it_purchase_requests for update to authenticated using (public.my_role() in ('admin','procurement_officer','approver'));
create policy "pr delete" on public.it_purchase_requests for delete to authenticated using (public.has_role(auth.uid(),'admin'));

create table public.it_goods_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  purchase_order text not null,
  vendor text not null,
  received_by uuid not null,
  received_date date not null default current_date,
  ordered_quantity integer not null check (ordered_quantity >= 0),
  accepted_quantity integer not null check (accepted_quantity >= 0),
  rejected_quantity integer not null check (rejected_quantity >= 0),
  status text not null check (status in ('DRAFT','PARTIALLY_RECEIVED','RECEIVED','DISCREPANCY')) default 'DRAFT',
  discrepancy_note text,
  created_at timestamptz not null default now(),
  check (accepted_quantity + rejected_quantity <= ordered_quantity)
);
grant select, insert, update on public.it_goods_receipts to authenticated;
grant all on public.it_goods_receipts to service_role;
alter table public.it_goods_receipts enable row level security;
create policy "receipts select" on public.it_goods_receipts for select to authenticated using (public.is_active_user());
create policy "receipts insert" on public.it_goods_receipts for insert to authenticated with check (public.my_role() in ('admin','it_asset_manager','procurement_officer'));
create policy "receipts update" on public.it_goods_receipts for update to authenticated using (public.my_role() in ('admin','it_asset_manager','procurement_officer'));

create table public.it_maintenance_records (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.it_assets(id) on delete restrict,
  issue text not null,
  provider text not null default 'In-house',
  status text not null check (status in ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED')) default 'OPEN',
  priority text not null check (priority in ('LOW','MEDIUM','HIGH','URGENT')) default 'MEDIUM',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  cost numeric not null default 0 check (cost >= 0),
  downtime_hours numeric not null default 0 check (downtime_hours >= 0),
  notes text,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.it_maintenance_records to authenticated;
grant all on public.it_maintenance_records to service_role;
alter table public.it_maintenance_records enable row level security;
create policy "maint select" on public.it_maintenance_records for select to authenticated using (public.is_active_user());
create policy "maint insert" on public.it_maintenance_records for insert to authenticated with check (public.my_role() in ('admin','it_asset_manager'));
create policy "maint update" on public.it_maintenance_records for update to authenticated using (public.my_role() in ('admin','it_asset_manager'));

create table public.it_employee_asset_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  category text not null,
  justification text not null,
  needed_by text not null,
  status text not null check (status in ('PENDING_APPROVAL','APPROVED','REJECTED')) default 'PENDING_APPROVAL',
  reviewer_id uuid,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert on public.it_employee_asset_requests to authenticated;
grant all on public.it_employee_asset_requests to service_role;
alter table public.it_employee_asset_requests enable row level security;
create policy "ear select" on public.it_employee_asset_requests for select to authenticated
  using (requester_id = auth.uid() or public.my_role() in ('admin','it_asset_manager'));
create policy "ear insert" on public.it_employee_asset_requests for insert to authenticated
  with check (requester_id = auth.uid() and public.my_role() in ('admin','it_asset_manager','employee'));

create table public.it_write_off_requests (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.it_assets(id),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  status text not null check (status in ('PENDING_APPROVAL','APPROVED','REJECTED')) default 'PENDING_APPROVAL',
  reviewer_id uuid,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert on public.it_write_off_requests to authenticated;
grant all on public.it_write_off_requests to service_role;
alter table public.it_write_off_requests enable row level security;
create policy "wo select" on public.it_write_off_requests for select to authenticated
  using (requester_id = auth.uid() or public.my_role() in ('admin','it_asset_manager'));
create policy "wo insert" on public.it_write_off_requests for insert to authenticated
  with check (requester_id = auth.uid() and public.my_role() in ('admin','it_asset_manager'));

create table public.app_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null,
  title text not null,
  body text not null,
  entity_type text,
  entity_id uuid,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (recipient_id, dedupe_key)
);
grant select, update on public.app_notifications to authenticated;
grant all on public.app_notifications to service_role;
alter table public.app_notifications enable row level security;
create policy "notif select own" on public.app_notifications for select to authenticated using (recipient_id = auth.uid());
create policy "notif update own" on public.app_notifications for update to authenticated using (recipient_id = auth.uid());

create table public.app_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  outcome text not null check (outcome in ('SUCCESS','REJECTED','FAILED')),
  reason text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
grant select, insert on public.app_audit_log to authenticated;
grant all on public.app_audit_log to service_role;
alter table public.app_audit_log enable row level security;
create policy "audit select" on public.app_audit_log for select to authenticated using (public.my_role() in ('admin','auditor'));
create policy "audit insert" on public.app_audit_log for insert to authenticated with check (actor_id = auth.uid());

create table public.app_documents (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null,
  file_size integer not null check (file_size > 0 and file_size <= 10485760),
  sha256 text not null,
  document_type text not null check (document_type in ('INVOICE','PURCHASE_ORDER','RECEIPT','WARRANTY','OTHER')) default 'OTHER',
  extraction_status text not null check (extraction_status in ('UPLOADED','EXTRACTING','NEEDS_REVIEW','VALIDATED','FAILED')) default 'UPLOADED',
  extracted_fields jsonb not null default '{}',
  confidence numeric check (confidence between 0 and 100),
  review_reason text,
  uploaded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.app_documents to authenticated;
grant all on public.app_documents to service_role;
alter table public.app_documents enable row level security;
create policy "docs select" on public.app_documents for select to authenticated
  using (uploaded_by = auth.uid() or public.my_role() in ('admin','finance_officer','auditor'));
create policy "docs insert" on public.app_documents for insert to authenticated with check (uploaded_by = auth.uid());
create policy "docs update" on public.app_documents for update to authenticated
  using (uploaded_by = auth.uid() or public.my_role() in ('admin','finance_officer','auditor'));
create policy "docs delete" on public.app_documents for delete to authenticated
  using (uploaded_by = auth.uid() or public.my_role() in ('admin','finance_officer','auditor'));

create or replace function public.audit_log(_action text, _entity_type text, _entity_id uuid, _outcome text default 'SUCCESS', _reason text default null, _metadata jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.app_audit_log (actor_id, action, entity_type, entity_id, outcome, reason, metadata)
  values (auth.uid(), _action, _entity_type, _entity_id, _outcome, _reason, coalesce(_metadata,'{}'));
exception when others then null;
end;
$$;

create or replace function public.notify_user(_recipient uuid, _event_type text, _title text, _body text, _entity_type text default null, _entity_id uuid default null, _dedupe_key text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.app_notifications (recipient_id, event_type, title, body, entity_type, entity_id, dedupe_key)
  values (_recipient, _event_type, _title, _body, _entity_type, _entity_id, coalesce(_dedupe_key, gen_random_uuid()::text))
  on conflict (recipient_id, dedupe_key) do nothing;
exception when others then null;
end;
$$;

create or replace function public.register_asset(_asset jsonb)
returns public.it_assets language plpgsql security definer set search_path = public as $$
declare a public.it_assets;
begin
  if public.my_role() not in ('admin','it_asset_manager') then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  insert into public.it_assets (asset_tag, category, manufacturer, model, serial_number, status, condition, custodian, location, purchase_cost, warranty_start, warranty_end, purchase_order, department)
  values (_asset->>'asset_tag', _asset->>'category', _asset->>'manufacturer', _asset->>'model', _asset->>'serial_number',
    'AVAILABLE', 'NEW', _asset->>'custodian', _asset->>'location', coalesce((_asset->>'purchase_cost')::numeric,0),
    nullif(_asset->>'warranty_start','')::date, nullif(_asset->>'warranty_end','')::date, nullif(_asset->>'purchase_order',''), _asset->>'department')
  returning * into a;
  insert into public.it_asset_events (asset_id, event_type, to_status, location, notes, actor_id)
  values (a.id, 'REGISTERED', 'AVAILABLE', a.location, 'Asset registered', auth.uid());
  perform public.audit_log('CREATE','asset',a.id);
  return a;
end;
$$;

create or replace function public.record_asset_event(_asset_id uuid, _event_type text, _payload jsonb default '{}')
returns public.it_assets language plpgsql security definer set search_path = public as $$
declare a public.it_assets; new_status text; new_custodian text; new_location text; new_condition text;
  notes text; mid uuid;
begin
  if public.my_role() not in ('admin','it_asset_manager') then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  select * into a from public.it_assets where id = _asset_id for update;
  if not found then raise exception 'Asset not found.'; end if;
  new_status := a.status; new_custodian := a.custodian; new_location := a.location; new_condition := a.condition;
  notes := nullif(trim(_payload->>'notes'),'');
  case _event_type
    when 'ASSIGNED' then
      if a.status <> 'AVAILABLE' then raise exception 'This action is not available while the asset is %.', lower(a.status); end if;
      new_status := 'ASSIGNED'; new_custodian := nullif(trim(_payload->>'custodian'),'');
      if new_custodian is null then raise exception 'custodian is required.'; end if;
      notes := coalesce(notes,'Asset assigned');
    when 'RETURNED' then
      if a.status <> 'ASSIGNED' then raise exception 'This action is not available while the asset is %.', lower(a.status); end if;
      new_status := 'AVAILABLE'; new_custodian := nullif(trim(_payload->>'custodian'),'');
      if new_custodian is null then raise exception 'receiving custodian is required.'; end if;
      notes := coalesce(notes,'Asset returned to inventory');
    when 'TRANSFERRED' then
      if a.status <> 'ASSIGNED' then raise exception 'This action is not available while the asset is %.', lower(a.status); end if;
      new_custodian := nullif(trim(_payload->>'custodian'),'');
      if new_custodian is null then raise exception 'new custodian is required.'; end if;
      if _payload ? 'location' then new_location := nullif(trim(_payload->>'location'),''); if new_location is null then raise exception 'location is required.'; end if; end if;
      notes := coalesce(notes,'Asset transferred');
    when 'MAINTENANCE_STARTED' then
      if a.status not in ('AVAILABLE','ASSIGNED') then raise exception 'This action is not available while the asset is %.', lower(a.status); end if;
      if nullif(trim(_payload->>'issue'),'') is null then raise exception 'issue is required.'; end if;
      if coalesce(_payload->>'priority','MEDIUM') not in ('LOW','MEDIUM','HIGH','URGENT') then raise exception 'priority must be LOW, MEDIUM, HIGH, or URGENT.'; end if;
      new_status := 'UNDER_MAINTENANCE'; notes := trim(_payload->>'issue');
    when 'MAINTENANCE_COMPLETED' then
      if a.status <> 'UNDER_MAINTENANCE' then raise exception 'This action is not available while the asset is %.', lower(a.status); end if;
      select id into mid from public.it_maintenance_records where asset_id = a.id and status in ('OPEN','IN_PROGRESS') order by created_at desc limit 1;
      if mid is null then raise exception 'No open maintenance record exists for this asset.'; end if;
      new_status := 'AVAILABLE'; notes := coalesce(notes,'Maintenance completed; asset returned to available inventory');
    when 'QUARANTINED' then
      if a.status not in ('AVAILABLE','ASSIGNED','UNDER_MAINTENANCE') then raise exception 'This action is not available while the asset is %.', lower(a.status); end if;
      if notes is null then raise exception 'reason is required.'; end if;
      new_status := 'QUARANTINED';
    when 'RETIRED' then
      if a.status not in ('AVAILABLE','ASSIGNED','UNDER_MAINTENANCE','QUARANTINED') then raise exception 'This action is not available while the asset is %.', lower(a.status); end if;
      if notes is null then raise exception 'reason is required.'; end if;
      new_status := 'RETIRED';
    when 'AUDITED' then
      if _payload ? 'condition' then
        new_condition := _payload->>'condition';
        if new_condition not in ('NEW','GOOD','DAMAGED') then raise exception 'condition must be one of: NEW, GOOD, DAMAGED'; end if;
      end if;
      if notes is null then raise exception 'audit notes is required.'; end if;
    else raise exception 'event_type must be a supported asset lifecycle action.';
  end case;
  update public.it_assets set status = new_status, custodian = new_custodian, location = new_location, condition = new_condition,
    last_audited_at = case when _event_type = 'AUDITED' then now() else last_audited_at end, updated_at = now()
    where id = a.id;
  if _event_type = 'MAINTENANCE_STARTED' then
    insert into public.it_maintenance_records (asset_id, issue, provider, status, priority, created_by)
    values (a.id, trim(_payload->>'issue'), coalesce(nullif(trim(_payload->>'provider'),''),'In-house'), 'OPEN', coalesce(_payload->>'priority','MEDIUM'), auth.uid());
  elsif _event_type = 'MAINTENANCE_COMPLETED' then
    update public.it_maintenance_records set status = 'COMPLETED', completed_at = now() where id = mid;
  elsif _event_type in ('QUARANTINED','RETIRED') then
    update public.it_maintenance_records set status = 'CANCELLED', completed_at = now() where asset_id = a.id and status in ('OPEN','IN_PROGRESS');
  end if;
  insert into public.it_asset_events (asset_id, event_type, from_status, to_status, from_custodian, to_custodian, location, notes, actor_id)
  values (a.id, _event_type, a.status, new_status, a.custodian, new_custodian, new_location, notes, auth.uid());
  perform public.audit_log(_event_type,'asset',a.id,'SUCCESS',notes);
  select * into a from public.it_assets where id = a.id;
  return a;
end;
$$;

create or replace function public.create_ticket(_title text, _category text default 'Other', _priority text default 'MEDIUM', _assignee text default 'Service Desk', _requester text default null, _due_label text default 'Due in 3 days')
returns public.it_tickets language plpgsql security definer set search_path = public as $$
declare t public.it_tickets;
begin
  if not public.is_active_user() then raise exception 'Authentication required.'; end if;
  if nullif(trim(_title),'') is null then raise exception 'title is required.'; end if;
  insert into public.it_tickets (ticket_number, title, category, priority, status, assignee, requester, due_label)
  values ('TKT-' || lpad(public.next_number('ticket')::text, 6, '0'), trim(_title), coalesce(nullif(_category,''),'Other'),
    coalesce(nullif(_priority,''),'MEDIUM'), 'OPEN', coalesce(nullif(_assignee,''),'Service Desk'),
    coalesce(nullif(_requester,''),(select full_name from public.profiles where id = auth.uid())), coalesce(nullif(_due_label,''),'Due in 3 days'))
  returning * into t;
  perform public.audit_log('CREATE','ticket',t.id);
  return t;
end;
$$;

create or replace function public.create_purchase_request(_title text, _department text, _amount numeric, _needed_by text, _requester text default null)
returns public.it_purchase_requests language plpgsql security definer set search_path = public as $$
declare r public.it_purchase_requests;
begin
  if public.my_role() not in ('admin','procurement_officer','employee') then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  if nullif(trim(_title),'') is null then raise exception 'title is required.'; end if;
  insert into public.it_purchase_requests (request_number, title, requester, department, amount, status, needed_by)
  values ('PR-' || lpad(public.next_number('purchase_request')::text, 6, '0'), trim(_title),
    coalesce(nullif(_requester,''),(select full_name from public.profiles where id = auth.uid())),
    _department, _amount, 'PENDING_APPROVAL', _needed_by)
  returning * into r;
  perform public.audit_log('CREATE','purchase_request',r.id);
  return r;
end;
$$;

create or replace function public.create_receipt(_purchase_order text, _vendor text, _received_date date, _ordered integer, _accepted integer, _rejected integer, _discrepancy_note text default null)
returns public.it_goods_receipts language plpgsql security definer set search_path = public as $$
declare r public.it_goods_receipts; st text;
begin
  if public.my_role() not in ('admin','it_asset_manager','procurement_officer') then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  if _accepted + _rejected > _ordered then raise exception 'Accepted plus rejected cannot exceed the ordered quantity.'; end if;
  st := case when _rejected > 0 or _accepted < _ordered then 'DISCREPANCY' when _accepted = _ordered then 'RECEIVED' else 'PARTIALLY_RECEIVED' end;
  insert into public.it_goods_receipts (receipt_number, purchase_order, vendor, received_by, received_date, ordered_quantity, accepted_quantity, rejected_quantity, status, discrepancy_note)
  values ('GR-' || lpad(public.next_number('receipt')::text, 6, '0'), _purchase_order, _vendor, auth.uid(), coalesce(_received_date, current_date), _ordered, _accepted, _rejected, st, nullif(_discrepancy_note,''))
  returning * into r;
  perform public.audit_log('CREATE','goods_receipt',r.id);
  return r;
end;
$$;

create or replace function public.create_employee_request(_category text, _justification text, _needed_by text)
returns public.it_employee_asset_requests language plpgsql security definer set search_path = public as $$
declare r public.it_employee_asset_requests; mgr record;
begin
  if public.my_role() not in ('admin','it_asset_manager','employee') then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  if nullif(trim(_justification),'') is null then raise exception 'justification is required.'; end if;
  insert into public.it_employee_asset_requests (request_number, requester_id, category, justification, needed_by)
  values ('EAR-' || lpad(public.next_number('employee_request')::text, 6, '0'), auth.uid(), _category, trim(_justification), _needed_by)
  returning * into r;
  for mgr in select user_id from public.user_roles where role in ('admin','it_asset_manager') loop
    perform public.notify_user(mgr.user_id, 'EMPLOYEE_ASSET_REQUEST', 'New asset request', 'Request ' || r.request_number || ' (' || r.category || ') needs review.', 'employee_asset_request', r.id, 'employee-asset-new:' || r.id);
  end loop;
  perform public.audit_log('CREATE','employee_asset_request',r.id);
  return r;
end;
$$;

create or replace function public.review_employee_request(_id uuid, _decision text, _note text default null)
returns public.it_employee_asset_requests language plpgsql security definer set search_path = public as $$
declare r public.it_employee_asset_requests;
begin
  if public.my_role() not in ('admin','it_asset_manager') then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  if _decision not in ('APPROVED','REJECTED') then raise exception 'Review status must be APPROVED or REJECTED.'; end if;
  update public.it_employee_asset_requests set status = _decision, reviewer_id = auth.uid(), review_note = nullif(trim(_note),''), reviewed_at = now(), updated_at = now()
  where id = _id and status = 'PENDING_APPROVAL' returning * into r;
  if not found then raise exception 'This request has already been reviewed.'; end if;
  perform public.notify_user(r.requester_id, 'EMPLOYEE_ASSET_REQUEST_REVIEWED', 'Asset request ' || lower(_decision),
    'Your request ' || r.request_number || ' was ' || lower(_decision) || '.' || coalesce(' ' || nullif(trim(_note),''), ''),
    'employee_asset_request', r.id, 'employee-asset-reviewed:' || r.id);
  perform public.audit_log('REVIEW','employee_asset_request',r.id,'SUCCESS',_note, jsonb_build_object('status',_decision));
  return r;
end;
$$;

create or replace function public.create_write_off(_asset_id uuid, _reason text)
returns public.it_write_off_requests language plpgsql security definer set search_path = public as $$
declare w public.it_write_off_requests; a public.it_assets; adm record;
begin
  if public.my_role() not in ('admin','it_asset_manager') then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  if nullif(trim(_reason),'') is null then raise exception 'An asset and write-off reason are required.'; end if;
  select * into a from public.it_assets where id = _asset_id;
  if not found then raise exception 'Asset not found.'; end if;
  if a.status = 'RETIRED' then raise exception 'This asset is already retired.'; end if;
  if exists (select 1 from public.it_write_off_requests where asset_id = _asset_id and status = 'PENDING_APPROVAL') then
    raise exception 'This asset already has a write-off request awaiting review.'; end if;
  insert into public.it_write_off_requests (asset_id, requester_id, reason) values (_asset_id, auth.uid(), trim(_reason)) returning * into w;
  for adm in select user_id from public.user_roles where role = 'admin' loop
    perform public.notify_user(adm.user_id, 'ASSET_WRITE_OFF_REQUEST', 'Write-off approval required', 'Asset ' || a.asset_tag || ': ' || trim(_reason), 'write_off_request', w.id);
  end loop;
  perform public.audit_log('CREATE','write_off_request',w.id);
  return w;
end;
$$;

create or replace function public.review_write_off(_id uuid, _decision text, _note text default null)
returns public.it_write_off_requests language plpgsql security definer set search_path = public as $$
declare w public.it_write_off_requests; a public.it_assets;
begin
  if public.my_role() <> 'admin' then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  if _decision not in ('APPROVED','REJECTED') then raise exception 'Review status must be APPROVED or REJECTED.'; end if;
  select * into w from public.it_write_off_requests where id = _id for update;
  if not found then raise exception 'Write-off request not found.'; end if;
  if w.status <> 'PENDING_APPROVAL' then raise exception 'This request has already been reviewed.'; end if;
  select * into a from public.it_assets where id = w.asset_id for update;
  if not found then raise exception 'Asset not found.'; end if;
  if _decision = 'APPROVED' and a.status = 'RETIRED' then raise exception 'This asset has already been retired.'; end if;
  update public.it_write_off_requests set status = _decision, reviewer_id = auth.uid(), review_note = nullif(trim(_note),''), reviewed_at = now(), updated_at = now()
  where id = w.id returning * into w;
  if _decision = 'APPROVED' then
    update public.it_assets set status = 'RETIRED', updated_at = now() where id = a.id;
    insert into public.it_asset_events (asset_id, event_type, from_status, to_status, from_custodian, to_custodian, location, notes, actor_id)
    values (a.id, 'RETIRED', a.status, 'RETIRED', a.custodian, a.custodian, a.location, 'Write-off approved: ' || w.reason || coalesce('. ' || nullif(trim(_note),''), ''), auth.uid());
    update public.it_maintenance_records set status = 'CANCELLED', completed_at = now() where asset_id = a.id and status in ('OPEN','IN_PROGRESS');
  end if;
  perform public.notify_user(w.requester_id, 'ASSET_WRITE_OFF_' || _decision, 'Asset write-off ' || lower(_decision),
    'The write-off request for ' || a.asset_tag || ' was ' || lower(_decision) || '.' || coalesce(' ' || nullif(trim(_note),''), ''),
    'write_off_request', w.id, 'write-off-reviewed:' || w.id);
  perform public.audit_log('REVIEW','write_off_request',w.id,'SUCCESS',_note, jsonb_build_object('status',_decision));
  return w;
end;
$$;

create or replace function public.admin_update_user(_user_id uuid, _role public.app_role default null, _active boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare cur_role public.app_role; cur_active boolean; new_role public.app_role; new_active boolean;
begin
  if public.my_role() <> 'admin' then raise exception 'Forbidden: your role cannot perform this action.'; end if;
  select role into cur_role from public.user_roles where user_id = _user_id;
  select active into cur_active from public.profiles where id = _user_id;
  if cur_role is null or cur_active is null then raise exception 'User not found.'; end if;
  new_role := coalesce(_role, cur_role); new_active := coalesce(_active, cur_active);
  if _user_id = auth.uid() and (not new_active or new_role <> 'admin') then
    raise exception 'You cannot deactivate yourself or remove your own admin role.'; end if;
  if cur_active and cur_role = 'admin' and (not new_active or new_role <> 'admin') then
    if (select count(*) from public.user_roles r join public.profiles p on p.id = r.user_id
        where r.role = 'admin' and p.active and r.user_id <> _user_id) = 0 then
      raise exception 'The workspace must retain at least one active administrator.'; end if;
  end if;
  update public.user_roles set role = new_role where user_id = _user_id;
  update public.profiles set active = new_active, updated_at = now() where id = _user_id;
  perform public.audit_log('UPDATE','user',_user_id,'SUCCESS',null,
    jsonb_build_object('before', jsonb_build_object('role',cur_role,'active',cur_active),'after', jsonb_build_object('role',new_role,'active',new_active)));
end;
$$;

create policy "docs storage read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (auth.uid()::text = (storage.foldername(name))[1] or public.my_role() in ('admin','finance_officer','auditor')));
create policy "docs storage write" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "docs storage delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (auth.uid()::text = (storage.foldername(name))[1] or public.my_role() in ('admin','finance_officer','auditor')));
