import type {
  EligibilityConditionResult,
  EligibilityResult,
  Scheme,
  UserProfile,
} from '@/types';

/**
 * Client-side port of backend/app/eligibility/engine.py.
 * Deterministic tri-state evaluation (pass / fail / unknown), no eval, no LLM.
 * Used only in offline demo mode; live mode always uses the FastAPI engine.
 */

export type Lang = 'en' | 'hi' | 'mr';
type Tri = true | false | null;

interface Node {
  all?: Node[];
  any?: Node[];
  field?: string;
  operator?: string;
  value?: unknown;
  [k: string]: unknown;
}

export const FIELD_LABELS: Record<string, Record<Lang, string>> = {
  age: { en: 'Age', hi: 'आयु', mr: 'वय' },
  applicant_age: { en: 'Applicant age', hi: 'आवेदक की आयु', mr: 'अर्जदाराचे वय' },
  gender: { en: 'Gender', hi: 'लिंग', mr: 'लिंग' },
  applicant_gender: { en: 'Applicant gender', hi: 'आवेदक का लिंग', mr: 'अर्जदाराचे लिंग' },
  state: { en: 'State', hi: 'राज्य', mr: 'राज्य' },
  annual_income: { en: 'Annual family income', hi: 'वार्षिक पारिवारिक आय', mr: 'वार्षिक कौटुंबिक उत्पन्न' },
  is_rural: { en: 'Rural resident', hi: 'ग्रामीण निवासी', mr: 'ग्रामीण रहिवासी' },
  is_urban_resident: { en: 'Urban resident', hi: 'शहरी निवासी', mr: 'शहरी रहिवासी' },
  is_farmer: { en: 'Farmer', hi: 'किसान', mr: 'शेतकरी' },
  is_landholding_farmer: { en: 'Owns cultivable land', hi: 'कृषि भूमि का स्वामित्व', mr: 'शेतजमिनीची मालकी' },
  is_institutional_landholder: { en: 'Institutional landholder', hi: 'संस्थागत भूमिधारक', mr: 'संस्थात्मक जमीनधारक' },
  is_income_tax_payer: { en: 'Income tax payer', hi: 'आयकरदाता', mr: 'आयकरदाता' },
  is_student: { en: 'Student', hi: 'विद्यार्थी', mr: 'विद्यार्थी' },
  is_artisan: { en: 'Artisan / craftsperson', hi: 'कारीगर', mr: 'कारागीर' },
  is_street_vendor: { en: 'Street vendor', hi: 'स्ट्रीट वेंडर', mr: 'रस्त्यावरील विक्रेता' },
  has_vending_certificate_or_lor: { en: 'Vending certificate / LoR', hi: 'वेंडिंग प्रमाणपत्र / LoR', mr: 'विक्री प्रमाणपत्र / LoR' },
  has_pucca_house: { en: 'Owns a pucca house', hi: 'पक्का मकान', mr: 'पक्के घर' },
  owns_pucca_house_in_india: { en: 'Owns a pucca house in India', hi: 'भारत में पक्का मकान', mr: 'भारतात पक्के घर' },
  is_secc_deprived_family: { en: 'SECC-deprived family', hi: 'SECC अभावग्रस्त परिवार', mr: 'SECC वंचित कुटुंब' },
  has_existing_lpg_connection: { en: 'Existing LPG connection', hi: 'मौजूदा एलपीजी कनेक्शन', mr: 'विद्यमान एलपीजी जोडणी' },
  land_size_hectares: { en: 'Land size (hectares)', hi: 'भूमि (हेक्टेयर)', mr: 'जमीन (हेक्टर)' },
  caste_category: { en: 'Social category', hi: 'सामाजिक श्रेणी', mr: 'सामाजिक प्रवर्ग' },
};

