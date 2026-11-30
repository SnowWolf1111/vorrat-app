import { useEffect, useState } from 'react'
import { SOURCES, srcLabel, type Article, type Source, type StockEntry } from '../db'
import { amazonMarkup, articleImage, entryImage, entryVariant, needQty, normalize, type Data } from '../data'
import { addShopping, consume, consumeEntry, deleteShopping, markRunningLow, removeBarcode, updateArticle, updateEntry } from '../actions'
import { fmtAmount, fmtDate, fmtEur, mhdLabel, mhdState, parseMhd, vibrate } from '../format'
import { Icon, Sheet, Stepper, Thumb, useToast } from './common'
import { categories } from './ArticlePicker'
import { amazonSearchUrl, extractAsin, reweSearchUrl } from '../shops'
import { isFuture, offersFor, searchOffers, useOffers, variantClash, type Offer } from '../offers'
import { compare, unitText, type PriceRow } from '../prices'
import { addNote, deleteNote, loadNotes, type PriceNote } from '../priceNotes'
import { OfferCard } from './OffersView'
import { SourcePicker, allSources } from './SourcePicker'

export function ArticleSheet({ articleId, data, onClose, onStockIn }: { articleId: number | null; data: Data; onClose: () => void; onStockIn: (a: Article) => void }) {
  const article = articleId != null ? data.articleById.get(articleId) : undefined
  return (
    <Sheet open={!!article} onClose={onClose} title={article?.name ?? ''} tall>
      {article && <Detail key={article.id} article={article} data={data} onStockIn={onStockIn} onClose={onClose} />}
    </Sheet>
  )
}

