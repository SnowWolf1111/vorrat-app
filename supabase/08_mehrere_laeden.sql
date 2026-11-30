-- 08: weitere Läden je Artikel ("Kauf bei" mit Mehrfachauswahl); source bleibt der Hauptladen für die Einkaufsliste
alter table public.articles add column if not exists alt_sources text[] not null default '{}';
