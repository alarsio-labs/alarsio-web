-- Employee documents (ADR-095, #483): only the owner reads, a view is recorded, delete removes the
-- file and the row. Shim style, no pgTAP.
begin;

-- Org A: alice owner, carol PM, bob supervisor, dave accountant. Org B: eve owner.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@x'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@x'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@x'),
  ('d0000000-0000-0000-0000-00000000000d', 'dave@x'),
  ('e0000000-0000-0000-0000-00000000000e', 'eve@x');
insert into public.organizations (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B', 'e0000000-0000-0000-0000-00000000000e');
insert into public.memberships (org_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000c', 'project_manager'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'supervisor'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', 'accountant'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'owner');
insert into public.workers (id, org_id, code, full_name, trade, pay_type, phone, created_by) values
  ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'W1', 'Ram', 'Mason', 'daily',
   '9800000001', 'a0000000-0000-0000-0000-00000000000a');

create function public.ed_path(p_doc text) returns text language sql as $$
  select 'aaaaaaaa-0000-0000-0000-000000000001/77000000-0000-0000-0000-000000000001/' || p_doc || '.jpg'
$$;

-- Run one statement as a user. Returns the number of rows it touched, or the SQLSTATE.
create function public.ed_sql(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v_n bigint;
begin
  perform test_as(p_uid);
  execute p_sql;
  get diagnostics v_n = row_count;
  execute 'reset role';
  return v_n::text;
exception when others then
  execute 'reset role';
  return sqlstate;
end $$;

do $$
declare
  alice uuid := 'a0000000-0000-0000-0000-00000000000a';
  others uuid[] := array['b0000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000c',
                         'd0000000-0000-0000-0000-00000000000d', 'e0000000-0000-0000-0000-00000000000e']::uuid[];
  doc  text := '88000000-0000-0000-0000-000000000001';
  who  uuid;
  add  text;
  put  text;
  v    text;
begin
  add := format('insert into public.worker_documents (id, org_id, worker_id, kind, last4, storage_path, size_bytes, content_type, consent_attested)
    values (%L, %L, %L, ''aadhaar'', ''1234'', %L, 1000, ''image/jpeg'', true)', doc,
    'aaaaaaaa-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000001', public.ed_path(doc));
  put := format('insert into storage.objects (bucket_id, name) values (''worker-documents'', %L)', public.ed_path(doc));

  perform test_assert((select not public and file_size_limit = 4194304 from storage.buckets where id = 'worker-documents'),
    'the bucket is private and limited');
  v := ed_sql(alice, add);
  perform test_assert(v = '42501', 'no upload while the add-on is off: ' || v);
  perform ed_sql(alice, $q$select public.set_module_enabled('aaaaaaaa-0000-0000-0000-000000000001', 'employee_documents', true)$q$);
  foreach who in array others loop
    v := ed_sql(who, add);
    perform test_assert(v in ('42501', '23514'), 'only the owner adds a document: ' || v);
  end loop;
  v := ed_sql(alice, replace(add, 'true)', 'false)'));
  perform test_assert(v = '23514', 'no document without consent: ' || v);
  v := ed_sql(alice, replace(add, '''1234''', '''123412341234'''));
  perform test_assert(v = '23514', 'a whole number is not stored: ' || v);
  v := ed_sql(alice, add);
  perform test_assert(v = '1', 'the owner adds a document: ' || v);
  v := ed_sql(alice, put);
  perform test_assert(v = '1', 'the owner stores the file: ' || v);

  -- Before the view is recorded, not even the owner reads the file.
  perform set_config('storage.operation', 'storage.object.get_authenticated', true);
  v := ed_sql(alice, 'select 1 from storage.objects');
  perform test_assert(v = '0', 'no file without a recorded view: ' || v);
  foreach who in array others loop
    v := ed_sql(who, 'select 1 from public.worker_documents');
    perform test_assert(v = '0', 'no other role or organisation reads the row: ' || v);
    v := ed_sql(who, format('select public.open_worker_document(%L)', doc));
    perform test_assert(v = '42501', 'no other role or organisation opens it: ' || v);
    v := ed_sql(who, format('select public.delete_worker_document(%L)', doc));
    perform test_assert(v = '42501', 'no other role or organisation deletes it: ' || v);
  end loop;

  v := ed_sql(alice, format('select public.open_worker_document(%L)', doc));
  perform test_assert(v = '1', 'the owner opens it: ' || v);
  perform test_assert((select count(*) from public.worker_document_views where viewed_by = alice) = 1, 'the view is recorded');
  v := ed_sql(alice, 'select 1 from storage.objects');
  perform test_assert(v = '1', 'the owner reads the file after opening it: ' || v);
  foreach who in array others loop
    v := ed_sql(who, 'select 1 from storage.objects');
    perform test_assert(v = '0', 'an open by the owner serves nobody else: ' || v);
  end loop;

  foreach put in array array['storage.object.sign', 'storage.object.sign_many', 'storage.object.copy', ''] loop
    perform set_config('storage.operation', put, true);
    v := ed_sql(alice, 'select 1 from storage.objects');
    perform test_assert(v = '0', 'no link or copy after opening: ' || put || ' ' || v);
  end loop;
  perform set_config('storage.operation', 'storage.object.delete_many', true);

  -- Switched off: viewing and deleting still work (E9).
  perform ed_sql(alice, $q$select public.set_module_enabled('aaaaaaaa-0000-0000-0000-000000000001', 'employee_documents', false)$q$);
  v := ed_sql(alice, $q$select public.anonymize_worker('77000000-0000-0000-0000-000000000001')$q$);
  perform test_assert(v = '55006', 'a worker with documents is not erased: ' || v);
  v := ed_sql(alice, format('select public.delete_worker_document(%L)', doc));
  perform test_assert(v = '55006', 'the row stays while the file exists: ' || v);
  v := ed_sql(alice, 'delete from storage.objects');
  perform test_assert(v = '1', 'the owner removes the file: ' || v);
  v := ed_sql(alice, format('select public.delete_worker_document(%L)', doc));
  perform test_assert(v = '1', 'then the row: ' || v);
  perform test_assert((select count(*) from public.worker_documents) = 0
                  and (select count(*) from storage.objects) = 0, 'file and row are gone');
  perform test_assert(not exists (select 1 from public.audit_log
                                   where table_name = 'worker_documents' and new_data ? 'last4'), 'no number in the audit log');
  v := ed_sql(alice, $q$select public.anonymize_worker('77000000-0000-0000-0000-000000000001')$q$);
  perform test_assert(v = '1', 'then the worker is erased: ' || v);
  perform ed_sql(alice, $q$select public.set_module_enabled('aaaaaaaa-0000-0000-0000-000000000001', 'employee_documents', true)$q$);
  v := ed_sql(alice, add);
  perform test_assert(v = '23514', 'an erased worker takes no document: ' || v);
end $$;

rollback;
