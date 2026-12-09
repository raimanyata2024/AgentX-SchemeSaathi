import type { AgentResponse, ApplicationGuideData, BenefitsInfoData, EligibilityResult, Scheme, UserProfile } from '@/types';
import { loadCatalogue } from './catalogue';
import { evaluateScheme, FIELD_QUESTIONS, parseYesNo, type Lang } from './engine';
import { getDemoProfile, load, save, setDemoProfile } from './store';
import { logAudit } from './audit';
import { retrieve } from './retrieval';

/**
 * Offline multi-agent simulation (Intake → Discovery → Eligibility → Documents → Application).
 * Fully deterministic: the same rule engine as the live backend decides eligibility;
 * this module only parses intent and phrases the answer in Hindi / Marathi / English.
 */

interface ChatState {
  lang: Lang;
  activeScheme?: string;
  pendingField?: string;
  pendingScheme?: string;
}

type T3 = Record<Lang, string>;
const pick = (l: Lang, t: T3) => t[l];

const MARATHI_HINTS = ['आहे', 'मला', 'मी ', 'कोणत्या', 'पाहिजे', 'लागतील', 'तुम्ही', 'आहात', 'शेतकरी', 'कागदपत्रे', 'योजनेसाठी', 'मिळतील', 'काय'];

export function detectLanguage(text: string, requested?: string): Lang {
  if (requested === 'en' || requested === 'hi' || requested === 'mr') return requested;
  if (/[ऀ-ॿ]/.test(text)) return MARATHI_HINTS.some((h) => text.includes(h)) ? 'mr' : 'hi';
  return 'en';
}

const CATEGORY_KEYWORDS: Array<{ cat: string; words: string[]; occupation?: string }> = [
  { cat: 'agriculture', occupation: 'farmer', words: ['farmer', 'farming', 'kisan', 'agricultur', 'crop', 'किसान', 'खेती', 'शेतकरी', 'शेती', 'फसल', 'पीक'] },
  { cat: 'education', occupation: 'student', words: ['student', 'scholarship', 'education', 'school', 'college', 'छात्र', 'छात्रवृत्ति', 'विद्यार्थी', 'शिष्यवृत्ती', 'शिक्षण', 'शिक्षा'] },
  { cat: 'health', words: ['health', 'hospital', 'medical', 'insurance', 'ayushman', 'स्वास्थ्य', 'अस्पताल', 'आरोग्य', 'इलाज', 'आयुष्मान'] },
  { cat: 'housing', words: ['house', 'housing', 'home', 'awas', 'आवास', 'मकान', 'घर', 'घरकुल'] },
  { cat: 'women_welfare', words: ['women', 'woman', 'girl', 'pregnan', 'mother', 'महिला', 'लड़की', 'गर्भवती', 'मुलगी', 'माता'] },
  { cat: 'employment', words: ['job', 'employment', 'work', 'business', 'self-employ', 'रोजगार', 'नौकरी', 'व्यवसाय', 'धंधा'] },
  { cat: 'financial_inclusion', words: ['loan', 'bank', 'mudra', 'credit', 'ऋण', 'लोन', 'कर्ज', 'बैंक'] },
  { cat: 'skill_development', words: ['skill', 'training', 'कौशल', 'प्रशिक्षण', 'कौशल्य'] },
  { cat: 'social_security', words: ['pension', 'old age', 'senior', 'retire', 'पेंशन', 'वृद्ध', 'निवृत्ती'] },
];

const SYNONYMS: Record<string, string[]> = {
  'pm-kisan': ['pm kisan', 'pm-kisan', 'kisan samman', 'किसान सम्मान', 'किसान सन्मान', 'पीएम किसान', 'पीएम-किसान', 'पीएम किसान'],
  'ab-pmjay': ['ayushman', 'pmjay', 'pm-jay', 'आयुष्मान'],
  'pmay-g': ['awas yojana', 'pmay', 'आवास योजना', 'घरकुल'],
  'pmuy': ['ujjwala', 'lpg', 'उज्ज्वला', 'उज्वला'],
  'pm-svanidhi': ['svanidhi', 'street vendor', 'स्वनिधि', 'स्वनिधी'],
  'pmmy': ['mudra', 'मुद्रा'],
  'pmjdy': ['jan dhan', 'जन धन', 'जनधन'],
  'mgnrega': ['mgnrega', 'nrega', 'नरेगा', 'मनरेगा', 'job card'],
  'pmfby': ['fasal bima', 'crop insurance', 'फसल बीमा', 'पीक विमा'],
  'ssy': ['sukanya', 'सुकन्या'],
  'apy': ['atal pension', 'अटल पेंशन', 'अटल पेन्शन'],
  'kcc': ['kisan credit', 'किसान क्रेडिट'],
  'pmmvy': ['matru vandana', 'मातृ वंदना', 'मातृ वंदन'],
};

