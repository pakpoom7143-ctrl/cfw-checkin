-- รันครั้งเดียวใน Supabase > SQL Editor หลังอัปเดตเป็นเวอร์ชันหลายสาขา
-- ย้ายข้อมูลเดิม (สาขาเดียว) ไปเป็นสาขารหัส "cfw"
update public.kv set path = 'b/cfw/att/' || substr(path, 5),
  data = data || '{"branch":"cfw"}'::jsonb
  where path ~ '^att/\d{4}-\d{2}-\d{2}$';
update public.kv set path = 'b/cfw/roster/' || substr(path, 15),
  data = data || '{"branch":"cfw"}'::jsonb
  where path ~ '^config/roster-\d{4}-\d{2}$';
insert into public.kv(path, data)
  select 'g/settings', data from public.kv where path = 'config/settings'
  on conflict (path) do nothing;
delete from public.kv where path = 'config/settings';
