-- At most 50 tables per master (DEC-041). Without a cap, one account could fill the free
-- database. Invites need no cap of their own: each table holds at most one.
-- Seats at other people's tables are not counted: joining needs their invite.

create or replace function public.create_table(table_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_table uuid;
begin
  -- Serializes the creations of the same user, so two at once cannot pass the cap together
  perform pg_advisory_xact_lock(hashtext('create_table:' || (select auth.uid())::text));

  if (
    select count(*)
    from public.game_tables
    where master_id = (select auth.uid())
  ) >= 50 then
    raise exception 'table_limit' using errcode = 'P0001';
  end if;

  insert into public.game_tables (name, master_id)
  values (btrim(table_name), (select auth.uid()))
  returning id into new_table;

  insert into public.table_members (table_id, user_id)
  values (new_table, (select auth.uid()));

  return new_table;
end;
$$;