const INTENT = {
  documents: ['document', 'docs', 'paper', 'certificate', 'checklist', 'दस्तावेज', 'कागजात', 'कागदपत्र', 'प्रमाणपत्र'],
  apply: ['apply', 'application', 'register', 'form', 'आवेदन', 'अर्ज', 'रजिस्टर', 'फॉर्म'],
  benefits: ['benefit', 'amount', 'how much', 'लाभ', 'फायदा', 'कितना', 'किती', 'रक्कम'],
  eligibility: ['eligib', 'qualify', 'am i', 'can i', 'पात्र', 'हक', 'मिल सकता', 'मिळू शकते', 'योग्य'],
  status: ['status', 'track', 'progress', 'स्थिति', 'ट्रैक', 'स्थिती'],
  discover: ['scheme', 'yojana', 'assistance', 'help', 'what can', 'which', 'योजना', 'सहायता', 'मदद', 'मदत', 'कौन', 'कोणत्या'],
  hello: ['hi', 'hello', 'namaste', 'नमस्ते', 'नमस्कार', 'hey'],
};

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));

const MAHARASHTRA = ['maharashtra', 'महाराष्ट्र'];
const STATES = ['uttar pradesh', 'maharashtra', 'bihar', 'rajasthan', 'madhya pradesh', 'gujarat', 'karnataka', 'tamil nadu', 'kerala', 'punjab', 'haryana', 'west bengal', 'odisha', 'delhi'];

