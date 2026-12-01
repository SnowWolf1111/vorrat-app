-- 11: Auch neu angelegte Artikel mit Mindestbestand sofort auf die Einkaufsliste
drop trigger if exists trg_articles_min_stock_insert on public.articles;
create trigger trg_articles_min_stock_insert after insert on public.articles
  for each row when (new.min_stock > 0) execute function public.trg_min_stock_changed();
