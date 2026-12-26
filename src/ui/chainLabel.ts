import type { Chain, Entry } from '../types';
import { TYPE_LABEL } from '../types';

/** "Question → Photo → Voice" from the entries' types, in order. Never an invented name. */
export function typeFlow(chain: Chain, entries: Map<string, Entry>, max = 5): string {
  const types = chain.entryIds.map((id) => entries.get(id)).filter(Boolean).map((e) => TYPE_LABEL[e!.type]);
  const shown = types.slice(0, max).join(' → ');
  return types.length > max ? `${shown} → …` : shown;
}

/** "Voice · Photo · Video" (distinct types, in order of first appearance) */
export function typeSet(chain: Chain, entries: Map<string, Entry>): string {
  const seen: string[] = [];
  for (const id of chain.entryIds) {
    const e = entries.get(id);
    if (e && !seen.includes(TYPE_LABEL[e.type])) seen.push(TYPE_LABEL[e.type]);
  }
  return seen.join(' · ');
}