/** Follow-up questions the assistant asks when a field is unknown. */
export const FIELD_QUESTIONS: Record<string, Record<Lang, string>> = {
  is_landholding_farmer: {
    en: 'Do you or your family own cultivable agricultural land?',
    hi: 'क्या आपके या आपके परिवार के नाम पर कृषि योग्य भूमि है?',
    mr: 'तुमच्या किंवा तुमच्या कुटुंबाच्या नावावर शेतजमीन आहे का?',
  },
  is_income_tax_payer: {
    en: 'Did you or anyone in your household pay income tax last year?',
    hi: 'क्या आपने या आपके परिवार के किसी सदस्य ने पिछले वर्ष आयकर दिया था?',
    mr: 'तुम्ही किंवा कुटुंबातील कोणी गेल्या वर्षी आयकर भरला होता का?',
  },
  is_street_vendor: {
    en: 'Are you a street vendor or hawker?',
    hi: 'क्या आप स्ट्रीट वेंडर या फेरीवाले हैं?',
    mr: 'तुम्ही रस्त्यावरील विक्रेते / फेरीवाले आहात का?',
  },
  has_vending_certificate_or_lor: {
    en: 'Do you have a Certificate of Vending or Letter of Recommendation from your urban local body?',
    hi: 'क्या आपके पास नगर निकाय से वेंडिंग प्रमाणपत्र या सिफारिश पत्र (LoR) है?',
    mr: 'तुमच्याकडे नगरपालिकेचे विक्री प्रमाणपत्र किंवा शिफारस पत्र (LoR) आहे का?',
  },
  owns_pucca_house_in_india: {
    en: 'Does your family own a pucca (permanent) house anywhere in India?',
    hi: 'क्या आपके परिवार के पास भारत में कहीं भी पक्का मकान है?',
    mr: 'तुमच्या कुटुंबाकडे भारतात कुठेही पक्के घर आहे का?',
  },
  has_pucca_house: {
    en: 'Do you own a pucca (permanent) house?',
    hi: 'क्या आपके पास पक्का मकान है?',
    mr: 'तुमच्याकडे पक्के घर आहे का?',
  },
  is_secc_deprived_family: {
    en: 'Is your family on the SECC 2011 deprived list or the RSBY/PM-JAY eligible list?',
    hi: 'क्या आपका परिवार SECC 2011 अभावग्रस्त सूची या RSBY/PM-JAY पात्र सूची में है?',
    mr: 'तुमचे कुटुंब SECC 2011 वंचित यादीत किंवा RSBY/PM-JAY पात्र यादीत आहे का?',
  },
  has_existing_lpg_connection: {
    en: 'Does anyone in your household already have an LPG connection?',
    hi: 'क्या आपके घर में पहले से किसी के नाम एलपीजी कनेक्शन है?',
    mr: 'तुमच्या घरात आधीपासून कोणाच्या नावावर एलपीजी जोडणी आहे का?',
  },
  is_artisan: {
    en: 'Do you work in a traditional craft or artisan trade?',
    hi: 'क्या आप पारंपरिक शिल्प या कारीगरी का काम करते हैं?',
    mr: 'तुम्ही पारंपरिक हस्तकला / कारागिरीचे काम करता का?',
  },
  is_student: {
    en: 'Are you currently an enrolled student?',
    hi: 'क्या आप वर्तमान में नामांकित छात्र हैं?',
    mr: 'तुम्ही सध्या नोंदणीकृत विद्यार्थी आहात का?',
  },
  is_farmer: {
    en: 'Are you a farmer or cultivator?',
    hi: 'क्या आप किसान या काश्तकार हैं?',
    mr: 'तुम्ही शेतकरी आहात का?',
  },
};

const BOOL_TRUE = ['yes', 'y', 'true', 'haan', 'han', 'ha', 'हाँ', 'हां', 'हो', 'होय', 'आहे', 'है'];
const BOOL_FALSE = ['no', 'n', 'false', 'nahi', 'nahin', 'नहीं', 'नही', 'नाही', 'नाहीं', 'नको'];

export function parseYesNo(text: string): boolean | null {
  const t = text.trim().toLowerCase().replace(/[.!?।]+$/g, '');
  if (BOOL_TRUE.includes(t)) return true;
  if (BOOL_FALSE.includes(t)) return false;
  return null;
}

function calcAge(dob?: string): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

