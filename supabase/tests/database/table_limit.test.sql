-- At most 50 tables per master (DEC-041).

begin;

select plan(4);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-00000000000a', 'ana@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'bia@example.com');

insert into public.profiles (id, display_name)
values
  ('00000000-0000-0000-0000-00000000000a', 'Ana'),
  ('00000000-0000-0000-0000-00000000000b', 'Bia');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);

select lives_ok(
  $$ select public.create_table('Mesa ' || n) from generate_series(1, 50) as n $$,
  'a master creates up to 50 tables'
);

select throws_ok(
  $$ select public.create_table('Mesa 51') $$,
  'P0001',
  'table_limit',
  'the 51st table is refused'
);

-- Bia's count is her own
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', true);

select lives_ok($$ select public.create_table('Mesa da Bia') $$, 'another master is not affected');

-- Deleting one frees a place
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', true);
delete from public.game_tables where name = 'Mesa 1';

select lives_ok($$ select public.create_table('Mesa nova') $$, 'deleting a table frees a place');

select * from finish();

rollback;
