import { supabase } from './supabase'

// ---------- eigene Preisnotizen (online in Supabase) ----------
export type PriceNote = { id: number; article_id: number; store: string; title: string | null; price: number; content: string | null; noted_at: string }

export async function loadNotes(articleId: number): Promise<PriceNote[]> {
  const { data, error } = await supabase.from('price_notes').select('*').eq('article_id', articleId).order('noted_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []).map((x) => ({ ...x, price: Number(x.price) }))
}
export async function addNote(n: Omit<PriceNote, 'id' | 'noted_at'>) {
  const { error } = await supabase.from('price_notes').insert(n)
  if (error) throw new Error(error.message)
}
export async function deleteNote(id: number) {
  const { error } = await supabase.from('price_notes').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
