import type { Scheme } from '@/types';
import { loadCatalogue } from './catalogue';

/**
 * Source-grounded retrieval (the "RAG" layer of the PDF) running fully in the browser.
 * Every scheme is split into passages (description, benefits, beneficiaries, each verified
 * source-evidence statement, document guidance). Passages are ranked with BM25 and every hit
 * carries its citation, issuing authority and last-verified date, so answers are traceable.
 */
export interface Passage {
  schemeId: string;
  schemeCode: string;
  schemeName: string;
  kind: string;
  text: string;
  sourceUrl: string;
  authority?: string;
  citation?: string;
  verifiedAt?: string;
}

export interface Hit extends Passage {
  score: number;
}

const STOP = new Set('a an the of for to and or in on at is are am i me my we you your it this that with by be can do does what which who how get any from as under about need needs want'.split(' '));

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9ऀ-ॿ]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (/^[a-z]+$/.test(w) ? w.replace(/(ing|es|s)$/, '') : w));
}

let index: { passages: Passage[]; tf: Array<Map<string, number>>; len: number[]; df: Map<string, number>; avg: number } | null = null;

async function build() {
  if (index) return index;
  const schemes = await loadCatalogue();
  const passages: Passage[] = [];
  const add = (s: Scheme, kind: string, text: string | undefined, extra: Partial<Passage> = {}) => {
    if (!text) return;
    passages.push({
      schemeId: s.id, schemeCode: s.scheme_code, schemeName: s.name, kind, text,
      sourceUrl: s.source_url || s.official_url, verifiedAt: s.last_verified_at, ...extra,
    });
  };
  for (const s of schemes) {
    const head = `${s.name} ${s.short_title || ''} ${s.scheme_code}`;
    add(s, 'overview', `${head}. ${s.description}`);
    add(s, 'benefits', `${head}. ${s.benefits}`);
    add(s, 'beneficiaries', `${head}. Target beneficiaries: ${Array.isArray(s.target_beneficiaries) ? s.target_beneficiaries.join('; ') : s.target_beneficiaries}. Category ${s.category.replace(/_/g, ' ')}. ${s.ministry}.`);
    for (const e of s.source_evidence || []) {
      add(s, e.claim.replace(/_/g, ' '), `${head}. ${e.statement}`, { sourceUrl: e.source_url, authority: e.issuing_authority, citation: e.citation, verifiedAt: e.verified_at || s.last_verified_at });
    }
    for (const d of s.required_documents || []) {
      add(s, 'document', `${head}. Document ${d.title}: ${d.description} ${d.guidance || ''}`, { sourceUrl: d.source_url || s.source_url });
    }
  }
  const tf = passages.map((p) => {
    const m = new Map<string, number>();
    tokenize(p.text).forEach((t) => m.set(t, (m.get(t) || 0) + 1));
    return m;
  });
  const len = tf.map((m) => Array.from(m.values()).reduce((a, b) => a + b, 0));
  const df = new Map<string, number>();
  tf.forEach((m) => m.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
  index = { passages, tf, len, df, avg: len.reduce((a, b) => a + b, 0) / len.length };
  return index;
}

/** BM25 ranking. Returns the best passage per scheme so results are diverse. */
export async function retrieve(query: string, k = 3): Promise<Hit[]> {
  const ix = await build();
  const q = tokenize(query);
  if (!q.length) return [];
  const N = ix.passages.length;
  const k1 = 1.4;
  const b = 0.75;
  const scored: Hit[] = [];
  ix.passages.forEach((p, i) => {
    let score = 0;
    for (const t of q) {
      const f = ix.tf[i].get(t);
      if (!f) continue;
      const n = ix.df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * ix.len[i]) / ix.avg)));
    }
    if (score > 0) scored.push({ ...p, score });
  });
  scored.sort((a, b2) => b2.score - a.score);
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const h of scored) {
    if (seen.has(h.schemeId)) continue;
    seen.add(h.schemeId);
    out.push(h);
    if (out.length >= k) break;
  }
  return out;
}
