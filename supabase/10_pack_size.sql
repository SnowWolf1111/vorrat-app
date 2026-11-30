-- 10: Stück pro Packung. Bestand und Mindestbestand zählen weiter in Stück,
-- gekauft werden ganze Packungen: ceil((Mindestbestand - Bestand) / pack_size), mindestens 1.

alter table public.articles add column if not exists pack_size numeric not null default 1 check (pack_size >= 1);

create or replace function public.refresh_shopping_list() returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  insert into public.shopping_list (article_id, amount, source, origin)
  select o.article_id, greatest(1, ceil((o.min_stock - o.amount) / a.pack_size)), o.source, 'auto'
  from public.stock_overview o
  join public.articles a on a.id = o.article_id
  where o.below_min
    and not exists (
      select 1 from public.shopping_list l
      where l.article_id = o.article_id and l.status = 'open'
    );
  get diagnostics n = row_count;

  -- offene automatische Einträge (noch nicht im Warenkorb) an den aktuellen Bestand anpassen
  update public.shopping_list l
  set amount = greatest(1, ceil((o.min_stock - o.amount) / a.pack_size))
  from public.stock_overview o
  join public.articles a on a.id = o.article_id
  where l.article_id = o.article_id
    and l.status = 'open' and l.origin = 'auto' and l.carted_at is null
    and o.below_min
    and l.amount <> greatest(1, ceil((o.min_stock - o.amount) / a.pack_size));

  -- wieder genug da -> automatische Einträge abhaken
  update public.shopping_list l
  set status = 'done', done_at = now()
  from public.stock_overview o
  where l.article_id = o.article_id and l.status = 'open' and l.origin = 'auto' and not o.below_min;
  return n;
end $$;
