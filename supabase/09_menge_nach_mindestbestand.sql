-- 09: Nachkauf-Menge richtet sich immer nach dem Mindestbestand: Menge = Mindestbestand - vorhanden (mindestens 1)

create or replace function public.refresh_shopping_list() returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  insert into public.shopping_list (article_id, amount, source, origin)
  select o.article_id, greatest(1, ceil(o.min_stock - o.amount)), o.source, 'auto'
  from public.stock_overview o
  where o.below_min
    and not exists (
      select 1 from public.shopping_list l
      where l.article_id = o.article_id and l.status = 'open'
    );
  get diagnostics n = row_count;

  -- offene automatische Einträge (noch nicht im Warenkorb) an den aktuellen Bestand anpassen
  update public.shopping_list l
  set amount = greatest(1, ceil(o.min_stock - o.amount))
  from public.stock_overview o
  where l.article_id = o.article_id
    and l.status = 'open' and l.origin = 'auto' and l.carted_at is null
    and o.below_min
    and l.amount <> greatest(1, ceil(o.min_stock - o.amount));

  -- wieder genug da (z. B. Mindestbestand gesenkt) -> automatische Einträge abhaken
  update public.shopping_list l
  set status = 'done', done_at = now()
  from public.stock_overview o
  where l.article_id = o.article_id and l.status = 'open' and l.origin = 'auto' and not o.below_min;
  return n;
end $$;

create or replace function public.add_stock(
  p_entry_id     uuid,
  p_article_id   bigint,
  p_amount       numeric,
  p_location_id  smallint,
  p_best_before  date default null,
  p_purchased_at date default current_date,
  p_ean          text default null,
  p_variant      text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'Menge muss größer 0 sein';
  end if;
  insert into public.stock_entries (id, article_id, location_id, amount, best_before, purchased_at, ean, variant)
  values (p_entry_id, p_article_id, p_location_id, p_amount, p_best_before, coalesce(p_purchased_at, current_date), p_ean, p_variant)
  on conflict (id) do nothing;
  if found then
    insert into public.stock_log (op_id, article_id, stock_entry_id, kind, change, best_before, location_id)
    values (p_entry_id, p_article_id, p_entry_id, 'add', p_amount, p_best_before, p_location_id);
    -- Nachschub ist da: "bald leer" immer abhaken, Mindestbestand-Einträge nur wenn wieder genug da ist
    update public.shopping_list l
    set status = 'done', done_at = now()
    from public.stock_overview o
    where l.article_id = p_article_id and o.article_id = p_article_id
      and l.status = 'open'
      and (l.origin = 'bald_leer' or (l.origin = 'auto' and not o.below_min));
    -- teilweise aufgefüllt -> Restmenge auf der Liste anpassen
    perform public.refresh_shopping_list();
  end if;
  return p_entry_id;
end $$;

-- Mindestbestand geändert -> Einkaufsliste sofort anpassen
create or replace function public.trg_min_stock_changed() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.refresh_shopping_list();
  return null;
end $$;
drop trigger if exists trg_articles_min_stock on public.articles;
create trigger trg_articles_min_stock after update of min_stock on public.articles
  for each row when (old.min_stock is distinct from new.min_stock) execute function public.trg_min_stock_changed();
