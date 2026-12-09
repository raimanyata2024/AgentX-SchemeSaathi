import React, { useEffect, useState } from 'react';
import { CheckCircle2, Gauge, XCircle } from 'lucide-react';
import { Card, CardContent } from '@/components/common/Card';
import { Spinner } from '@/components/common/Spinner';
import { loadCatalogue } from '@/services/demo/catalogue';
import { evaluateScheme } from '@/services/demo/engine';
import { detectLanguage } from '@/services/demo/agent';
import { retrieve } from '@/services/demo/retrieval';

/** Runs the PDF's evaluation targets live, in the browser, on a curated test set. */
interface ECase { id: string; scheme: string; over: Record<string, unknown>; expect: string }
const E = (scheme: string, over: Record<string, unknown>, expect: string): ECase => ({ id: `${scheme} ${JSON.stringify(over)}`, scheme, over, expect });
const CASES: ECase[] = [
  E('pm-kisan', { is_landholding_farmer: true, is_institutional_landholder: false, is_income_tax_payer: false }, 'eligible'),
  E('pm-kisan', { is_landholding_farmer: true, is_institutional_landholder: false, is_income_tax_payer: true }, 'not_eligible'),
  E('pm-kisan', {}, 'insufficient_information'),
  E('kcc', { age: 30, is_farmer: true }, 'eligible'),
  E('kcc', { age: 16, is_farmer: true }, 'not_eligible'),
  E('kcc', { is_farmer: true }, 'potentially_eligible'),
  E('ssy', { gender: 'female', age: 8 }, 'eligible'),
  E('ssy', { gender: 'female', age: 12 }, 'not_eligible'),
  E('ssy', { gender: 'male', age: 5 }, 'not_eligible'),
  E('nmms', { is_student: true, annual_income: 300000 }, 'eligible'),
  E('nmms', { is_student: true, annual_income: 400000 }, 'not_eligible'),
  E('pmay-g', { is_rural: true, has_pucca_house: false }, 'eligible'),
  E('pmay-g', { is_rural: true, has_pucca_house: true }, 'not_eligible'),
  E('pm-vishwakarma', { age: 25, is_artisan: true }, 'eligible'),
  E('pm-vishwakarma', { age: 25, is_artisan: false }, 'not_eligible'),
  E('pm-kmy', { age: 30, is_landholding_farmer: true, land_size_hectares: 1.5, is_income_tax_payer: false }, 'eligible'),
  E('pm-kmy', { age: 45, is_landholding_farmer: true, land_size_hectares: 1.5, is_income_tax_payer: false }, 'not_eligible'),
  E('mgnrega', { age: 30, is_rural: true }, 'eligible'),
  E('mgnrega', { age: 17, is_rural: true }, 'not_eligible'),
  E('pm-svanidhi', { is_street_vendor: true, has_vending_certificate_or_lor: true }, 'potentially_eligible'),
  E('apy', { age: 30, is_income_tax_payer: false }, 'potentially_eligible'),
];
const QUERIES: Array<[string, string]> = [
  ['income support for farmers every year', 'pm-kisan'],
  ['crop insurance against natural calamity', 'pmfby'],
  ['monthly pension for small and marginal farmers', 'pm-kmy'],
  ['working capital loan for street vendors', 'pm-svanidhi'],
  ['savings account for girl child', 'ssy'],
  ['health insurance cover hospitalisation', 'ab-pmjay'],
  ['house for rural families without pucca house', 'pmay-g'],
  ['guaranteed 100 days wage employment', 'mgnrega'],
  ['collateral free loan for micro enterprises', 'pmmy'],
  ['scholarship for meritorious students', 'nmms'],
  ['zero balance bank account', 'pmjdy'],
  ['skill training certification for youth', 'pmkvy'],
  ['toolkit and credit for traditional artisans', 'pm-vishwakarma'],
  ['maternity cash benefit pregnant women', 'pmmvy'],
  ['kisan credit card revolving credit', 'kcc'],
];
const LANGS: Array<[string, string]> = [['Which schemes can I get?', 'en'], ['मुझे कौन सी योजनाएँ मिलेंगी?', 'hi'], ['मला कोणत्या योजना मिळतील?', 'mr']];

interface Report {
  retrieval: { pct: number; rows: Array<{ q: string; want: string; got: string; ok: boolean }> };
  elig: { pct: number; rows: Array<{ id: string; want: string; got: string; ok: boolean }> };
  trace: number; langs: number; ms: number; total: number; verified: number;
}

