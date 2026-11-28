-- Pendaftaran toko partner oleh sales di lokasi (GPS + foto), disetujui supervisor/admin.
-- Pengajuan disimpan sebagai outlet berstatus 'diajukan' dan aktif = false, jadi tidak masuk rute,
-- dashboard, atau check-in sampai disetujui. Aditif: outlet lama otomatis berstatus 'aktif'.

create type outlet_status as enum ('diajukan', 'aktif', 'ditolak');

alter table outlets
  add column status outlet_status not null default 'aktif',
  add column diajukan_oleh uuid references profiles(id),
  add column diajukan_at timestamptz,
  add column gps_akurasi_m real,
  add column foto_path text,
  add column pemilik_nama text,
  add column pemilik_hp text,
  add column persetujuan_pemilik boolean not null default false,
  add column ditinjau_oleh uuid references profiles(id),
  add column ditinjau_at timestamptz,
  add column catatan_review text,
  -- Outlet hanya bisa aktif kalau sudah disetujui.
  add constraint outlets_aktif_butuh_status check (status = 'aktif' or not aktif);

create index outlets_status_idx on outlets (status) where status <> 'aktif';

-- Sales melihat pengajuannya sendiri (di luar aturan "aktif" yang sudah ada).
create policy outlets_select_own_request on outlets for select to authenticated
  using (diajukan_oleh = auth.uid());

-- Foto toko pengajuan: bucket privat, path <sales_id>/<acak>.jpg.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('outlet-photos', 'outlet-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

create policy outlet_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'outlet-photos' and auth_role() = 'sales' and (storage.foldername(name))[1] = auth.uid()::text);

create policy outlet_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'outlet-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or auth_role() in ('supervisor', 'admin'))
  );

-- Sales mengajukan toko baru. Status, pengaju, dan waktu diisi di sini (tidak bisa diatur dari HP).
create function ajukan_outlet(
  p_id uuid,
  p_nama text,
  p_tipe text,
  p_area text,
  p_alamat text,
  p_lat double precision,
  p_lng double precision,
  p_akurasi real,
  p_foto text,
  p_pemilik_nama text default null,
  p_pemilik_hp text default null,
  p_persetujuan boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth_role() is distinct from 'sales' then
    raise exception 'Hanya sales yang bisa mendaftarkan toko' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_nama), '') = '' or length(p_nama) > 120 or coalesce(trim(p_area), '') = '' or length(p_area) > 60
     or coalesce(trim(p_tipe), '') = '' or length(p_tipe) > 40 or length(coalesce(p_alamat, '')) > 200 then
    raise exception 'Data toko tidak lengkap' using errcode = 'P0001';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Lokasi GPS wajib' using errcode = 'P0001';
  end if;
  if p_akurasi is null or p_akurasi > 50 then
    raise exception 'Akurasi GPS kurang (harus 50 m atau lebih baik)' using errcode = 'P0001';
  end if;
  if (storage.foldername(p_foto))[1] is distinct from auth.uid()::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'outlet-photos' and o.name = p_foto) then
    raise exception 'Foto toko tidak ditemukan' using errcode = 'P0002';
  end if;
  if not coalesce(p_persetujuan, false) and (nullif(trim(p_pemilik_nama), '') is not null or nullif(trim(p_pemilik_hp), '') is not null) then
    raise exception 'Data pemilik hanya boleh dicatat dengan persetujuan pemilik' using errcode = 'P0001';
  end if;
  if length(coalesce(p_pemilik_nama, '')) > 80 or length(coalesce(p_pemilik_hp, '')) > 20 then
    raise exception 'Data pemilik terlalu panjang' using errcode = 'P0001';
  end if;

  insert into outlets (id, nama, tipe, area, alamat, lat, lng, hari, sales_id, aktif, status,
                       diajukan_oleh, diajukan_at, gps_akurasi_m, foto_path,
                       pemilik_nama, pemilik_hp, persetujuan_pemilik)
  values (p_id, trim(p_nama), trim(p_tipe), trim(p_area), nullif(trim(p_alamat), ''), p_lat, p_lng, '{}', null, false, 'diajukan',
          auth.uid(), now(), p_akurasi, p_foto,
          nullif(trim(p_pemilik_nama), ''), nullif(trim(p_pemilik_hp), ''), coalesce(p_persetujuan, false));
  return p_id;
end $$;
revoke execute on function ajukan_outlet(uuid, text, text, text, text, double precision, double precision, real, text, text, text, boolean) from public, anon;
grant execute on function ajukan_outlet(uuid, text, text, text, text, double precision, double precision, real, text, text, text, boolean) to authenticated;

-- Supervisor/admin menyetujui (toko masuk rute sales) atau menolak (alasan wajib).
create function tinjau_outlet(
  p_id uuid,
  p_setujui boolean,
  p_kode text default null,
  p_sales_id uuid default null,
  p_hari smallint[] default '{}',
  p_area text default null,
  p_catatan text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  o outlets%rowtype;
begin
  if auth_role() not in ('supervisor', 'admin') or auth_role() is null then
    raise exception 'Hanya supervisor/admin yang bisa meninjau' using errcode = 'P0001';
  end if;
  select * into o from outlets where id = p_id for update;
  if not found or o.status <> 'diajukan' then
    raise exception 'Pengajuan tidak ditemukan atau sudah ditinjau' using errcode = 'P0002';
  end if;
  if length(coalesce(p_catatan, '')) > 300 then
    raise exception 'Catatan maksimal 300 karakter' using errcode = 'P0001';
  end if;

  if not p_setujui then
    if coalesce(trim(p_catatan), '') = '' then
      raise exception 'Tulis alasan penolakan' using errcode = 'P0001';
    end if;
    update outlets set status = 'ditolak', ditinjau_oleh = auth.uid(), ditinjau_at = now(), catatan_review = trim(p_catatan)
    where id = p_id;
    return;
  end if;

  if not exists (select 1 from profiles where id = p_sales_id and role = 'sales' and aktif) then
    raise exception 'Pilih sales penanggung jawab yang aktif' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(coalesce(p_hari, '{}')) h where h not between 0 and 6) then
    raise exception 'Hari kunjungan tidak valid' using errcode = 'P0001';
  end if;
  update outlets set
    status = 'aktif', aktif = true,
    kode = nullif(trim(p_kode), ''),
    sales_id = p_sales_id,
    hari = (select coalesce(array_agg(distinct h order by h), '{}') from unnest(coalesce(p_hari, '{}')) h),
    area = coalesce(nullif(trim(p_area), ''), o.area),
    ditinjau_oleh = auth.uid(), ditinjau_at = now(), catatan_review = nullif(trim(p_catatan), '')
  where id = p_id;
end $$;
revoke execute on function tinjau_outlet(uuid, boolean, text, uuid, smallint[], text, text) from public, anon;
grant execute on function tinjau_outlet(uuid, boolean, text, uuid, smallint[], text, text) to authenticated;