/** Resolve a rule field from the profile. Returns [value, present]. */
export function extractField(
  field: string,
  p: UserProfile | null,
  override?: Record<string, unknown>
): [unknown, boolean] {
  if (override && field in override) {
    const v = override[field];
    return [v, v !== null && v !== undefined];
  }
  if (!p) return [null, false];
  const pd = (p.profile_data || {}) as Record<string, unknown>;
  const occ = (p.occupation || '').trim().toLowerCase();
  const have = (v: unknown): [unknown, boolean] => [v, v !== null && v !== undefined && v !== ''];

  switch (field) {
    case 'age':
    case 'applicant_age': {
      if (pd[field] != null) return [pd[field], true];
      const a = calcAge(p.date_of_birth);
      return a === null ? [null, false] : [a, true];
    }
    case 'gender':
    case 'applicant_gender':
      return p.gender ? [p.gender.trim().toLowerCase(), true] : have(pd.applicant_gender && String(pd.applicant_gender).toLowerCase());
    case 'is_urban_resident':
    case 'is_urban':
      if (pd[field] != null) return [pd[field], true];
      return p.residence_type ? [p.residence_type === 'urban', true] : [null, false];
    case 'is_rural':
    case 'is_rural_resident':
      if (pd[field] != null) return [pd[field], true];
      return p.residence_type ? [p.residence_type === 'rural', true] : [null, false];
    case 'annual_income':
    case 'annual_family_income':
      if (p.annual_family_income != null) return [p.annual_family_income, true];
      return have(pd[field]);
    case 'is_farmer':
      if (pd.is_farmer != null) return [pd.is_farmer, true];
      return occ ? [occ === 'farmer', true] : [null, false];
    case 'is_student':
      if (pd.is_student != null) return [pd.is_student, true];
      return occ ? [occ === 'student', true] : [null, false];
    case 'is_artisan':
      if (pd.is_artisan != null) return [pd.is_artisan, true];
      return occ ? [['artisan', 'craftsman'].includes(occ), true] : [null, false];
    case 'is_landholding_farmer': {
      if (pd.is_landholding_farmer != null) return [Boolean(pd.is_landholding_farmer), true];
      if (occ === 'farmer') {
        const acres = pd.land_holding_acres ?? pd.land_size_hectares;
        return acres != null ? [Number(acres) > 0, true] : [true, true];
      }
      return occ ? [false, true] : [null, false];
    }
    case 'land_size_hectares': {
      if (pd.land_size_hectares != null) return [pd.land_size_hectares, true];
      if (pd.land_holding_acres != null) return [Math.round(Number(pd.land_holding_acres) * 0.404686 * 100) / 100, true];
      return [null, false];
    }
    case 'caste_category':
      return pd.caste_category ? [String(pd.caste_category).trim().toLowerCase(), true] : [null, false];
    case 'is_income_tax_payer':
      if (pd.is_income_tax_payer != null) return [pd.is_income_tax_payer, true];
      return p.annual_family_income != null ? [p.annual_family_income > 300000, true] : [null, false];
    case 'is_institutional_landholder':
      return pd.is_institutional_landholder != null ? [pd.is_institutional_landholder, true] : [false, true];
    case 'state':
      return p.state ? [p.state.trim().toLowerCase(), true] : [null, false];
    default:
      return have(typeof pd[field] === 'string' ? String(pd[field]).trim().toLowerCase() : pd[field]);
  }
}

function toBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (['true', '1', 'yes'].includes(s)) return true;
    if (['false', '0', 'no'].includes(s)) return false;
  }
  throw new Error('not a boolean');
}

function compare(op: string, actual: unknown, expected: unknown): boolean {
  if (op === 'equals' || op === 'not_equals') {
    let eq: boolean;
    if (typeof actual === 'boolean' || typeof expected === 'boolean') eq = toBool(actual) === toBool(expected);
    else if (typeof actual === 'string' && typeof expected === 'string') eq = actual.trim().toLowerCase() === expected.trim().toLowerCase();
    else eq = Number(actual) === Number(expected);
    return op === 'equals' ? eq : !eq;
  }
  const a = Number(actual);
  const e = Number(expected);
  if (Number.isNaN(a) || Number.isNaN(e)) throw new Error('not numeric');
  switch (op) {
    case 'greater_than': return a > e;
    case 'greater_than_or_equal': return a >= e;
    case 'less_than': return a < e;
    case 'less_than_or_equal': return a <= e;
    default: throw new Error(`unsupported operator ${op}`);
  }
}

