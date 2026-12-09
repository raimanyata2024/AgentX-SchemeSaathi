import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CheckCircle2, ClipboardList, Circle, FileWarning, History, PlayCircle, ShieldCheck } from 'lucide-react';
import { applicationService } from '@/services/api/applicationService';
import { documentService } from '@/services/api/documentService';
import { loadCatalogue } from '@/services/demo/catalogue';
import { getAudit, logAudit, type AuditEntry } from '@/services/demo/audit';
import { load, save } from '@/services/demo/store';
import { useLanguage } from '@/context/LanguageContext';
import { useApiMode } from '@/context/ApiModeContext';
import { Card, CardContent } from '@/components/common/Card';
import { Badge } from '@/components/common/Badge';
import { Spinner } from '@/components/common/Spinner';
import type { ApplicationDraft, Scheme, UserDocument } from '@/types';
import { cn } from '@/utils/cn';

type Lang = 'en' | 'hi' | 'mr';

const TXT = {
  title: { en: 'Track my applications', hi: 'मेरे आवेदन ट्रैक करें', mr: 'माझे अर्ज ट्रॅक करा' },
  sub: {
    en: 'Progress, pending-task reminders and a full trace of what the assistant did on your behalf.',
    hi: 'प्रगति, लंबित कार्यों के रिमाइंडर और सहायक ने आपकी ओर से क्या किया, उसका पूरा रिकॉर्ड।',
    mr: 'प्रगती, प्रलंबित कामांची स्मरणपत्रे आणि सहाय्यकाने तुमच्या वतीने काय केले त्याची संपूर्ण नोंद.',
  },
  apps: { en: 'Applications', hi: 'आवेदन', mr: 'अर्ज' },
  reminders: { en: 'Reminders', hi: 'रिमाइंडर', mr: 'स्मरणपत्रे' },
  audit: { en: 'Agent audit trail', hi: 'एजेंट ऑडिट ट्रेल', mr: 'एजंट ऑडिट ट्रेल' },
  none: { en: 'No applications yet. Start from a scheme page or the assistant.', hi: 'अभी कोई आवेदन नहीं। किसी योजना पेज या सहायक से शुरू करें।', mr: 'अद्याप अर्ज नाहीत. योजना पृष्ठ किंवा सहाय्यकापासून सुरू करा.' },
  noRem: { en: 'You are all caught up.', hi: 'सब कुछ अद्यतन है।', mr: 'सर्व काही अद्ययावत आहे.' },
  noAudit: { en: 'Nothing recorded yet. Chat with the assistant or check eligibility.', hi: 'अभी कुछ दर्ज नहीं। सहायक से बात करें या पात्रता जाँचें।', mr: 'अद्याप काही नोंद नाही. सहाय्यकाशी बोला किंवा पात्रता तपासा.' },
  simulate: { en: 'Simulate next status', hi: 'अगली स्थिति सिमुलेट करें', mr: 'पुढील स्थिती सिम्युलेट करा' },
  simNote: {
    en: 'Labelled simulation: no live government status API is connected in demo mode.',
    hi: 'यह सिमुलेशन है: डेमो मोड में कोई लाइव सरकारी स्टेटस API जुड़ा नहीं है।',
    mr: 'हे सिम्युलेशन आहे: डेमो मोडमध्ये कोणताही थेट सरकारी स्टेटस API जोडलेला नाही.',
  },
  open: { en: 'Open', hi: 'खोलें', mr: 'उघडा' },
  safety: {
    en: 'Scheme Saathi assists you in navigating public services; final eligibility and approval remain with the authorised government authority.',
    hi: 'योजना साथी सार्वजनिक सेवाओं में आपकी मदद करता है; अंतिम पात्रता और स्वीकृति संबंधित सरकारी प्राधिकरण के पास रहती है।',
    mr: 'योजना साथी सार्वजनिक सेवांमध्ये तुम्हाला मदत करतो; अंतिम पात्रता आणि मंजुरी संबंधित सरकारी प्राधिकरणाकडे राहते.',
  },
} satisfies Record<string, Record<Lang, string>>;

