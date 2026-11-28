-- Fase 2: foto toko wajib sebelum check-out.
-- Dipasang TERAKHIR, setelah app yang bisa upload foto sudah live: app lama tidak punya
-- langkah foto, jadi tanpa urutan ini sales tidak bisa check-out.
-- Kunjungan yang sudah selesai tidak terpengaruh (hanya transisi check_out null → terisi).

create function visits_require_photo() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.check_out is null and new.check_out is not null and new.foto_path is null then
    raise exception 'Foto toko wajib diambil sebelum check-out' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function visits_require_photo() from public, anon, authenticated;

create trigger visits_require_photo
  before update of check_out on visits
  for each row execute function visits_require_photo();
