import React, { useState } from 'react';
import { Download, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { Card, CardContent } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { getAudit } from '@/services/demo/audit';
import { getDemoProfile, load, resetDemoData, save } from '@/services/demo/store';
import { logAudit } from '@/services/demo/audit';

type Lang = 'en' | 'hi' | 'mr';
const T = {
  title: { en: 'Privacy & consent', hi: 'गोपनीयता और सहमति', mr: 'गोपनीयता आणि संमती' },
  sub: {
    en: 'You decide what is stored, what is shared and when it is deleted.',
    hi: 'क्या सहेजा जाए, क्या साझा हो और कब मिटे, यह आप तय करते हैं।',
    mr: 'काय जतन करायचे, काय शेअर करायचे आणि कधी हटवायचे ते तुम्ही ठरवता.',
  },
  consent: { en: 'Consent before document sharing', hi: 'दस्तावेज़ साझा करने से पहले सहमति', mr: 'कागदपत्रे शेअर करण्यापूर्वी संमती' },
  consentDesc: {
    en: 'Your documents are never shared with any portal unless you switch this on and confirm each submission.',
    hi: 'जब तक आप यह चालू न करें और हर आवेदन की पुष्टि न करें, आपके दस्तावेज़ किसी पोर्टल से साझा नहीं होते।',
    mr: 'तुम्ही हे चालू करून प्रत्येक अर्जाची खात्री केल्याशिवाय तुमची कागदपत्रे कोणत्याही पोर्टलशी शेअर होत नाहीत.',
  },
  minimal: { en: 'Data we collect', hi: 'हम कौन सा डेटा लेते हैं', mr: 'आम्ही कोणता डेटा घेतो' },
  minimalDesc: {
    en: 'Only what eligibility needs: age, gender, state, residence type, occupation, income band, land and category answers. Nothing else.',
    hi: 'सिर्फ़ वही जो पात्रता के लिए ज़रूरी है: आयु, लिंग, राज्य, निवास प्रकार, पेशा, आय, भूमि और श्रेणी। इससे अधिक कुछ नहीं।',
    mr: 'फक्त पात्रतेसाठी आवश्यक: वय, लिंग, राज्य, निवास प्रकार, व्यवसाय, उत्पन्न, जमीन आणि प्रवर्ग. यापेक्षा अधिक काही नाही.',
  },
  retention: { en: 'Retention', hi: 'डेटा रखने की अवधि', mr: 'डेटा किती काळ' },
  retentionDesc: {
    en: 'In demo mode everything stays only in this browser. Delete it any time below. Live mode stores data in your private account.',
    hi: 'डेमो मोड में सब कुछ केवल इसी ब्राउज़र में रहता है। नीचे से कभी भी मिटाएँ। लाइव मोड में डेटा आपके निजी खाते में रहता है।',
    mr: 'डेमो मोडमध्ये सर्व काही फक्त या ब्राउझरमध्येच राहते. खालून केव्हाही हटवा. लाइव्ह मोडमध्ये डेटा तुमच्या खासगी खात्यात राहतो.',
  },
  export: { en: 'Download my data', hi: 'मेरा डेटा डाउनलोड करें', mr: 'माझा डेटा डाउनलोड करा' },
  del: { en: 'Delete all my data', hi: 'मेरा सारा डेटा मिटाएँ', mr: 'माझा सर्व डेटा हटवा' },
  confirmDel: { en: 'Delete profile, chat memory, audit trail and settings from this browser? This cannot be undone.', hi: 'इस ब्राउज़र से प्रोफ़ाइल, चैट, ऑडिट और सेटिंग मिटाएँ? यह वापस नहीं होगा।', mr: 'या ब्राउझरमधून प्रोफाइल, चॅट, ऑडिट आणि सेटिंग हटवायचे? हे परत मिळणार नाही.' },
  deleted: { en: 'Deleted. Reloading with a fresh demo profile…', hi: 'मिटा दिया। नई डेमो प्रोफ़ाइल के साथ रीलोड हो रहा है…', mr: 'हटवले. नवीन डेमो प्रोफाइलसह रीलोड होत आहे…' },
  controls: { en: 'Human-in-the-loop controls', hi: 'मानव-नियंत्रण', mr: 'मानवी नियंत्रण' },
  controlsList: {
    en: 'Eligibility is decided by deterministic rules, never by the AI. Nothing is submitted without your explicit confirmation. OTP, CAPTCHA and Aadhaar e-KYC stay with you. We never claim "submitted" without confirmation from the authorised service.',
    hi: 'पात्रता नियमों से तय होती है, AI से नहीं। आपकी स्पष्ट पुष्टि के बिना कुछ जमा नहीं होता। OTP, CAPTCHA और आधार e-KYC आपके पास रहते हैं। अधिकृत सेवा की पुष्टि के बिना हम "जमा हुआ" नहीं कहते।',
    mr: 'पात्रता नियमांनी ठरते, AI ने नाही. तुमच्या स्पष्ट खात्रीशिवाय काहीही सादर होत नाही. OTP, CAPTCHA आणि आधार e-KYC तुमच्याकडेच राहतात. अधिकृत सेवेच्या पुष्टीशिवाय आम्ही "सादर झाले" असे म्हणत नाही.',
  },
} satisfies Record<string, Record<Lang, string>>;

export const PrivacyPage: React.FC = () => {
  const { language } = useLanguage();
  const l = (language as Lang) || 'en';
  const [share, setShare] = useState<boolean>(() => load('consent_doc_sharing', false));
  const [msg, setMsg] = useState('');

  const toggle = () => {
    const next = !share;
    setShare(next);
    save('consent_doc_sharing', next);
    logAudit('citizen_approval', `Document-sharing consent ${next ? 'granted' : 'withdrawn'}`);
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ profile: getDemoProfile(), consent_doc_sharing: share, audit: getAudit() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'scheme-saathi-my-data.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const wipe = () => {
    if (!window.confirm(T.confirmDel[l])) return;
    resetDemoData();
    window.localStorage.removeItem('scheme_saathi_jwt');
    setMsg(T.deleted[l]);
    setTimeout(() => window.location.assign('/'), 900);
  };

  const Row: React.FC<{ title: string; body: string }> = ({ title, body }) => (
    <div><h3 className="font-bold text-navy text-sm">{title}</h3><p className="text-sm text-navy/70 mt-1 leading-relaxed">{body}</p></div>
  );

  return (
    <div className="max-w-3xl space-y-6 pb-20 md:pb-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold text-navy flex items-center gap-2.5"><Lock className="w-7 h-7 text-saffron" />{T.title[l]}</h1>
        <p className="text-sm text-navy/65 mt-1.5">{T.sub[l]}</p>
      </header>
      <Card><CardContent className="p-5 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <Row title={T.consent[l]} body={T.consentDesc[l]} />
          <button role="switch" aria-checked={share} aria-label={T.consent[l]} onClick={toggle}
            className={`shrink-0 w-12 h-7 rounded-full transition-colors relative ${share ? 'bg-sage-green' : 'bg-navy/20'}`}>
            <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${share ? 'left-5' : 'left-0.5'}`} />
          </button>
        </div>
        <Row title={T.minimal[l]} body={T.minimalDesc[l]} />
        <Row title={T.retention[l]} body={T.retentionDesc[l]} />
        <Row title={T.controls[l]} body={T.controlsList[l]} />
      </CardContent></Card>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={exportData}><Download className="w-4 h-4 mr-2" />{T.export[l]}</Button>
        <Button variant="secondary" onClick={wipe}><Trash2 className="w-4 h-4 mr-2" />{T.del[l]}</Button>
      </div>
      {msg && <p role="status" className="text-sm text-sage-dark font-semibold">{msg}</p>}
      <p className="text-xs text-navy/55 flex items-start gap-1.5"><ShieldCheck className="w-4 h-4 shrink-0 text-sage-dark" />Scheme Saathi assists citizens in navigating public services; final eligibility and approval remain with the authorised government authority.</p>
    </div>
  );
};
