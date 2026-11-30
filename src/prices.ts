// Preisvergleich: Packungsinhalt erkennen und Preis je Einheit ausrechnen

export type Dim = 'kg' | 'l' | 'blatt' | 'stk' | 'rolle' | 'wl'
export type Qty = { amount: number; dim: Dim }

const DIM_LABEL: Record<Dim, string> = { kg: 'kg', l: 'l', blatt: '100 Blatt', stk: 'Stück', rolle: 'Rolle', wl: 'Waschladung' }
const PER: Record<Dim, number> = { kg: 1, l: 1, blatt: 100, stk: 1, rolle: 1, wl: 1 }

function unitOf(u: string): { dim: Dim; f: number } | null {
  u = u.toLowerCase().replace(/\.$/, '')
  if (u === 'kg') return { dim: 'kg', f: 1 }
  if (u === 'g' || u === 'gr') return { dim: 'kg', f: 0.001 }
  if (u === 'l' || u === 'ltr' || u === 'liter') return { dim: 'l', f: 1 }
  if (u === 'ml') return { dim: 'l', f: 0.001 }
  if (u === 'cl') return { dim: 'l', f: 0.01 }
  if (u.startsWith('bl')) return { dim: 'blatt', f: 1 }
  if (u.startsWith('roll')) return { dim: 'rolle', f: 1 }
  if (u === 'wl' || u.startsWith('wasch')) return { dim: 'wl', f: 1 }
  if (u === 'st' || u === 'stk' || u === 'stück' || u === 'stueck' || u === 'tabs' || u === 'beutel') return { dim: 'stk', f: 1 }
  return null
}

const n = (s: string) => Number(s.replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2').replace(',', '.'))
const U = '(kg|g|gr|l|ltr|liter|ml|cl|blatt|bl|rollen|rolle|wl|waschladungen|st|stk|stück|tabs|beutel)\\b\\.?'

/** Packungsinhalt aus Titel/Packungsangabe lesen, z. B. "(8x220 Blatt)" -> 1760 Blatt, "500 g" -> 0,5 kg. */
export function parseQty(text: string | null | undefined): Qty | null {
  if (!text) return null
  const t = text.toLowerCase()
  // 8x220 Blatt, 6 x 1,5 l
  const multi = t.match(new RegExp(`(\\d+)\\s*[x×]\\s*(\\d+(?:[.,]\\d+)?)\\s*${U}`))
  if (multi) {
    const u = unitOf(multi[3])
    if (u) return { amount: n(multi[1]) * n(multi[2]) * u.f, dim: u.dim }
  }
  // Einzelangaben: Gewicht/Volumen/Blatt bevorzugt vor Stück
  const all = [...t.matchAll(new RegExp(`(\\d{1,3}(?:\\.\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*-?\\s*${U}`, 'g'))]
    .map((m) => ({ v: n(m[1]), u: unitOf(m[2]) }))
    .filter((x) => x.u && x.v > 0) as { v: number; u: { dim: Dim; f: number } }[]
  const rank: Dim[] = ['blatt', 'kg', 'l', 'wl', 'rolle', 'stk']
  for (const d of rank) {
    const hit = all.find((x) => x.u.dim === d)
    if (hit) return { amount: hit.v * hit.u.f, dim: d }
  }
  return null
}

/** Grundpreis-Text auswerten: "0,15 € je 100 Bl", "1 kg = 5,98", "(pro Stück = 0.04)". Ergebnis: € je Basiseinheit. */
function parseBase(text: string | null | undefined): { per: number; dim: Dim } | null {
  if (!text) return null
  const t = text.toLowerCase()
  let m = t.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*€?\\s*(?:je|pro|/)\\s*(\\d+(?:[.,]\\d+)?)?\\s*${U}`))
  if (m) {
    const u = unitOf(m[3])
    if (u) return { per: n(m[1]) / ((m[2] ? n(m[2]) : 1) * u.f), dim: u.dim }
  }
  m = t.match(new RegExp(`(?:(\\d+(?:[.,]\\d+)?)\\s*)?${U}\\s*=\\s*(\\d+(?:[.,]\\d+)?)`))
  if (m) {
    const u = unitOf(m[2])
    if (u) return { per: n(m[3]) / ((m[1] ? n(m[1]) : 1) * u.f), dim: u.dim }
  }
  m = t.match(/pro\s*(stück|stk)\s*=\s*(\d+(?:[.,]\d+)?)/)
  if (m) return { per: n(m[2]), dim: 'stk' }
  return null
}

export type PriceRow = {
  store: string
  title: string
  price: number
  tag: string // "Angebot bis Sa", "Normalpreis", "eigener Preis" …
  url?: string | null
  content?: string | null
  base?: string | null
  noteId?: number
}
export type Compared = PriceRow & { unit: number | null; dim: Dim | null }

export function compare(rows: PriceRow[]): { dim: Dim | null; label: string; list: Compared[] } {
  const withUnit: Compared[] = rows.map((r) => {
    const q = parseQty(r.content) ?? parseQty(r.title)
    if (q && q.amount > 0) return { ...r, unit: r.price / q.amount, dim: q.dim }
    const b = parseBase(r.base)
    if (b) return { ...r, unit: b.per, dim: b.dim }
    return { ...r, unit: null, dim: null }
  })
  // häufigste Einheit gewinnt (Toilettenpapier: Blatt, Nudeln: kg)
  const count = new Map<Dim, number>()
  for (const r of withUnit) if (r.dim) count.set(r.dim, (count.get(r.dim) ?? 0) + 1)
  const dim = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  const comparable = withUnit.filter((r) => r.dim === dim && r.unit != null).sort((a, b) => a.unit! - b.unit!)
  const rest = withUnit.filter((r) => !comparable.includes(r)).sort((a, b) => a.price - b.price)
  return { dim, label: dim ? DIM_LABEL[dim] : '', list: [...comparable, ...rest] }
}

export const unitText = (r: Compared) => (r.unit != null && r.dim ? `${(r.unit * PER[r.dim]).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: r.unit * PER[r.dim] < 0.1 ? 3 : 2 })} / ${DIM_LABEL[r.dim]}` : '')

