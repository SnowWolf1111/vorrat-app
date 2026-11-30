-- 07: mehr Läden + "Egal wo", Packungsinhalt Amazon, eigene Preisnotizen, KI-Schlüssel (Google Gemini), Prospekt-Jobs robuster

-- Läden bei "Kauf bei"
alter table public.articles drop constraint if exists articles_source_check;
alter table public.articles add constraint articles_source_check check (source in
  ('Egal','Rewe','Amazon','Metro','Kaufland','Lidl','Aldi Süd','Penny','Norma','Netto','Edeka','dm','Rossmann','Vor Ort'));
alter table public.shopping_list drop constraint if exists shopping_list_source_check;
alter table public.shopping_list add constraint shopping_list_source_check check (source in
  ('Egal','Rewe','Amazon','Metro','Kaufland','Lidl','Aldi Süd','Penny','Norma','Netto','Edeka','dm','Rossmann','Vor Ort'));

-- Packungsinhalt des Amazon-Produkts (z. B. "24x150 Blatt"), für den Preis je Einheit
alter table public.articles add column if not exists amazon_content text;

-- Eigene Preise (z. B. im Laden gesehen), für den Preisvergleich
create table if not exists public.price_notes (
  id          bigint generated always as identity primary key,
  article_id  bigint not null references public.articles(id) on delete cascade,
  store       text not null,
  title       text,
  price       numeric(10,2) not null,
  content     text,
  noted_at    timestamptz not null default now()
);
alter table public.price_notes enable row level security;
drop policy if exists price_notes_all on public.price_notes;
create policy price_notes_all on public.price_notes for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.price_notes to authenticated;

-- Geheime Werte (nur der Server liest sie; die App darf nur setzen und fragen, ob gesetzt)
create table if not exists public.app_secrets (
  name   text primary key,
  value  text not null,
  set_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security; -- keine Policy: App kann nicht lesen
grant select on public.app_secrets to service_role;

create or replace function public.set_secret(p_name text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'nicht angemeldet'; end if;
  if p_name not in ('gemini_key') then raise exception 'unbekannt'; end if;
  if coalesce(trim(p_value), '') = '' then
    delete from public.app_secrets where name = p_name;
  else
    insert into public.app_secrets(name, value) values (p_name, trim(p_value))
    on conflict (name) do update set value = excluded.value, set_at = now();
  end if;
end $$;
create or replace function public.has_secret(p_name text) returns boolean
language sql security definer set search_path = public as $$
  select exists(select 1 from public.app_secrets where name = p_name)
$$;
revoke all on function public.set_secret(text, text) from public, anon;
revoke all on function public.has_secret(text) from public, anon;
grant execute on function public.set_secret(text, text) to authenticated;
grant execute on function public.has_secret(text) to authenticated;

-- Prospekt-Jobs: Fehlversuche zählen, damit eine kaputte Seite nicht alles blockiert
alter table public.offer_pdf_jobs add column if not exists fails int not null default 0;
