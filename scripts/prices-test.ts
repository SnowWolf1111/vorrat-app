// Schnelltest für die Preis-je-Einheit-Erkennung:  npx -y deno run scripts/prices-test.ts
import { compare, parseQty, unitText } from '../src/prices.ts'

const cases = [
  'Sanft&Sicher Toilettenpapier Recycling 3-lagig (8x220 Blatt), 8 St',
  'Zewa Toilettenpapier Smart 3-lagig (8x300 Blatt), 8 St',
  '1.760 Bl (0,15 € je 100 Bl)',
  'Rigatoni 500 g',
  'Cola 6 x 1,5 l',
  'je 42-St.-Packg.',
  '24x150 Blatt',
]
for (const c of cases) console.log(c, '->', parseQty(c))
const r = compare([
  { store: 'dm', title: 'Sanft&Sicher Toilettenpapier Recycling 3-lagig (8x220 Blatt), 8 St', price: 2.65, tag: 'Normalpreis' },
  { store: 'dm', title: 'Zewa Toilettenpapier Smart 3-lagig (8x300 Blatt), 8 St', price: 6.95, tag: 'Normalpreis' },
  { store: 'Amazon', title: 'Toilettenpapier', content: '24x150 Blatt', price: 9.99, tag: 'Amazon' },
  { store: 'Kaufland', title: 'HAKLE Feuchtes Toilettenpapier', base: '(pro Stück = 0.04)', price: 1.29, tag: 'Angebot' },
])
console.log(r.label)
for (const x of r.list) console.log(x.store, x.price, unitText(x))