const OP_TEXT: Record<string, Record<Lang, string>> = {
  equals: { en: 'must be', hi: 'होना चाहिए', mr: 'असणे आवश्यक' },
  not_equals: { en: 'must not be', hi: 'नहीं होना चाहिए', mr: 'नसावे' },
  greater_than: { en: 'must be more than', hi: 'इससे अधिक होना चाहिए', mr: 'यापेक्षा जास्त असावे' },
  greater_than_or_equal: { en: 'must be at least', hi: 'कम से कम होना चाहिए', mr: 'किमान असावे' },
  less_than: { en: 'must be less than', hi: 'इससे कम होना चाहिए', mr: 'यापेक्षा कमी असावे' },
  less_than_or_equal: { en: 'must be at most', hi: 'अधिकतम होना चाहिए', mr: 'कमाल असावे' },
};

function show(v: unknown, lang: Lang): string {
  if (typeof v === 'boolean') return v ? (lang === 'en' ? 'Yes' : lang === 'hi' ? 'हाँ' : 'होय') : (lang === 'en' ? 'No' : lang === 'hi' ? 'नहीं' : 'नाही');
  if (v === null || v === undefined) return '—';
  return String(v);
}

function evalLeaf(node: Node, p: UserProfile | null, override: Record<string, unknown> | undefined, lang: Lang): { status: Tri; res: EligibilityConditionResult } {
  const field = node.field as string;
  const operator = node.operator as string;
  const [value, present] = extractField(field, p, override);
  const label = FIELD_LABELS[field]?.[lang] ?? field.replace(/_/g, ' ');
  const opText = OP_TEXT[operator]?.[lang] ?? operator;
  const rule = `${label} ${opText} ${show(node.value, lang)}`;
  if (!present) {
    return {
      status: null,
      res: {
        field, operator, expected_value: node.value, actual_value: null, passed: null,
        explanation: lang === 'en' ? `${rule}. Your value is not known yet.` : lang === 'hi' ? `${rule}। आपका विवरण अभी उपलब्ध नहीं है।` : `${rule}. तुमची माहिती अद्याप उपलब्ध नाही.`,
      },
    };
  }
  let passed: boolean;
  try {
    passed = compare(operator, value, node.value);
  } catch {
    return {
      status: null,
      res: { field, operator, expected_value: node.value, actual_value: value, passed: null, explanation: `${rule}. Could not be evaluated.` },
    };
  }
  const mark = passed ? '✓' : '✗';
  return {
    status: passed,
    res: {
      field, operator, expected_value: node.value, actual_value: value, passed,
      explanation: `${mark} ${rule} — ${lang === 'en' ? 'yours' : lang === 'hi' ? 'आपका' : 'तुमचे'}: ${show(value, lang)}`,
    },
  };
}

function evalNode(node: Node, p: UserProfile | null, override: Record<string, unknown> | undefined, lang: Lang): { status: Tri; leaves: EligibilityConditionResult[] } {
  if (node.all || node.any) {
    const isAll = Boolean(node.all);
    const kids = (node.all || node.any) as Node[];
    const statuses: Tri[] = [];
    const leaves: EligibilityConditionResult[] = [];
    for (const k of kids) {
      const r = evalNode(k, p, override, lang);
      statuses.push(r.status);
      leaves.push(...r.leaves);
    }
    let status: Tri;
    if (isAll) status = statuses.includes(false) ? false : statuses.every((s) => s === true) ? true : null;
    else status = statuses.includes(true) ? true : statuses.every((s) => s === false) ? false : null;
    return { status, leaves };
  }
  const r = evalLeaf(node, p, override, lang);
  return { status: r.status, leaves: [r.res] };
}

