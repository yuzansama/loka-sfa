-- Fase 2: geo-tag saat check-in (HANDOVER.md bagian 7).
-- Client mengirim koordinat check-in; jarak ke titik outlet dihitung di database
-- (client tidak bisa mengisi jarak_m). Koordinat boleh kosong: GPS ditolak / timeout
-- tetap boleh check-in, ditandai "tanpa lokasi" di app.

alter table visits
  add constraint visits_check_in_lat_range check (check_in_lat between -90 and 90),
  add constraint visits_check_in_lng_range check (check_in_lng between -180 and 180),
  add constraint visits_check_in_coords_pair check ((check_in_lat is null) = (check_in_lng is null));

grant insert (check_in_lat, check_in_lng) on visits to authenticated;

-- Jarak great-circle (haversine) dalam meter.
create function distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns integer
language sql immutable set search_path = public as $$
  select round(2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  )))::integer
$$;
revoke execute on function distance_m(double precision, double precision, double precision, double precision) from public, anon;
grant execute on function distance_m(double precision, double precision, double precision, double precision) to authenticated, service_role;

create or replace function visits_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Jakarta')::date;
  o outlets%rowtype;
begin
  select * into o from outlets where id = new.outlet_id;
  new.tanggal := today;
  new.check_in := now();
  -- sama dengan versi init: luar rute kecuali outlet ini milik sales tsb DAN terjadwal hari ini
  new.luar_rute := coalesce(not (o.sales_id = new.sales_id and extract(dow from today)::smallint = any (o.hari)), true);
  new.jarak_m := case
    when new.check_in_lat is not null and o.lat is not null and o.lng is not null
      then distance_m(o.lat, o.lng, new.check_in_lat, new.check_in_lng)
  end;
  return new;
end $$;
revoke execute on function visits_before_insert() from public, anon, authenticated;
