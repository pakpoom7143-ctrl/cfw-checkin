-- รันครั้งเดียวใน Supabase > SQL Editor
create table if not exists public.kv (
  path text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.kv enable row level security; -- ไม่เปิดให้ anon อ่าน/เขียนตรง ทุกอย่างผ่าน API ของ Vercel เท่านั้น

create or replace function public.jsonb_deep_merge(a jsonb, b jsonb)
returns jsonb language sql immutable as $$
  select case
    when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' then (
      select coalesce(jsonb_object_agg(k,
        case when a ? k and b ? k then public.jsonb_deep_merge(a->k, b->k)
             when b ? k then b->k else a->k end), '{}'::jsonb)
      from (select jsonb_object_keys(a) k union select jsonb_object_keys(b)) s)
    else b end
$$;

-- เขียนแบบรวมข้อมูล (merge) ในคำสั่งเดียว กันข้อมูลหายเมื่อหลายเครื่องเช็คอินพร้อมกัน
create or replace function public.kv_merge(p_path text, p_patch jsonb)
returns void language sql as $$
  insert into public.kv(path, data, updated_at) values (p_path, p_patch, now())
  on conflict (path) do update
    set data = public.jsonb_deep_merge(public.kv.data, excluded.data), updated_at = now();
$$;

-- ให้สิทธิ์ API (service_role) ใช้ตารางและฟังก์ชัน (Supabase รุ่นใหม่ไม่ให้อัตโนมัติ)
grant usage on schema public to service_role;
grant select, insert, update, delete on public.kv to service_role;
grant execute on function public.kv_merge(text, jsonb) to service_role;
grant execute on function public.jsonb_deep_merge(jsonb, jsonb) to service_role;