export function evaluateScheme(scheme: Scheme & { eligibility_criteria?: Node }, profile: UserProfile | null, override?: Record<string, unknown>, lang?: Lang): EligibilityResult {
  const l: Lang = lang || profile?.preferred_language || 'en';
  const criteria = scheme.eligibility_criteria as (Node & { is_authoritative?: boolean; is_provisional?: boolean; criteria_complete?: boolean; limitations?: string }) | undefined;
  const base = {
    scheme_id: scheme.id,
    scheme_code: scheme.scheme_code,
    scheme_name: scheme.name,
    evaluated_at: new Date().toISOString(),
    rule_version: 1,
    rule_version_id: `${scheme.scheme_code}-rules-v1`,
  };
  if (!criteria || (!criteria.all && !criteria.any)) {
    return {
      ...base, result: 'insufficient_information', overall_status: 'UNKNOWN', eligible: null, is_authoritative: false,
      is_provisional: true, criteria_complete: false, condition_results: [], missing_fields: [],
      explanation: 'Eligibility cannot be determined: no structured criteria are defined for this scheme.',
    };
  }
  const verified = scheme.scheme_status === 'active' && (scheme.source_evidence || []).every((e) => e.verification_status === 'verified');
  const isAuth = verified && Boolean(criteria.is_authoritative);
  const complete = Boolean(criteria.criteria_complete);
  const { status, leaves } = evalNode(criteria, profile, override, l);
  const matched = leaves.filter((c) => c.passed === true);
  const failed = leaves.filter((c) => c.passed === false);
  const unknown = leaves.filter((c) => c.passed === null);
  const missing = Array.from(new Set(unknown.map((c) => c.field)));
  const name = scheme.short_title || scheme.name;

  let result: EligibilityResult['result'];
  let eligible: boolean | null;
  let overall: 'PASS' | 'FAIL' | 'UNKNOWN';
  let explanation: string;
  if (status === true && complete && isAuth) {
    result = 'eligible'; eligible = true; overall = 'PASS';
    explanation = l === 'en' ? `You meet all ${matched.length} published criteria for ${name}.` : l === 'hi' ? `आप ${name} की सभी ${matched.length} प्रकाशित शर्तें पूरी करते हैं।` : `तुम्ही ${name} च्या सर्व ${matched.length} प्रकाशित अटी पूर्ण करता.`;
  } else if (status === true) {
    result = 'potentially_eligible'; eligible = null; overall = 'UNKNOWN';
    explanation = l === 'en' ? `You meet all ${matched.length} modelled criteria for ${name}, but the full statutory rules are not completely modelled${criteria.limitations ? ` (${criteria.limitations})` : ''}. Final decision rests with the authority.` : l === 'hi' ? `आप ${name} की सभी ${matched.length} जांची गई शर्तें पूरी करते हैं, पर पूरे वैधानिक नियम अभी पूरी तरह मॉडल नहीं हैं। अंतिम निर्णय संबंधित प्राधिकरण का होगा।` : `तुम्ही ${name} च्या सर्व ${matched.length} तपासलेल्या अटी पूर्ण करता, पण संपूर्ण वैधानिक नियम अद्याप पूर्णपणे समाविष्ट नाहीत. अंतिम निर्णय संबंधित प्राधिकरणाचा.`;
  } else if (status === false) {
    result = 'not_eligible'; eligible = false; overall = 'FAIL';
    const f = failed.map((c) => FIELD_LABELS[c.field]?.[l] ?? c.field).join(', ');
    explanation = l === 'en' ? `Not eligible for ${name}. Criteria not met: ${f}.` : l === 'hi' ? `आप ${name} के लिए पात्र नहीं हैं। पूरी न होने वाली शर्तें: ${f}।` : `तुम्ही ${name} साठी पात्र नाही. पूर्ण न झालेल्या अटी: ${f}.`;
  } else {
    eligible = null; overall = 'UNKNOWN';
    result = matched.length > 0 ? 'potentially_eligible' : 'insufficient_information';
    explanation = l === 'en' ? `${matched.length > 0 ? `You meet ${matched.length} criteria so far, but` : 'Not enough information:'} ${missing.length} detail(s) are needed for a decision.` : l === 'hi' ? `${matched.length > 0 ? `आप अभी तक ${matched.length} शर्तें पूरी करते हैं, पर` : 'जानकारी अधूरी:'} निर्णय के लिए ${missing.length} विवरण चाहिए।` : `${matched.length > 0 ? `तुम्ही आतापर्यंत ${matched.length} अटी पूर्ण करता, पण` : 'माहिती अपुरी:'} निर्णयासाठी ${missing.length} तपशील आवश्यक.`;
  }
  return {
    ...base, result, overall_status: overall, eligible, is_authoritative: isAuth,
    is_provisional: !isAuth || Boolean(criteria.is_provisional), criteria_complete: complete,
    limitations: criteria.limitations, matched_conditions: matched, failed_conditions: failed, unknown_conditions: unknown,
    condition_results: leaves, missing_fields: missing, explanation,
  };
}