export const EvaluationPage: React.FC = () => {
  const [r, setR] = useState<Report | null>(null);
  useEffect(() => {
    (async () => {
      const all = await loadCatalogue();
      const t0 = performance.now();
      const rrows = [];
      for (const [q, want] of QUERIES) {
        const hits = await retrieve(q, 3);
        rrows.push({ q, want, got: hits.map((h) => h.schemeId).join(', ') || '—', ok: hits.some((h) => h.schemeId === want) });
      }
      const erows = CASES.map((c) => {
        const s = all.find((x) => x.id === c.scheme)!;
        const got = evaluateScheme(s as never, null, c.over, 'en').result;
        return { id: c.id, want: c.expect, got, ok: got === c.expect };
      });
      const results = all.map((s) => ({ s, res: evaluateScheme(s as never, null, { age: 30 }, 'en') }));
      const trace = results.filter(({ s, res }) => res.condition_results.length > 0 && res.condition_results.every((c) => c.explanation) && s.source_url && (s.last_verified_at ? true : res.is_authoritative === false && res.result !== 'eligible')).length;
      const langs = LANGS.filter(([t, l]) => detectLanguage(t) === l).length;
      const ms = (performance.now() - t0) / (QUERIES.length + CASES.length + all.length);
      setR({
        retrieval: { pct: (100 * rrows.filter((x) => x.ok).length) / rrows.length, rows: rrows },
        elig: { pct: (100 * erows.filter((x) => x.ok).length) / erows.length, rows: erows },
        trace: (100 * trace) / all.length, langs, ms, total: all.length,
        verified: all.filter((s) => s.scheme_status === 'active').length,
      });
    })();
  }, []);

  if (!r) return <div className="py-20 flex justify-center"><Spinner size="lg" /></div>;

  const Metric = ({ label, value, target, ok }: { label: string; value: string; target: string; ok: boolean }) => (
    <Card><CardContent className="p-4">
      <div className="flex items-center gap-1.5 text-xs text-navy/60">{ok ? <CheckCircle2 className="w-4 h-4 text-sage-dark" /> : <XCircle className="w-4 h-4 text-rose-700" />}{label}</div>
      <div className="text-2xl font-bold text-navy mt-1">{value}</div>
      <div className="text-[11px] text-navy/50">Target: {target}</div>
    </CardContent></Card>
  );
  const Rows = ({ rows, a, b }: { rows: Array<{ ok: boolean; [k: string]: unknown }>; a: string; b: string }) => (
    <details className="text-xs text-navy/70"><summary className="cursor-pointer font-semibold">Show cases</summary>
      <ul className="mt-2 space-y-1">{rows.map((x, i) => (
        <li key={i} className="flex gap-2"><span>{x.ok ? '✓' : '✗'}</span><span className="break-all">{String(x[a])} → expected <b>{String(x.want)}</b>, got <b>{String(x[b])}</b></span></li>
      ))}</ul></details>
  );

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold text-navy flex items-center gap-2.5"><Gauge className="w-7 h-7 text-saffron" />Evaluation</h1>
        <p className="text-sm text-navy/65 mt-1.5 max-w-3xl">Measured live in your browser on a small curated test set. These are targets being tracked, not published experimental results; the test set is intentionally small and should be grown.</p>
      </header>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Metric label="Scheme retrieval (top-3 hit)" value={`${r.retrieval.pct.toFixed(0)}%`} target="90%+" ok={r.retrieval.pct >= 90} />
        <Metric label="Eligibility accuracy" value={`${r.elig.pct.toFixed(0)}%`} target="95%+" ok={r.elig.pct >= 95} />
        <Metric label="Decisions traceable (unverified schemes never definitive)" value={`${r.trace.toFixed(0)}%`} target="100%" ok={r.trace === 100} />
        <Metric label="Languages detected (hi / mr / en)" value={`${r.langs} / 3`} target="3" ok={r.langs === 3} />
        <Metric label="Avg time per check" value={`${r.ms.toFixed(1)} ms`} target="fast" ok={r.ms < 50} />
        <Metric label="Schemes verified / catalogue" value={`${r.verified} / ${r.total}`} target="verified first" ok />
      </div>
      <Card><CardContent className="p-5 space-y-2"><h2 className="font-bold text-navy">Retrieval cases</h2><Rows rows={r.retrieval.rows} a="q" b="got" /></CardContent></Card>
      <Card><CardContent className="p-5 space-y-2"><h2 className="font-bold text-navy">Eligibility cases</h2><Rows rows={r.elig.rows} a="id" b="got" /></CardContent></Card>
      <Card><CardContent className="p-5 text-sm text-navy/75 space-y-1">
        <h2 className="font-bold text-navy">Safety guarantees (by design, not measured here)</h2>
        <p>Explicit confirmation is required before any submission; the app never claims "submitted" without an official reference; unknown eligibility fields trigger a question rather than a guess.</p>
      </CardContent></Card>
    </div>
  );
};
