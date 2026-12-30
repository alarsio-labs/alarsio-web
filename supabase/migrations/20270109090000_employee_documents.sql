-- Employee documents (ADR-095, #483). Owner: Workforce.
--
--   1. worker_documents: one row per worker and kind. Owner only.
--   2. worker_document_views: who opened or removed a file, and when.
--   3. open_worker_document() and delete_worker_document().
--   4. The private worker-documents bucket.
--   5. anonymize_worker() waits for the documents to go.
--   6. purge_closed_tenant() is 20270108090000 with the two tables and the bucket added.

-- ------------------------------------------------------- 1. worker_documents
create table public.worker_documents (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null,
  worker_id        uuid not null,
  kind             text not null check (kind in ('aadhaar', 'pan', 'bank_proof')),
  -- E5: the last four characters only. The column cannot hold a whole number.
  last4            text check (last4 ~ '^[0-9A-Z]{4}$'),
  storage_path     text not null unique,
  size_bytes       integer not null check (size_bytes between 1 and 4194304),
  content_type     text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  -- E2: no row without the worker's consent.
  consent_attested boolean not null check (consent_attested),
  uploaded_by      uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),

  constraint worker_documents_one_per_kind unique (worker_id, kind),
  constraint worker_documents_worker_fk foreign key (worker_id, org_id)
    references public.workers (id, org_id) on delete restrict,
  constraint worker_documents_path_shape check (
    storage_path = org_id::text || '/' || worker_id::text || '/' || id::text || '.'
                   || case content_type
                        when 'image/jpeg' then 'jpg'
                        when 'image/png'  then 'png'
                        else 'webp'
                      end
  )
);

create index worker_documents_org_idx on public.worker_documents (org_id);
create index worker_documents_uploaded_by_idx on public.worker_documents (uploaded_by);

alter table public.worker_documents enable row level security;

revoke all on public.worker_documents from public, anon, authenticated;
grant select on public.worker_documents to authenticated;
grant insert (id, org_id, worker_id, kind, last4, storage_path, size_bytes, content_type, consent_attested)
  on public.worker_documents to authenticated;

create policy worker_documents_select on public.worker_documents
  for select to authenticated using (public.is_org_owner(org_id));

create policy worker_documents_insert on public.worker_documents
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.is_org_owner(org_id)
    and public.module_enabled(org_id, 'employee_documents')
  );

-- The lock makes an upload and an erase of the same worker take turns.
create function public.worker_documents_check_worker()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.workers
    where id = new.worker_id and org_id = new.org_id and anonymized_at is null
    for share;
  if not found then
    raise exception 'this worker takes no documents' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function public.worker_documents_check_worker() from public, anon, authenticated;

create trigger worker_documents_worker_check
  before insert on public.worker_documents
  for each row execute function public.worker_documents_check_worker();

create trigger audit_worker_documents
  after insert or update or delete on public.worker_documents
  for each row execute function public.write_audit();

-- -------------------------------------------------- 2. worker_document_views
-- E4. No foreign key to the document: the record outlives it.
create table public.worker_document_views (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete restrict,
  worker_id   uuid not null,
  document_id uuid not null,
  action      text not null check (action in ('view', 'delete')),
  viewed_by   uuid not null references auth.users (id),
  viewed_at   timestamptz not null default now()
);

create index worker_document_views_document_idx on public.worker_document_views (document_id, viewed_by, viewed_at);
create index worker_document_views_org_idx on public.worker_document_views (org_id);
create index worker_document_views_viewed_by_idx on public.worker_document_views (viewed_by);

alter table public.worker_document_views enable row level security;

revoke all on public.worker_document_views from public, anon, authenticated;
grant select on public.worker_document_views to authenticated;

create policy worker_document_views_select on public.worker_document_views
  for select to authenticated using (public.is_org_owner(org_id));

create trigger audit_worker_document_views
  after insert or update or delete on public.worker_document_views
  for each row execute function public.write_audit();

