import type { Outfit, Slot } from '../types';
export interface Item { name: string; category: 'Suits' | 'Jackets' | 'Shirts' | 'Trousers' | 'Accessories'; parts: Outfit }
const suit = (name: string, c: string, tie: string): Item => ({ name, category: 'Suits', parts: { jacket: c, vest: c, trousers: c, shirt: '#f1f2ee', tie, cuffs: '#ffffff' } });
const one = (category: Item['category'], name: string, slot: Slot, color: string): Item => ({ category, name, parts: { [slot]: color } });
export const CATALOG: Item[] = [
  suit('Navy three-piece', '#24365c', '#8c2f39'), suit('Charcoal three-piece', '#3d4046', '#c4a24a'),
  one('Jackets', 'Camel blazer', 'jacket', '#a97e4f'), one('Jackets', 'Forest jacket', 'jacket', '#2f4a3a'),
  one('Shirts', 'White shirt', 'shirt', '#f1f2ee'), one('Shirts', 'Blue shirt', 'shirt', '#a9c4e2'),
  one('Trousers', 'Stone trousers', 'trousers', '#b4ab98'), one('Trousers', 'Black trousers', 'trousers', '#202124'),
  one('Accessories', 'Burgundy tie', 'tie', '#7a2233'), one('Accessories', 'White cuffs', 'cuffs', '#ffffff'),
];