const STAGES: Array<{ key: string; label: Record<Lang, string> }> = [
  { key: 'draft', label: { en: 'Draft', hi: 'मसौदा', mr: 'मसुदा' } },
  { key: 'validated', label: { en: 'Validated', hi: 'सत्यापित', mr: 'पडताळले' } },
  { key: 'confirmed', label: { en: 'You confirmed', hi: 'आपने पुष्टि की', mr: 'तुम्ही खात्री केली' } },
  { key: 'portal', label: { en: 'Submitted on portal', hi: 'पोर्टल पर जमा', mr: 'पोर्टलवर सादर' } },
  { key: 'review', label: { en: 'Under review', hi: 'समीक्षा में', mr: 'तपासणीत' } },
  { key: 'decision', label: { en: 'Decision', hi: 'निर्णय', mr: 'निर्णय' } },
];

function stageIndex(a: ApplicationDraft, simulated: number): number {
  const s = a.lifecycle_state;
  let base = 0;
  if (s === 'validated' || s === 'awaiting_confirmation') base = 1;
  else if (s === 'confirmed' || s === 'submitting') base = 2;
  else if (s === 'submitted' || s === 'portal_submitted') base = 3;
  return Math.min(STAGES.length - 1, Math.max(base, simulated));
}

export const TrackPage: React.FC = () => {
  const { language } = useLanguage();
  const { isMockMode } = useApiMode();
  const l = (language as Lang) || 'en';
  const [apps, setApps] = useState<ApplicationDraft[] | null>(null);
  const [docs, setDocs] = useState<UserDocument[]>([]);
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [sim, setSim] = useState<Record<string, number>>(() => load('status_sim', {}));

  const refresh = useCallback(async () => {
    try {
      const [a, d, s] = await Promise.all([
        applicationService.getApplications(l),
        documentService.getUserDocuments().catch(() => [] as UserDocument[]),
        loadCatalogue().catch(() => [] as Scheme[]),
      ]);
      setApps(a);
      setDocs(d);
      setSchemes(s);
    } catch {
      setApps([]);
    }
    setAudit(getAudit());
  }, [l]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const nameOf = (a: ApplicationDraft) => schemes.find((s) => s.id === a.scheme_id || s.scheme_code === a.scheme_code)?.name || a.scheme_name || a.scheme_id;

  const reminders = useMemo(() => {
    const out: Array<{ id: string; text: string; to: string }> = [];
    (apps || []).forEach((a) => {
      const n = nameOf(a);
      if (a.lifecycle_state === 'awaiting_confirmation') {
        out.push({ id: `c-${a.id}`, to: '/applications', text: l === 'en' ? `${n}: review and confirm your application.` : l === 'hi' ? `${n}: आवेदन की समीक्षा करें और पुष्टि करें।` : `${n}: अर्ज तपासा आणि खात्री करा.` });
      } else if (a.lifecycle_state === 'draft' || a.lifecycle_state === 'validation_failed') {
        out.push({ id: `d-${a.id}`, to: '/applications', text: l === 'en' ? `${n}: complete the missing details.` : l === 'hi' ? `${n}: छूटे हुए विवरण पूरे करें।` : `${n}: राहिलेले तपशील पूर्ण करा.` });
      } else if (a.lifecycle_state === 'confirmed') {
        out.push({ id: `p-${a.id}`, to: '/applications', text: l === 'en' ? `${n}: submit on the official portal and save the reference number.` : l === 'hi' ? `${n}: आधिकारिक पोर्टल पर जमा करें और संदर्भ क्रमांक सहेजें।` : `${n}: अधिकृत पोर्टलवर सादर करा आणि संदर्भ क्रमांक जतन करा.` });
      }
    });
    docs.filter((d) => d.lifecycle_status === 'awaiting_citizen_review' || d.lifecycle_status === 'rejected').forEach((d) => {
      out.push({ id: `doc-${d.id}`, to: '/documents', text: l === 'en' ? `Document "${d.file_name || d.document_type}" needs your attention.` : l === 'hi' ? `दस्तावेज़ "${d.file_name || d.document_type}" पर आपका ध्यान चाहिए।` : `कागदपत्र "${d.file_name || d.document_type}" कडे तुमचे लक्ष हवे.` });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps, docs, schemes, l]);

  const advance = (a: ApplicationDraft) => {
    const cur = stageIndex(a, sim[a.id] ?? 0);
    const next = Math.min(STAGES.length - 1, cur + 1);
    const updated = { ...sim, [a.id]: next };
    setSim(updated);
    save('status_sim', updated);
    logAudit('status_change', `${nameOf(a)} → ${STAGES[next].label.en} (simulated)`);
    setAudit(getAudit());
  };

  if (apps === null) return <div className="py-20 flex justify-center"><Spinner size="lg" /></div>;

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold text-navy flex items-center gap-2.5">
          <ClipboardList className="w-7 h-7 text-saffron" />
          {TXT.title[l]}
        </h1>
        <p className="text-sm text-navy/65 mt-1.5 max-w-2xl">{TXT.sub[l]}</p>
      </header>

      <div className="grid lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 space-y-4" aria-label={TXT.apps[l]}>
          <h2 className="text-lg font-bold text-navy">{TXT.apps[l]}</h2>
          {apps.length === 0 && (
            <Card><CardContent className="p-6 text-sm text-navy/70">{TXT.none[l]} <Link className="text-saffron-dark font-semibold underline" to="/chat">Saathi</Link></CardContent></Card>
          )}
          {apps.map((a) => {
            const idx = stageIndex(a, sim[a.id] ?? 0);
            return (
              <Card key={a.id} data-testid="track-card">
                <CardContent className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-navy text-base">{nameOf(a)}</h3>
                    <Badge variant={a.lifecycle_state}>{a.lifecycle_state.replace(/_/g, ' ')}</Badge>
                  </div>
                  <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {STAGES.map((st, i) => (
                      <li key={st.key} className={cn('flex flex-col items-center text-center gap-1 text-[11px]', i <= idx ? 'text-sage-dark font-semibold' : 'text-navy/40')}>
                        {i <= idx ? <CheckCircle2 className="w-5 h-5" /> : <Circle className="w-5 h-5" />}
                        <span>{st.label[l]}</span>
                      </li>
                    ))}
                  </ol>
                  {a.official_reference_number && (
                    <p className="text-xs text-navy/70">Ref: <span className="font-mono font-semibold">{a.official_reference_number}</span></p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-navy/8">
                    <Link to="/applications" className="text-xs font-bold text-saffron-dark hover:text-saffron">{TXT.open[l]} →</Link>
                    {isMockMode && idx < STAGES.length - 1 && (
                      <button onClick={() => advance(a)} className="text-xs font-semibold text-navy/70 hover:text-navy flex items-center gap-1">
                        <PlayCircle className="w-4 h-4" />{TXT.simulate[l]}
                      </button>
                    )}
                  </div>
                  {isMockMode && idx >= 3 && <p className="text-[11px] text-navy/50">{TXT.simNote[l]}</p>}
                </CardContent>
              </Card>
            );
          })}
        </section>

        <aside className="space-y-5">
          <section aria-label={TXT.reminders[l]}>
            <h2 className="text-lg font-bold text-navy flex items-center gap-2 mb-3"><BellRing className="w-5 h-5 text-saffron" />{TXT.reminders[l]}</h2>
            <Card><CardContent className="p-4 space-y-2.5">
              {reminders.length === 0 && <p className="text-sm text-navy/60">{TXT.noRem[l]}</p>}
              {reminders.map((r) => (
                <Link key={r.id} to={r.to} className="flex items-start gap-2 text-sm text-navy/80 hover:text-navy">
                  <FileWarning className="w-4 h-4 mt-0.5 text-saffron shrink-0" /><span>{r.text}</span>
                </Link>
              ))}
            </CardContent></Card>
          </section>

          <section aria-label={TXT.audit[l]}>
            <h2 className="text-lg font-bold text-navy flex items-center gap-2 mb-3"><History className="w-5 h-5 text-saffron" />{TXT.audit[l]}</h2>
            <Card><CardContent className="p-4 max-h-80 overflow-y-auto space-y-2.5">
              {audit.length === 0 && <p className="text-sm text-navy/60">{TXT.noAudit[l]}</p>}
              {audit.slice(0, 40).map((e) => (
                <div key={e.id} className="text-xs border-l-2 border-saffron/40 pl-2.5">
                  <div className="text-navy font-medium">{e.summary}</div>
                  <div className="text-navy/45">{new Date(e.at).toLocaleString()}</div>
                </div>
              ))}
            </CardContent></Card>
          </section>
        </aside>
      </div>

      <p className="text-xs text-navy/55 flex items-start gap-1.5"><ShieldCheck className="w-4 h-4 shrink-0 text-sage-dark" />{TXT.safety[l]}</p>
    </div>
  );
};