-- ------------------------------------------------------------ 3. functions
-- Records the access and returns the path. Not behind the switch (E9).
create function public.open_worker_document(p_document_id uuid, p_action text default 'view')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.worker_documents;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into v_doc from public.worker_documents where id = p_document_id;
  -- One error for "no such document" and "not yours".
  if not found or not public.is_org_owner(v_doc.org_id) then
    raise exception 'not permitted to open this document' using errcode = '42501';
  end if;
  insert into public.worker_document_views (org_id, worker_id, document_id, action, viewed_by)
  values (v_doc.org_id, v_doc.worker_id, v_doc.id, p_action, auth.uid());
  return v_doc.storage_path;
end
$$;

-- E8: the row goes only after its file.
create function public.delete_worker_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.worker_documents;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into v_doc from public.worker_documents where id = p_document_id for update;
  if not found or not public.is_org_owner(v_doc.org_id) then
    raise exception 'not permitted to delete this document' using errcode = '42501';
  end if;
  if exists (select 1 from storage.objects
              where bucket_id = 'worker-documents' and name = v_doc.storage_path) then
    raise exception 'remove the file first' using errcode = '55006';
  end if;
  delete from public.worker_documents where id = v_doc.id;
end
$$;

-- Asked by the Storage policies: did the caller open this file just now?
create function public.worker_document_opened(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.worker_documents d
      join public.worker_document_views v on v.document_id = d.id
     where d.storage_path = p_path
       and public.is_org_owner(d.org_id)
       and v.viewed_by = auth.uid()
       and v.viewed_at > now() - interval '60 seconds'
  );
$$;

revoke all on function public.open_worker_document(uuid, text) from public, anon;
revoke all on function public.delete_worker_document(uuid)     from public, anon;
revoke all on function public.worker_document_opened(text)     from public, anon;
grant execute on function public.open_worker_document(uuid, text) to authenticated;
grant execute on function public.delete_worker_document(uuid)     to authenticated;
grant execute on function public.worker_document_opened(text)     to authenticated;

-- --------------------------------------------------------------- 4. bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('worker-documents', 'worker-documents', false, 4194304,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- The row's own policies make the uploader an owner with the add-on on; asked again here
-- because either can change between the row and the file. No update policy.
create policy worker_documents_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'worker-documents'
    and exists (select 1 from public.worker_documents d
                 where d.storage_path = storage.objects.name and d.uploaded_by = auth.uid()
                   and public.is_org_owner(d.org_id)
                   and public.module_enabled(d.org_id, 'employee_documents'))
  );

-- Download and delete only. A signed link would outlive the recorded view, and a copy would
-- outlive the erase, so every other Storage operation finds no file.
create policy worker_documents_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'worker-documents'
    and regexp_replace(storage.operation(), '^storage\.', '')
          in ('object.get_authenticated', 'object.delete', 'object.delete_many')
    and public.worker_document_opened(storage.objects.name)
  );

create policy worker_documents_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'worker-documents' and public.worker_document_opened(storage.objects.name));

