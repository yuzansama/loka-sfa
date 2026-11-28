-- Fase 2: foto toko saat kunjungan (HANDOVER.md bagian 7).
-- Bucket privat visit-photos. Path objek: <sales_id>/<visit_id>/<acak>.jpg
-- Sales hanya bisa upload ke folder kunjungan aktif miliknya; supervisor/admin bisa melihat semua.
-- Kewajiban foto sebelum check-out ada di migration terpisah (20261129200000), dipasang
-- setelah app yang bisa upload foto sudah live.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visit-photos', 'visit-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

-- true kalau path = <user>/<kunjungan aktif milik user>/<file>
create function is_own_active_visit_path(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from visits v
    where v.sales_id = auth.uid()
      and v.check_out is null
      and v.sales_id::text = (storage.foldername(p_name))[1]
      and v.id::text = (storage.foldername(p_name))[2]
  )
$$;
revoke execute on function is_own_active_visit_path(text) from public, anon;
grant execute on function is_own_active_visit_path(text) to authenticated;

create policy visit_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'visit-photos' and is_own_active_visit_path(name));

create policy visit_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'visit-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or auth_role() in ('supervisor', 'admin'))
  );

-- Simpan path foto ke kunjungan. Objek harus sudah ada di storage dan milik kunjungan aktif user.
create function set_visit_photo(p_visit_id uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from visits v
    where v.id = p_visit_id and v.sales_id = auth.uid() and v.check_out is null
  ) then
    raise exception 'Kunjungan tidak ditemukan atau sudah selesai' using errcode = 'P0002';
  end if;
  if (storage.foldername(p_path))[1] is distinct from auth.uid()::text
     or (storage.foldername(p_path))[2] is distinct from p_visit_id::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'visit-photos' and o.name = p_path) then
    raise exception 'Foto tidak ditemukan' using errcode = 'P0002';
  end if;
  update visits set foto_path = p_path where id = p_visit_id;
end $$;
revoke execute on function set_visit_photo(uuid, text) from public, anon;
grant execute on function set_visit_photo(uuid, text) to authenticated;
