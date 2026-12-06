-- Workforce: numeric worker-code order, including at a page boundary.
begin;

insert into auth.users (id, email)
values ('a0000000-0000-0000-0000-00000000000a', 'owner@example.com');
insert into public.organizations (id, name, created_by)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A', 'a0000000-0000-0000-0000-00000000000a');
insert into public.memberships (org_id, user_id, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'owner');

select test_as('a0000000-0000-0000-0000-00000000000a');

insert into public.workers (org_id, code, full_name, trade, pay_type, phone, consent_attested)
select 'aaaaaaaa-0000-0000-0000-000000000001', code, 'Worker ' || code, 'mason', 'daily', '9000000100', true
from unnest(array['W10', 'W2', 'W002', 'w11', 'W1000', 'W999', 'A-2', 'A-10', 'W' || repeat('9', 39)]) as codes(code);

select test_assert(
  array(
    select w.code
    from public.workers w
    where w.org_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    order by public.worker_code_sort_key(w), w.code
  ) = array['A-10', 'A-2', 'W002', 'W2', 'W10', 'w11', 'W999', 'W1000', 'W' || repeat('9', 39)],
  'numeric codes sort by value, equal values by code, and other codes stay in text order'
);

select test_assert(
  array(
    select w.code
    from public.workers w
    where w.org_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    order by public.worker_code_sort_key(w), w.code
    limit 2 offset 3
  ) = array['W2', 'W10'],
  'numeric order is applied before taking a page'
);

reset role;
rollback;