-- ------------------------------------------------------- 5. erasing a worker
-- 20261231090000 with the document check added. create or replace keeps the grants.
create or replace function public.anonymize_worker(p_worker_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select w.org_id into v_org_id
    from public.workers w
   where w.id = p_worker_id
     for update;

  -- Same error for "no such worker" and "not yours", so a caller cannot probe
  -- for worker ids in other organisations.
  if not found or not public.can_manage_sites(v_org_id) then
    raise exception 'not permitted to anonymize this worker' using errcode = '42501';
  end if;

  if exists (select 1 from public.worker_documents where worker_id = p_worker_id) then
    raise exception 'delete the worker''s documents first' using errcode = '55006';
  end if;

  update public.workers
     set full_name     = 'Anonymized worker',
         father_name   = null,
         phone         = null,
         status        = 'inactive',
         anonymized_at = coalesce(anonymized_at, now())
   where id = p_worker_id;

  -- A retired worker holds no open site assignment.
  update public.worker_site_assignments
     set unassigned_at = now(),
         unassigned_by = auth.uid()
   where worker_id = p_worker_id
     and unassigned_at is null;
end;
$$;

-- ------------------------------------------- 6. a closed tenant's documents go
create or replace function public.purge_closed_tenant(p_org_id uuid)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null then
    raise exception 'database operator required' using errcode = '42501';
  end if;
  perform 1 from public.tenant_closures where org_id = p_org_id and purged_at is null
    and closed_at <= now() - interval '89 days' for update;
  if not found then return false; end if;

  -- Storage operators remove bytes through supported facilities. Never delete Storage
  -- metadata directly, and keep the photo rows while the actual files remain.
  if exists (select 1 from storage.objects where bucket_id in ('report-photos', 'money-photos', 'material-request-photos',
    'work-entry-photos', 'task-photos', 'worker-documents')
    and name like p_org_id::text || '/%') then return false; end if;

  perform set_config('alarsio.tenant_retention_purge', p_org_id::text, true);

  delete from public.client_invoice_lines where org_id = p_org_id;
  delete from public.client_invoices where org_id = p_org_id and corrects_id is not null;
  delete from public.client_invoices where org_id = p_org_id;
  delete from public.task_photos where org_id = p_org_id;
  delete from public.task_comments where org_id = p_org_id;
  delete from public.tasks where org_id = p_org_id;
  delete from public.attendance_corrections where org_id = p_org_id;
  delete from public.wage_adjustments where org_id = p_org_id;
  delete from public.wage_period_reopens where org_id = p_org_id;
  delete from public.wage_line_days where org_id = p_org_id;
  delete from public.wage_lines where org_id = p_org_id;
  delete from public.wage_periods where org_id = p_org_id;
  delete from public.worker_advances where org_id = p_org_id and reverses_id is not null;
  delete from public.worker_advances where org_id = p_org_id;
  delete from public.work_entry_photos where org_id = p_org_id;
  delete from public.work_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.work_entries where org_id = p_org_id;
  delete from public.work_order_rates where org_id = p_org_id;
  delete from public.work_orders where org_id = p_org_id;
  delete from public.subcontractor_payments where org_id = p_org_id;
  delete from public.subcontractors where org_id = p_org_id;
  delete from public.fuel_movements where org_id = p_org_id and reverses_id is not null;
  delete from public.fuel_movements where org_id = p_org_id;
  delete from public.vehicle_days where org_id = p_org_id and reverses_id is not null;
  delete from public.vehicle_days where org_id = p_org_id;
  delete from public.vehicle_rates where org_id = p_org_id;
  delete from public.vehicles where org_id = p_org_id;
  delete from public.money_photos where org_id = p_org_id;
  delete from public.payment_requests where org_id = p_org_id;
  delete from public.contractor_payments where org_id = p_org_id;
  delete from public.cash_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.cash_entries where org_id = p_org_id;
  delete from public.party_entries where org_id = p_org_id and reverses_id is not null;
  delete from public.party_entries where org_id = p_org_id;
  delete from public.parties where org_id = p_org_id;
  delete from public.attendance_entries where org_id = p_org_id;
  delete from public.attendance_days where org_id = p_org_id;
  delete from public.site_visits where org_id = p_org_id;
  delete from public.worker_site_assignments where org_id = p_org_id;
  delete from public.worker_wage_rates where org_id = p_org_id;
  delete from public.store_movements where org_id = p_org_id;
  delete from public.store_items where org_id = p_org_id;
  delete from public.worker_document_views where org_id = p_org_id;
  delete from public.worker_documents where org_id = p_org_id;
  delete from public.workers where org_id = p_org_id;
  delete from public.labour_contractors where org_id = p_org_id;
  delete from public.daily_report_revisions where org_id = p_org_id;
  delete from public.report_photos where org_id = p_org_id;
  delete from public.daily_reports where org_id = p_org_id;
  delete from public.material_request_receipts where org_id = p_org_id;
  delete from public.material_request_photos where org_id = p_org_id;
  delete from public.material_requests where org_id = p_org_id;
  delete from public.material_vouchers where org_id = p_org_id;
  delete from public.material_transactions where org_id = p_org_id;
  delete from public.materials where org_id = p_org_id;
  delete from public.sites where org_id = p_org_id;
  delete from public.org_modules where org_id = p_org_id;
  delete from public.expense_heads where org_id = p_org_id;
  delete from public.organizations where id = p_org_id;

  update public.tenant_closures set purged_at = now() where org_id = p_org_id;
  perform set_config('alarsio.tenant_retention_purge', '', true);
  return true;
end
$$;