function titleCase(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function rank(r: EligibilityResult): number {
  return { eligible: 0, potentially_eligible: 1, insufficient_information: 2, not_eligible: 3 }[r.result];
}

function matchScheme(text: string, all: Scheme[]): Scheme | undefined {
  for (const s of all) {
    const syn = SYNONYMS[s.id] || [];
    if (has(text, syn) || text.includes(s.scheme_code.toLowerCase()) || (s.short_title && text.includes(s.short_title.toLowerCase()))) return s;
  }
  return undefined;
}

function sourceLine(l: Lang, s: Scheme): string {
  const date = (s.last_verified_at || '').slice(0, 10);
  return pick(l, {
    en: `\n\nSource: ${s.official_url} · last verified ${date}`,
    hi: `\n\nस्रोत: ${s.official_url} · अंतिम सत्यापन ${date}`,
    mr: `\n\nस्रोत: ${s.official_url} · शेवटचे सत्यापन ${date}`,
  });
}

const DISCLAIMER: T3 = {
  en: 'Final eligibility and approval remain with the authorised government authority.',
  hi: 'अंतिम पात्रता और स्वीकृति संबंधित सरकारी प्राधिकरण के पास रहती है।',
  mr: 'अंतिम पात्रता आणि मंजुरी संबंधित सरकारी प्राधिकरणाकडे राहते.',
};

const FOLLOWUPS = {
  discover: { en: 'Which schemes can I get?', hi: 'मुझे कौन सी योजनाएँ मिल सकती हैं?', mr: 'मला कोणत्या योजना मिळू शकतात?' } as T3,
  docs: { en: 'What documents do I need?', hi: 'मुझे कौन से दस्तावेज़ चाहिए?', mr: 'मला कोणती कागदपत्रे लागतील?' } as T3,
  apply: { en: 'How do I apply?', hi: 'आवेदन कैसे करूँ?', mr: 'अर्ज कसा करावा?' } as T3,
  benefits: { en: 'What are the benefits?', hi: 'क्या लाभ मिलेगा?', mr: 'काय लाभ मिळेल?' } as T3,
  yes: { en: 'Yes', hi: 'हाँ', mr: 'होय' } as T3,
  no: { en: 'No', hi: 'नहीं', mr: 'नाही' } as T3,
};

export async function demoChat(
  message: string,
  conversationId: string | undefined,
  language: string,
  options?: { scheme_id?: string; workflow_step?: string }
): Promise<AgentResponse> {
  const all = await loadCatalogue();
  const text = message.trim().toLowerCase();
  const l = detectLanguage(message, language === 'auto' ? undefined : language);
  const convId = conversationId || `conv-demo-${Date.now()}`;
  const state = load<ChatState>('chat_state', { lang: l });
  state.lang = l;
  let profile: UserProfile = getDemoProfile();
  const tools: string[] = [];

  const respond = (r: Partial<AgentResponse> & { message: string }): AgentResponse => {
    save('chat_state', state);
    if (tools.length) logAudit('tool_call', `Agent used: ${tools.join(', ')}`, message.slice(0, 120));
    return {
      conversation_id: convId,
      spoken_text: r.message.split('\n\nSource:')[0],
      detected_language: l,
      response_type: 'text',
      engine_mode: 'deterministic',
      workflow_step: options?.workflow_step || 'TALK',
      tool_calls_used: tools,
      ...r,
    };
  };

  const slot = (id?: string) => (id ? all.find((s) => s.id === id || s.scheme_code === id) : undefined);

  // 1. Answer to a pending follow-up question (Yes / No) — Intake agent fills the gap.
  if (state.pendingField) {
    const yn = parseYesNo(text);
    if (yn !== null) {
      const field = state.pendingField;
      const scheme = slot(state.pendingScheme);
      profile = setDemoProfile({
        ...profile,
        profile_data: { ...(profile.profile_data || {}), [field]: yn },
        updated_at: new Date().toISOString(),
      });
      logAudit('profile_update', `Citizen answered "${field}" = ${yn ? 'yes' : 'no'}`);
      tools.push('update_profile');
      state.pendingField = undefined;
      if (scheme) return explainEligibility(scheme, profile, l, state, tools, respond, all);
    }
  }

  // 2. Intake: extract profile facts mentioned in the message.
  const patch: Partial<UserProfile> = {};
  const occ = CATEGORY_KEYWORDS.find((c) => c.occupation && has(text, c.words) && has(text, ['i am', 'i\'m', 'main', 'मैं', 'मी', 'am a', 'हूँ', 'आहे']));
  if (occ?.occupation && profile.occupation !== occ.occupation) patch.occupation = occ.occupation;
  const st = STATES.find((s) => text.includes(s)) || (has(text, MAHARASHTRA) ? 'maharashtra' : undefined);
  if (st && profile.state?.toLowerCase() !== st) patch.state = titleCase(st);
  if (/\b(woman|female|महिला|स्त्री)\b/.test(text) || has(text, ['i am a woman', 'मैं महिला', 'मी महिला'])) patch.gender = 'female';
  if (Object.keys(patch).length) {
    profile = setDemoProfile({ ...profile, ...patch, updated_at: new Date().toISOString() });
    logAudit('profile_update', 'Intake agent extracted profile details', JSON.stringify(patch));
    tools.push('extract_profile');
  }

  // 3. Scheme-specific intents.
  const named = matchScheme(text, all) || slot(options?.scheme_id) || (has(text, [...INTENT.documents, ...INTENT.apply, ...INTENT.benefits, ...INTENT.eligibility]) ? slot(state.activeScheme) : undefined);
  if (named) {
    state.activeScheme = named.id;
    if (has(text, INTENT.documents)) return documentsReply(named, l, tools, respond);
    if (has(text, INTENT.apply)) return applyReply(named, profile, l, tools, respond);
    if (has(text, INTENT.benefits)) return benefitsReply(named, l, tools, respond);
    return explainEligibility(named, profile, l, state, tools, respond, all);
  }

  // 4. Status / tracking.
  if (has(text, INTENT.status)) {
    return respond({
      message: pick(l, {
        en: 'You can follow every application, reminder and the agent audit trail on the Track page. Open it from the menu.',
        hi: 'हर आवेदन, रिमाइंडर और एजेंट ऑडिट ट्रेल "ट्रैक" पेज पर देखें। मेनू से खोलें।',
        mr: 'प्रत्येक अर्ज, स्मरणपत्र आणि एजंट ऑडिट ट्रेल "ट्रॅक" पृष्ठावर पहा. मेनूमधून उघडा.',
      }),
      suggested_followups: [FOLLOWUPS.discover[l]],
    });
  }

  // 5. Discovery (profile-aware ranking via the eligibility engine).
  const cat = CATEGORY_KEYWORDS.find((c) => has(text, c.words));
  if (cat || has(text, INTENT.discover) || has(text, INTENT.eligibility) || Object.keys(patch).length) {
    tools.push('search_schemes', 'check_eligibility');
    const pool = cat ? all.filter((s) => s.category === cat.cat) : all;
    const evaluated = pool.map((s) => ({ s, r: evaluateScheme(s as never, profile, undefined, l) }));
    evaluated.forEach(({ r }) => logAudit('eligibility_check', `${r.scheme_code}: ${r.result}`));
    evaluated.sort((a, b) => rank(a.r) - rank(b.r));
    const shown = evaluated.filter((e) => e.r.result !== 'not_eligible').slice(0, 4);
    const eligible = evaluated.filter((e) => e.r.result === 'eligible').length;
    const maybe = evaluated.filter((e) => e.r.result === 'potentially_eligible' || e.r.result === 'insufficient_information').length;
    if (!shown.length) {
      return respond({
        message: pick(l, {
          en: 'I could not find a matching scheme for your current profile. Try another category or update your profile.',
          hi: 'आपकी वर्तमान प्रोफ़ाइल के लिए कोई योजना नहीं मिली। दूसरी श्रेणी आज़माएँ या प्रोफ़ाइल अपडेट करें।',
          mr: 'तुमच्या सध्याच्या प्रोफाइलसाठी योजना सापडली नाही. दुसरा प्रवर्ग वापरा किंवा प्रोफाइल अपडेट करा.',
        }),
        suggested_followups: [FOLLOWUPS.discover[l]],
      });
    }
    // Ask the most useful missing detail for the best candidate.
    const top = shown[0];
    const missing = top.r.missing_fields.find((f) => FIELD_QUESTIONS[f]);
    let q = '';
    if (missing) {
      state.pendingField = missing;
      state.pendingScheme = top.s.id;
      q = `\n\n${pick(l, { en: 'To confirm ', hi: 'पुष्टि के लिए ', mr: 'खात्रीसाठी ' })}${top.s.short_title || top.s.scheme_code}: ${FIELD_QUESTIONS[missing][l]}`;
    }
    return respond({
      message:
        pick(l, {
          en: `I checked ${pool.length} verified schemes against your profile: ${eligible} eligible, ${maybe} need a little more information.`,
          hi: `मैंने आपकी प्रोफ़ाइल के आधार पर ${pool.length} सत्यापित योजनाएँ जाँचीं: ${eligible} में आप पात्र हैं, ${maybe} के लिए थोड़ी और जानकारी चाहिए।`,
          mr: `मी तुमच्या प्रोफाइलनुसार ${pool.length} सत्यापित योजना तपासल्या: ${eligible} मध्ये तुम्ही पात्र आहात, ${maybe} साठी थोडी अधिक माहिती हवी.`,
        }) +
        q +
        `\n\n${DISCLAIMER[l]}`,
      response_type: 'scheme_cards',
      data: shown.map(({ s, r }) => ({ ...s, eligibility_status: r.result })),
      suggested_followups: missing ? [FOLLOWUPS.yes[l], FOLLOWUPS.no[l]] : [FOLLOWUPS.docs[l], FOLLOWUPS.apply[l]],
      requires_action: !isComplete(profile),
      action_type: !isComplete(profile) ? 'complete_profile' : undefined,
      workflow_step: 'MATCH',
    });
  }

  // 6. Source-grounded retrieval (RAG) for free-text questions.
  if (text.split(/\s+/).length >= 2) {
    const hits = await retrieve(text, 3);
    if (hits.length && hits[0].score >= 3) {
      tools.push('retrieve_sources');
      const lines = hits.map((h, i) => `${i + 1}. ${h.schemeName}: ${h.text.split('. ').slice(1).join('. ').slice(0, 260)}\n   ${pick(l, { en: 'Source', hi: 'स्रोत', mr: 'स्रोत' })}: ${h.citation ? `${h.authority}, ${h.citation} — ` : ''}${h.sourceUrl} (${(h.verifiedAt || '').slice(0, 10)})`).join('\n\n');
      const top = all.find((x) => x.id === hits[0].schemeId);
      if (top) state.activeScheme = top.id;
      return respond({
        message: pick(l, { en: 'Here is what the verified government sources say:', hi: 'सत्यापित सरकारी स्रोत यह बताते हैं (अंग्रेज़ी में):', mr: 'सत्यापित सरकारी स्रोत हे सांगतात (इंग्रजीत):' }) + `\n\n${lines}\n\n${DISCLAIMER[l]}`,
        response_type: 'scheme_cards',
        data: hits.map((h) => ({ ...all.find((x) => x.id === h.schemeId)! })),
        suggested_followups: [FOLLOWUPS.discover[l], FOLLOWUPS.docs[l], FOLLOWUPS.apply[l]],
        workflow_step: 'MATCH',
      });
    }
  }

  // 7. Default greeting.
  return respond({
    message: pick(l, {
      en: 'Namaste! I am Scheme Saathi. Tell me about yourself (for example "I am a farmer from Maharashtra") and I will find schemes, check your eligibility rule by rule, prepare your document checklist and guide you to apply.',
      hi: 'नमस्ते! मैं योजना साथी हूँ। अपने बारे में बताइए (जैसे "मैं महाराष्ट्र का किसान हूँ") — मैं योजनाएँ खोजूँगा, पात्रता शर्त-दर-शर्त जाँचूँगा, दस्तावेज़ सूची बनाऊँगा और आवेदन में मदद करूँगा।',
      mr: 'नमस्कार! मी योजना साथी. तुमच्याबद्दल सांगा (उदा. "मी महाराष्ट्रातील शेतकरी आहे") — मी योजना शोधेन, पात्रता अटी तपासेन, कागदपत्रांची यादी तयार करेन आणि अर्जात मदत करेन.',
    }),
    suggested_followups: [FOLLOWUPS.discover[l], FOLLOWUPS.docs[l]],
  });
}

function isComplete(p: UserProfile): boolean {
  return Boolean(p.full_name && p.date_of_birth && p.gender && p.state && p.annual_family_income != null && p.occupation);
}

type Responder = (r: Partial<AgentResponse> & { message: string }) => AgentResponse;

function explainEligibility(scheme: Scheme, profile: UserProfile, l: Lang, state: ChatState, tools: string[], respond: Responder, _all: Scheme[]): AgentResponse {
  tools.push('check_eligibility');
  const r = evaluateScheme(scheme as never, profile, undefined, l);
  logAudit('eligibility_check', `${r.scheme_code}: ${r.result}`, r.explanation);
  const lines = r.condition_results.map((c) => `• ${c.explanation}`).join('\n');
  const missing = r.missing_fields.find((f) => FIELD_QUESTIONS[f]);
  let q = '';
  if (missing) {
    state.pendingField = missing;
    state.pendingScheme = scheme.id;
    q = `\n\n${FIELD_QUESTIONS[missing][l]}`;
  }
  state.activeScheme = scheme.id;
  return respond({
    message: `${scheme.name}\n${r.explanation}\n\n${lines}${q}\n\n${DISCLAIMER[l]}${sourceLine(l, scheme)}`,
    response_type: 'scheme_cards',
    data: [{ ...scheme, eligibility_status: r.result }],
    suggested_followups: missing ? [FOLLOWUPS.yes[l], FOLLOWUPS.no[l]] : [FOLLOWUPS.docs[l], FOLLOWUPS.apply[l], FOLLOWUPS.benefits[l]],
    workflow_step: 'VERIFY',
    active_scheme: { id: scheme.id, scheme_code: scheme.scheme_code, name: scheme.name },
  });
}

function documentsReply(scheme: Scheme, l: Lang, tools: string[], respond: Responder): AgentResponse {
  tools.push('build_document_checklist');
  const docs = scheme.required_documents || [];
  const mandatory = docs.filter((d) => d.is_mandatory).length;
  return respond({
    message:
      pick(l, {
        en: `For ${scheme.short_title || scheme.name} you need ${docs.length} document(s), ${mandatory} mandatory. Upload them in the Documents vault to get a readiness score.`,
        hi: `${scheme.short_title || scheme.name} के लिए ${docs.length} दस्तावेज़ चाहिए, जिनमें ${mandatory} अनिवार्य हैं। तैयारी स्कोर के लिए इन्हें "दस्तावेज़" पेज में अपलोड करें।`,
        mr: `${scheme.short_title || scheme.name} साठी ${docs.length} कागदपत्रे लागतील, त्यातील ${mandatory} अनिवार्य. तयारी गुणांकासाठी ती "कागदपत्रे" पृष्ठावर अपलोड करा.`,
      }) + sourceLine(l, scheme),
    response_type: 'document_checklist',
    data: docs,
    requires_action: true,
    action_type: 'upload_document',
    suggested_followups: [FOLLOWUPS.apply[l], FOLLOWUPS.benefits[l]],
    workflow_step: 'CHECKLIST',
    active_scheme: { id: scheme.id, scheme_code: scheme.scheme_code, name: scheme.name },
  });
}

function applyReply(scheme: Scheme, profile: UserProfile, l: Lang, tools: string[], respond: Responder): AgentResponse {
  tools.push('get_application_guide');
  const r = evaluateScheme(scheme as never, profile, undefined, l);
  const guide: ApplicationGuideData = {
    scheme_id: scheme.id,
    scheme_code: scheme.scheme_code,
    scheme_name: scheme.name,
    official_url: scheme.official_url,
    application_url: scheme.application_url || scheme.official_url,
    steps: [
      pick(l, { en: 'Check eligibility and keep your documents ready.', hi: 'पात्रता जाँचें और दस्तावेज़ तैयार रखें।', mr: 'पात्रता तपासा आणि कागदपत्रे तयार ठेवा.' }),
      pick(l, { en: 'Review the pre-filled details in Applications and confirm them.', hi: 'आवेदन पेज में पहले से भरे विवरण जाँचकर पुष्टि करें।', mr: 'अर्ज पृष्ठावरील आधीच भरलेले तपशील तपासून खात्री करा.' }),
      pick(l, { en: 'Open the official portal and submit. OTP, CAPTCHA and Aadhaar e-KYC stay with you.', hi: 'आधिकारिक पोर्टल खोलकर आवेदन जमा करें। OTP, CAPTCHA और आधार e-KYC आपके पास रहते हैं।', mr: 'अधिकृत पोर्टल उघडून अर्ज सादर करा. OTP, CAPTCHA आणि आधार e-KYC तुमच्याकडेच राहतात.' }),
      pick(l, { en: 'Save the official reference number on the Track page.', hi: 'आधिकारिक संदर्भ क्रमांक "ट्रैक" पेज पर सहेजें।', mr: 'अधिकृत संदर्भ क्रमांक "ट्रॅक" पृष्ठावर जतन करा.' }),
    ],
    offline_procedure: pick(l, { en: 'Offline: visit your nearest Common Service Centre (CSC) with your documents.', hi: 'ऑफ़लाइन: दस्तावेज़ों के साथ नज़दीकी कॉमन सर्विस सेंटर (CSC) जाएँ।', mr: 'ऑफलाइन: कागदपत्रांसह जवळच्या कॉमन सर्व्हिस सेंटरला (CSC) भेट द्या.' }),
    citizen_eligibility_status: r.result,
    citizen_eligibility_notes: r.explanation,
  };
  return respond({
    message: pick(l, { en: `Here is how to apply for ${scheme.short_title || scheme.name}. I never submit anything without your explicit confirmation.`, hi: `${scheme.short_title || scheme.name} के लिए आवेदन का तरीका। आपकी स्पष्ट पुष्टि के बिना मैं कुछ भी जमा नहीं करता।`, mr: `${scheme.short_title || scheme.name} साठी अर्ज कसा करावा ते येथे. तुमच्या स्पष्ट संमतीशिवाय मी काहीही सादर करत नाही.` }) + sourceLine(l, scheme),
    response_type: 'application_guide',
    data: guide,
    suggested_followups: [FOLLOWUPS.docs[l], FOLLOWUPS.benefits[l]],
    workflow_step: 'PRE-FILL',
    active_scheme: { id: scheme.id, scheme_code: scheme.scheme_code, name: scheme.name },
  });
}

function benefitsReply(scheme: Scheme, l: Lang, tools: string[], respond: Responder): AgentResponse {
  tools.push('get_scheme_benefits');
  const data: BenefitsInfoData = { scheme_id: scheme.id, scheme_code: scheme.scheme_code, scheme_name: scheme.name, benefits: scheme.benefits, official_url: scheme.official_url };
  return respond({
    message: `${scheme.name}\n${scheme.benefits}${sourceLine(l, scheme)}`,
    response_type: 'benefits_info',
    data,
    suggested_followups: [FOLLOWUPS.docs[l], FOLLOWUPS.apply[l]],
    active_scheme: { id: scheme.id, scheme_code: scheme.scheme_code, name: scheme.name },
  });
}
