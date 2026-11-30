import { SOURCES, srcLabel, type Source } from '../db'

export type SourcePick = { source: Source; alt: Source[] }

/** Alle Läden eines Artikels (Hauptladen zuerst). */
export const allSources = (a: { source: Source | null; alt_sources?: string[] | null }) =>
  [a.source, ...((a.alt_sources ?? []) as Source[])].filter((s): s is Source => !!s && s !== 'Egal')

/**
 * "Kauf bei" mit Mehrfachauswahl: antippen = an/aus. Der zuerst gewählte Laden ist der Hauptladen
 * (danach sortiert die Einkaufsliste). "Egal wo" setzt alles zurück.
 */
export function SourcePicker({ value, onChange }: { value: SourcePick; onChange: (v: SourcePick) => void }) {
  const chosen = value.source === 'Egal' ? [] : [value.source, ...value.alt]
  function toggle(s: Source) {
    if (s === 'Egal') return onChange({ source: 'Egal', alt: [] })
    const next = chosen.includes(s) ? chosen.filter((x) => x !== s) : [...chosen, s]
    onChange(next.length ? { source: next[0], alt: next.slice(1) } : { source: 'Egal', alt: [] })
  }
  return (
    <>
      <div className="seg stores">
        {SOURCES.map((s) => {
          const on = s === 'Egal' ? chosen.length === 0 : chosen.includes(s)
          return (
            <button key={s} type="button" className={on ? 'on' : ''} onClick={() => toggle(s)}>
              {chosen[0] === s && chosen.length > 1 ? '★ ' : ''}{srcLabel(s)}
            </button>
          )
        })}
      </div>
      <span className="hint">Mehrere möglich. {chosen.length > 1 ? `★ ${chosen[0]} ist der Hauptladen – danach sortiert die Einkaufsliste.` : 'Der erste gewählte Laden ist der Hauptladen für die Einkaufsliste.'}</span>
    </>
  )
}
