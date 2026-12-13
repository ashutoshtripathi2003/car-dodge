-- KPL 2027: files can be stored in Cloudflare R2.
--
-- New uploads go to Cloudflare R2 when the R2 settings are present on the
-- server; their stored paths start with "r2:" (for example
-- "r2:site/<uuid>.png"). Files already in Supabase Storage keep their paths
-- and keep working. The only path rule kept in the database is the payment
-- QR code's, so it now accepts the "r2:" form too.

alter table public.site_settings drop constraint if exists site_settings_payment_qr_path_check;
alter table public.site_settings add constraint site_settings_payment_qr_path_check
  check (payment_qr_path is null or payment_qr_path ~ '^(r2:)?site/[0-9a-f-]{36}\.(jpg|png|webp)$');

comment on column public.site_settings.payment_qr_path is
  'Payment QR code image (public website media, in Supabase Storage or, with an r2: prefix, Cloudflare R2), shown on the registration form.';