function Detail({ article: a, data, onStockIn, onClose }: { article: Article; data: Data; onStockIn: (a: Article) => void; onClose: () => void }) {
  const toast = useToast()
  const s = data.stock.get(a.id)
  const total = s?.total ?? 0
  const [edit, setEdit] = useState(false)
  const [editEntry, setEditEntry] = useState<StockEntry | null>(null)
  const onList = data.shopping.find((x) => x.article_id === a.id && x.status === 'open')
  const markup = amazonMarkup(a)

  // Packungen nach Marke/Sorte gruppieren
  const groups = new Map<string, StockEntry[]>()
  for (const e of s?.entries ?? []) {
    const v = entryVariant(e, data) ?? ''
    groups.set(v, [...(groups.get(v) ?? []), e])
  }
  const multi = groups.size > 1 || (groups.size === 1 && !groups.has(''))

  async function minus(entry?: StockEntry) {
    const r = entry ? await consumeEntry(a, entry, 1) : await consume(a, 1)
    if (r.taken) {
      vibrate()
      toast(`−1 ${a.name}`, 'ok', { label: 'Rückgängig', run: r.undo })
    }
  }

  return (
    <div className="detail">
      <div className="detail-top">
        <Thumb src={articleImage(a, data)} name={a.name} size={72} />
        <div className="grow">
          <div className={`big-number ${s?.belowMin ? 'low' : ''}`}>{fmtAmount(total)}</div>
          <div className="muted small">
            {a.unit ?? 'Stück'} · Mindestbestand {fmtAmount(a.min_stock)}
            {s?.belowMin && <span className="pill low">zu wenig</span>}
          </div>
        </div>
        <div className="detail-actions">
          <button className="round" onClick={() => minus()} disabled={!total} aria-label="Einen verbrauchen"><Icon.minus /></button>
          <button className="round accent" onClick={() => onStockIn(a)} aria-label="Einlagern"><Icon.plus /></button>
        </div>
      </div>

      {s && s.entries.length > 0 ? (
        [...groups.entries()].map(([variant, entries]) => (
          <div key={variant} className="variant-group">
            {multi && (
              <div className="variant-head">
                {entryImage(entries[0], data) && <Thumb src={entryImage(entries[0], data)} name={variant || '?'} size={28} />}
                <b>{variant || 'Ohne Marke'}</b>
                <span className="muted small">{fmtAmount(entries.reduce((n, e) => n + e.amount, 0))} Stk</span>
              </div>
            )}
            <ul className="entries">
              {entries.map((e) => (
                <li key={e.id}>
                  <button className="entry-main" onClick={() => setEditEntry(e)}>
                    <span className={`mhd-dot ${mhdState(e.best_before)}`} />
                    <span>
                      <b>{fmtAmount(e.amount)}×</b> {data.locationById.get(e.location_id)?.name}
                      <span className="muted small"> · {mhdLabel(e.best_before)}</span>
                    </span>
                    <span className="edit-hint"><Icon.edit /></span>
                  </button>
                  <button className="icon-btn" onClick={() => minus(e)} aria-label="Einen aus dieser Packung verbrauchen"><Icon.minus /></button>
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p className="muted">Nichts im Bestand.</p>
      )}
      {s && s.entries.length > 0 && <p className="hint">Eintrag antippen = Menge, MHD, Ort oder Marke ändern.</p>}

      {onList ? (
        onList.origin === 'bald_leer' && !onList.carted_at ? (
          <div className="low-note">
            <span><b>Bald leer</b> – steht zum Nachkaufen auf der Liste. Wird beim nächsten Einlagern automatisch abgehakt.</span>
            <button className="link" onClick={() => (deleteShopping(onList), toast('Zurückgenommen', 'ok'))}>Zurücknehmen</button>
          </div>
        ) : (
          <button className="secondary" disabled>
            <Icon.cart /> {onList.carted_at ? 'Liegt schon im Warenkorb' : 'Steht schon auf der Einkaufsliste'}
          </button>
        )
      ) : (
        <div className="btn-row">
          {total > 0 && (
            <button
              className="secondary low-btn"
              onClick={async () => {
                await markRunningLow(a)
                vibrate()
                toast(`${a.name}: bald leer – steht auf der Einkaufsliste`, 'ok')
              }}
            >
              <Icon.clock /> Bald leer
            </button>
          )}
          <button
            className="secondary"
            onClick={async () => {
              await addShopping({ article: a })
              toast(`${a.name} steht auf der Einkaufsliste`, 'ok')
            }}
          >
            <Icon.cart /> Auf die Liste ({fmtAmount(needQty(a, total))})
          </button>
        </div>
      )}

      <div className="info-grid">
        <div><span>Kauf bei</span><b>{allSources(a).join(', ') || srcLabel(a.source)}</b></div>
        <a href={reweSearchUrl(a)} target="_blank" rel="noreferrer"><span>Rewe ↗</span><b>{a.rewe_price != null ? fmtEur(a.rewe_price) : 'suchen'}</b></a>
        <a href={a.amazon_asin ? `https://www.amazon.de/dp/${a.amazon_asin}` : amazonSearchUrl(a)} target="_blank" rel="noreferrer">
          <span>Amazon ↗</span>
          <b>
            {a.amazon_price != null ? fmtEur(a.amazon_price) : 'suchen'}
            {markup != null && <em className={markup <= 30 ? 'ok-text' : 'warn-text'}> {markup > 0 ? '+' : ''}{markup} %</em>}
          </b>
        </a>
      </div>
      <ArticleOffers a={a} />

      {(a.rewe_product || a.amazon_product || a.note) && (
        <div className="notes muted small">
          {a.rewe_product && <div>Rewe: {a.rewe_product}</div>}
          {a.amazon_product && <div>Amazon: {a.amazon_product}</div>}
          {a.note && <div>{a.note}</div>}
        </div>
      )}

      <button className="link-row" onClick={() => setEdit(!edit)}>
        <span><Icon.edit /> Bearbeiten</span> <span className={`chev ${edit ? 'open' : ''}`}><Icon.chevron /></span>
      </button>
      {edit && <Settings article={a} data={data} onDeleted={onClose} />}

      <EntrySheet article={a} entry={editEntry} data={data} onClose={() => setEditEntry(null)} />
    </div>
  )
}

function EntrySheet({ article, entry, data, onClose }: { article: Article; entry: StockEntry | null; data: Data; onClose: () => void }) {
  return (
    <Sheet open={!!entry} onClose={onClose} title="Packung bearbeiten">
      {entry && <EntryForm key={entry.id} article={article} entry={entry} data={data} onDone={onClose} />}
    </Sheet>
  )
}

function EntryForm({ article, entry, data, onDone }: { article: Article; entry: StockEntry; data: Data; onDone: () => void }) {
  const toast = useToast()
  const [amount, setAmount] = useState(entry.amount)
  const [mhdText, setMhdText] = useState(entry.best_before ? fmtDate(entry.best_before) : '')
  const [loc, setLoc] = useState(entry.location_id)
  const [variant, setVariant] = useState(entry.variant ?? entryVariant(entry, data) ?? '')
  const mhd = mhdText.trim() ? parseMhd(mhdText) : null
  const bad = !!mhdText.trim() && !mhd

  async function save() {
    await updateEntry(article, entry, { amount, best_before: mhd, location_id: loc, variant: variant.trim() || null })
    toast(amount <= 0 ? 'Packung entfernt' : 'Gespeichert', 'ok')
    onDone()
  }

  return (
    <div className="form">
      <div className="field inline">
        <span className="field-label">Menge</span>
        <Stepper value={amount} onChange={setAmount} min={0} />
      </div>
      <label className="field">
        <span className="field-label">MHD (TT.MM.JJ, leer = ohne)</span>
        <input inputMode="numeric" value={mhdText} onChange={(e) => setMhdText(e.target.value)} />
        {bad && <span className="hint warn-text">Datum nicht erkannt</span>}
      </label>
      <label className="field">
        <span className="field-label">Marke / Sorte</span>
        <input value={variant} onChange={(e) => setVariant(e.target.value)} />
      </label>
      <div className="field">
        <span className="field-label">Lagerort (umräumen)</span>
        <div className="seg">
          {data.locations.map((l) => (
            <button key={l.id} type="button" className={l.id === loc ? 'on' : ''} onClick={() => setLoc(l.id)}>{l.name}</button>
          ))}
        </div>
      </div>
      <div className="btn-row">
        <button className="secondary danger" onClick={async () => { await updateEntry(article, entry, { amount: 0 }); toast('Packung entfernt', 'ok'); onDone() }}>
          <Icon.trash /> Entfernen
        </button>
        <button className="primary" onClick={save} disabled={bad}>Speichern</button>
      </div>
    </div>
  )
}

function Settings({ article: a, data, onDeleted }: { article: Article; data: Data; onDeleted: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    name: a.name,
    unit: a.unit ?? '',
    category: a.category ?? '',
    asin: a.amazon_asin ?? '',
    amazon_product: a.amazon_product ?? '',
    rewe_product: a.rewe_product ?? '',
    amazon_price: a.amazon_price != null ? String(a.amazon_price).replace('.', ',') : '',
    amazon_content: a.amazon_content ?? '',
    rewe_price: a.rewe_price != null ? String(a.rewe_price).replace('.', ',') : '',
    note: a.note ?? '',
    aliases: (a.aliases ?? []).join(', '),
  })
  const set = (patch: Partial<Article>) => updateArticle(a.id, patch)
  const txt = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const price = (s: string) => (s.trim() ? Number(s.replace(',', '.')) || null : null)
  const barcodes = data.barcodes.filter((b) => b.article_id === a.id)

  function commit() {
    const asin = extractAsin(f.asin) ?? (f.asin.trim() ? f.asin.trim().toUpperCase() : null)
    const patch: Partial<Article> = {
      name: f.name.trim() || a.name,
      unit: f.unit.trim() || null,
      category: f.category.trim() || null,
      amazon_asin: asin,
      amazon_product: f.amazon_product.trim() || null,
      rewe_product: f.rewe_product.trim() || null,
      amazon_price: price(f.amazon_price),
      amazon_content: f.amazon_content.trim() || null,
      rewe_price: price(f.rewe_price),
      note: f.note.trim() || null,
      aliases: f.aliases.split(',').map((x) => x.trim()).filter(Boolean),
    }
    const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(a[k as keyof Article] ?? null)))
    if (Object.keys(changed).length) {
      set(changed)
      if (asin !== f.asin) setF({ ...f, asin: asin ?? '' })
      toast('Gespeichert', 'ok')
    }
  }

  return (
    <div className="form compact" onBlur={commit}>
      <label className="field">
        <span className="field-label">Name</span>
        <input {...txt('name')} />
      </label>
      <div className="two-col">
        <label className="field"><span className="field-label">Einheit</span><input {...txt('unit')} /></label>
        <label className="field">
          <span className="field-label">Kategorie</span>
          <input {...txt('category')} list="cats-edit" />
          <datalist id="cats-edit">{categories(data).map((c) => <option key={c} value={c} />)}</datalist>
        </label>
      </div>
      <div className="field inline">
        <span className="field-label">Mindestbestand</span>
        <Stepper value={a.min_stock} onChange={(v) => set({ min_stock: v })} />
      </div>
      <div className="field inline">
        <span className="field-label">Stück pro Packung</span>
        <Stepper value={a.pack_size ?? 1} onChange={(v) => set({ pack_size: Math.max(1, v) })} min={1} />
      </div>
      <span className="hint">Fällt der Bestand unter den Mindestbestand, kommt genau die fehlende Menge auf die Einkaufsliste (z. B. Mindestbestand 3, da 1 → 2 kaufen).</span>
      <div className="field">
        <span className="field-label">Kauf bei</span>
        <SourcePicker value={{ source: a.source ?? 'Egal', alt: (a.alt_sources ?? []) as Source[] }} onChange={(v) => set({ source: v.source, alt_sources: v.alt })} />
      </div>
      <div className="field">
        <span className="field-label">Standard-Lagerort</span>
        <div className="seg">
          {data.locations.map((l) => (
            <button key={l.id} className={a.default_location_id === l.id ? 'on' : ''} onClick={() => set({ default_location_id: l.id })}>{l.name}</button>
          ))}
        </div>
      </div>
      <label className="field">
        <span className="field-label">Amazon: ASIN oder Produkt-Link einfügen</span>
        <input {...txt('asin')} placeholder="B07XYZ1234 oder https://amazon.de/…/dp/…" />
        <span className="hint">
          <a href={amazonSearchUrl(a)} target="_blank" rel="noreferrer">Bei Amazon suchen</a> → Produkt öffnen → Link aus der Adresszeile kopieren → hier einfügen.
          (Kurz-Links „amzn.eu/…“ enthalten die ASIN leider nicht.)
        </span>
      </label>
      <div className="two-col">
        <label className="field"><span className="field-label">Preis Amazon €</span><input inputMode="decimal" {...txt('amazon_price')} /></label>
        <label className="field"><span className="field-label">Preis Rewe €</span><input inputMode="decimal" {...txt('rewe_price')} /></label>
      </div>
      <label className="field"><span className="field-label">Rewe-Produkt (für die Suche)</span><input {...txt('rewe_product')} /></label>
      <label className="field"><span className="field-label">Amazon-Produkt (für die Suche)</span><input {...txt('amazon_product')} /></label>
      <label className="field"><span className="field-label">Amazon-Packungsinhalt (für den Preisvergleich)</span><input {...txt('amazon_content')} placeholder="z. B. 24x150 Blatt, 6x500 g" /></label>
      <label className="field">
        <span className="field-label">Andere Namen (für Sprachbefehle, mit Komma)</span>
        <input {...txt('aliases')} placeholder="z. B. Nuggets, Chicken" />
      </label>
      <label className="field"><span className="field-label">Notiz</span><input {...txt('note')} /></label>

      <div className="field">
        <span className="field-label">Bild</span>
        <div className="chips">
          {['🍗', '🍟', '🍝', '🥩', '🧀', '🥛', '🥚', '🥫', '🧂', '🌶️', '🧅', '🥬', '🍕', '🌭', '🍚', '🥤', '🍫', '🧊', '🛒'].map((e) => (
            <button key={e} className={`chip emoji-chip ${a.image_url === 'emoji:' + e ? 'on' : ''}`} onClick={() => set({ image_url: 'emoji:' + e })}>{e}</button>
          ))}
        </div>
        {a.image_url && (
          <button className="link" onClick={() => set({ image_url: null })}>Automatisch (Produktfoto vom Barcode bzw. passendes Symbol)</button>
        )}
      </div>

      {barcodes.length > 0 && (
        <div className="field">
          <span className="field-label">Bekannte Barcodes ({barcodes.length})</span>
          <ul className="entries">
            {barcodes.map((b) => (
              <li key={b.ean}>
                <Thumb src={b.off_image_url} name={b.off_brand ?? '#'} size={28} />
                <span className="entry-main static">
                  {[b.off_brand, b.off_name].filter(Boolean).join(' – ') || 'Unbekannt'}
                  <span className="muted small mono"> {b.ean}</span>
                </span>
                <button className="icon-btn" aria-label="Barcode entfernen" onClick={() => removeBarcode(b.ean)}><Icon.trash /></button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        className="secondary danger"
        onClick={() => {
          if (!confirm(`„${a.name}“ aus dem Katalog löschen? Bestand und Rezepte damit werden ausgeblendet.`)) return
          set({ active: false })
          toast(`${a.name} gelöscht`, 'ok')
          onDeleted()
        }}
      >
        <Icon.trash /> Artikel löschen
      </button>
    </div>
  )
}

function ArticleOffers({ a }: { a: Article }) {
  const offers = useOffers()
  const week = offers ? offersFor(a, offers) : []
  const [cmp, setCmp] = useState(false)
  return (
    <div className="article-offers">
      {week.length > 0 && !cmp && (
        <>
          <h4><Icon.tag /> Im Angebot</h4>
          <ul className="rows card-list">{week.slice(0, 4).map((o, i) => <OfferCard key={o.id ?? i} o={o} article={a} />)}</ul>
        </>
      )}
      {cmp ? <PriceCompare a={a} week={week} /> : <button className="secondary wide" onClick={() => setCmp(true)}><Icon.tag /> Wo ist es am günstigsten?</button>}
    </div>
  )
}

/** Preisvergleich: dm live, alle Wochenangebote, eigene Preise, Amazon – nach Preis je Einheit sortiert. */
function PriceCompare({ a, week }: { a: Article; week: Offer[] }) {
  const toast = useToast()
  const [live, setLive] = useState<Offer[] | null>(null)
  const [notes, setNotes] = useState<PriceNote[]>([])
  const [err, setErr] = useState<string | null>(null)
  const initial = (a.amazon_product || a.name).split(/[,(/]/)[0].trim().slice(0, 40)
  const [q, setQ] = useState(initial)
  const [asked, setAsked] = useState(initial)
  const [add, setAdd] = useState(false)

  async function run(query = q) {
    setAsked(query)
    setLive(null)
    setErr(null)
    try {
      const [res, n] = await Promise.all([searchOffers(query), loadNotes(a.id).catch(() => [] as PriceNote[])])
      setLive(res.results)
      setNotes(n)
    } catch (e) {
      setErr((e as Error).message)
      setLive([])
    }
  }
  useEffect(() => { run() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const rows: PriceRow[] = []
  const seen = new Set<string>()
  const push = (r: PriceRow) => {
    const k = `${r.store}|${r.title}|${r.price}`
    if (!seen.has(k)) { seen.add(k); rows.push(r) }
  }
  const tagOf = (o: Offer) => (o.kind === 'preis' ? 'Normalpreis' : o.valid_to ? `Angebot bis ${new Date(o.valid_to + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short' })}` : 'Angebot') + (o.source === 'pdf' ? ' · KI' : '')
  // eigene Preise/Angebote des Artikels nur, solange nach dem Artikel selbst gesucht wird
  const own = asked === initial
  // "feuchtes Toilettenpapier", "Pommes-Gewürz" usw. aussortieren, wenn nicht danach gesucht wurde
  const wanted = own ? `${asked} ${a.name} ${(a.aliases ?? []).join(' ')}` : asked
  for (const o of [...(own ? week : []), ...(live ?? [])]) {
    if (o.price == null || isFuture(o) || variantClash(wanted, o.title)) continue
    push({ store: o.store, title: o.title, price: o.price, tag: tagOf(o), url: o.url, content: o.unit, base: o.base_price })
  }
  if (own) for (const n of notes) push({ store: n.store, title: n.title || a.name, price: n.price, tag: `selbst notiert ${new Date(n.noted_at).toLocaleDateString('de-DE')}`, content: n.content, noteId: n.id })
  if (own && a.amazon_price != null) push({ store: 'Amazon', title: a.amazon_product || a.name, price: a.amazon_price, tag: 'dein Amazon-Preis', content: a.amazon_content ?? a.unit, url: a.amazon_asin ? `https://www.amazon.de/dp/${a.amazon_asin}` : amazonSearchUrl(a) })
  if (own && a.rewe_price != null) push({ store: 'Rewe', title: a.rewe_product || a.name, price: a.rewe_price, tag: 'dein Rewe-Preis', content: a.unit, url: reweSearchUrl(a) })
  const { list, label } = compare(rows)
  const best = list.find((r) => r.unit != null)
  const amz = list.find((r) => r.store === 'Amazon')
  const amzDiff = amz?.unit != null && best?.unit != null && amz !== best ? Math.round((amz.unit / best.unit - 1) * 100) : null

  return (
    <div className="price-compare">
      <h4><Icon.tag /> Preisvergleich {label && <span className="muted small">je {label}</span>}</h4>
      <form className="search" onSubmit={(e) => { e.preventDefault(); run() }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Suchbegriff" />
        <button className="icon-btn" aria-label="Neu suchen"><Icon.search /></button>
      </form>
      {live == null && <p className="muted small">Frage dm und die Wochenangebote …</p>}
      {err && <p className="error small">{err}</p>}
      {own && amz && (
        <p className={`small ${amzDiff == null || amzDiff <= 10 ? 'ok-text' : 'warn-text'}`}>
          {amz === best ? 'Amazon ist gerade am günstigsten.' : amzDiff != null ? `Amazon ist ${amzDiff} % teurer als das Günstigste (${best!.store}).` : 'Für Amazon fehlt der Packungsinhalt (unten eintragen), sonst kann ich nicht je Einheit vergleichen.'}
        </p>
      )}
      {own && !amz && <p className="muted small">Amazon-Preis fehlt noch: <a href={amazonSearchUrl(a)} target="_blank" rel="noreferrer">bei Amazon nachsehen</a> und unten mit „Preis notieren“ eintragen.</p>}
      {live != null && (
        <ul className="rows compare-list">
          {list.slice(0, 25).map((r, i) => (
            <li key={i} className={r === best ? 'best' : ''}>
              <span className={`pill store-${normalize(r.store)}`}>{r.store}</span>
              <span className="grow compare-text">
                <span className="small">{r.title}</span>
                <span className="muted small">{r.tag}{r.content && !r.title.includes(r.content) ? ` · ${r.content}` : ''}</span>
              </span>
              <span className="compare-price">
                <b>{fmtEur(r.price)}</b>
                <span className="small">{unitText(r) || '–'}</span>
              </span>
              {r.noteId ? (
                <button className="icon-btn" aria-label="Notiz löschen" onClick={async () => { await deleteNote(r.noteId!); setNotes(notes.filter((x) => x.id !== r.noteId)) }}><Icon.trash /></button>
              ) : r.url ? <a className="icon-btn" href={r.url} target="_blank" rel="noreferrer" aria-label="Ansehen">↗</a> : <span className="icon-btn" />}
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">Normalpreise zeigt nur dm offen. Lidl, Aldi, Kaufland &amp; Co. veröffentlichen nur ihre Angebote – Preise, die du im Laden oder bei Amazon siehst, kannst du hier notieren.</p>
      {add ? (
        <NoteForm
          a={a}
          onDone={async (saved) => {
            setAdd(false)
            if (saved) {
              toast('Preis gemerkt', 'ok')
              setNotes(await loadNotes(a.id).catch(() => notes))
            }
          }}
        />
      ) : <button className="secondary wide" onClick={() => setAdd(true)}><Icon.plus /> Preis notieren</button>}
    </div>
  )
}

function NoteForm({ a, onDone }: { a: Article; onDone: (saved: boolean) => void }) {
  const [store, setStore] = useState<string>('Amazon')
  const [price, setPrice] = useState('')
  const [content, setContent] = useState(store === 'Amazon' ? a.amazon_content ?? '' : '')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const p = Number(price.replace(',', '.'))
  async function save() {
    setBusy(true)
    setErr(null)
    try {
      if (store === 'Amazon') {
        // Amazon-Preis gehört zum Artikel (wird auch für die Einkaufsliste genutzt)
        await updateArticle(a.id, { amazon_price: p, amazon_content: content.trim() || null, ...(title.trim() ? { amazon_product: title.trim() } : {}) })
      } else {
        await addNote({ article_id: a.id, store, price: p, content: content.trim() || null, title: title.trim() || null })
      }
      onDone(true)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="form compact note-form">
      <div className="seg stores">
        {SOURCES.filter((s) => s !== 'Egal' && s !== 'Vor Ort').map((s) => (
          <button key={s} type="button" className={store === s ? 'on' : ''} onClick={() => { setStore(s); if (s === 'Amazon') setContent(a.amazon_content ?? '') }}>{s}</button>
        ))}
      </div>
      <div className="two-col">
        <label className="field"><span className="field-label">Preis €</span><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="z. B. 9,99" /></label>
        <label className="field"><span className="field-label">Inhalt</span><input value={content} onChange={(e) => setContent(e.target.value)} placeholder="24x150 Blatt, 500 g …" /></label>
      </div>
      <label className="field"><span className="field-label">Produkt (optional)</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Marke / Eigenmarke" /></label>
      {err && <p className="error small">{err}</p>}
      <div className="btn-row">
        <button className="secondary" onClick={() => onDone(false)}>Abbrechen</button>
        <button className="primary" disabled={busy || !(p > 0)} onClick={save}>{busy ? 'Speichere …' : 'Merken'}</button>
      </div>
    </div>
  )
}
