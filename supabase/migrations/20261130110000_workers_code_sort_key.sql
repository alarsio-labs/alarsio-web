-- Workforce: sort W<number> codes numerically on the paginated worker list.
-- An unnamed worker argument makes this an orderable PostgREST computed field.
create function public.worker_code_sort_key(public.workers)
returns text
language sql
immutable
security invoker
as $$
  select case
    -- A code has at most 40 characters, leaving up to 39 digits after W.
    when ($1).code collate "C" ~ '^[Ww][0-9]+$'
      then 'W' || lpad(substr(($1).code, 2), 39, '0')
    else ($1).code
  end;
$$;

revoke all on function public.worker_code_sort_key(public.workers) from public, anon;
grant execute on function public.worker_code_sort_key(public.workers) to authenticated;
