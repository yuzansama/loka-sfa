-- Batas percobaan login (pentest 28 Nov 2026, temuan F-02).
-- Catatan login gagal per email + IP. Hanya service_role (server action login dengan secret key) yang bisa
-- membaca/menulis, supaya orang tidak bisa mengunci akun orang lain lewat API publik.

create table login_attempts (
  email text not null,
  ip text not null,
  at timestamptz not null default now()
);
create index login_attempts_email_ip_at on login_attempts (email, ip, at);
create index login_attempts_ip_at on login_attempts (ip, at);

alter table login_attempts enable row level security; -- tanpa policy: anon & authenticated tidak punya akses
revoke all on login_attempts from public, anon, authenticated;
grant select, insert, delete on login_attempts to service_role;
