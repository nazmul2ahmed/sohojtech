'use strict';

let chamberLookupTimer = null;
let chamberLookupRequest = 0;
let chamberListRequest = 0;
let chamberSaving = false;
let chamberSelectedDate = '';
let chamberFollowupFilter = 'all';
let chamberRecentFilter = 'all';
let chamberVisitData = { date: '', dayVisits: [], followups: [], recent: [] };
let chamberEditingVisitId = null;
let chamberManagerCanEditFee = false;
let chamberPrescriptionDraft = [];
let chamberPatientSearch = '';
let chamberPatientFilter = 'all';
let chamberSelectedPatientKey = '';

const CHAMBER_CATEGORIES = ['Ortho', 'General', 'Procedure'];
const HOMECARE_CATEGORIES = ['General HomeCare', 'Saline & Cannulation', 'Wound & Stitch Care', 'Catheter / NG Tube', 'Sample & Diagnostic', 'Diabetic Foot Care'];
const ALL_CHAMBER_CATEGORIES = [...new Set([...CHAMBER_CATEGORIES, ...HOMECARE_CATEGORIES])];
const DEFAULT_CHAMBER_REFERRAL_PARTNERS = [
  { name: 'উপজেলা স্বাস্থ্য কমপ্লেক্স', role: 'both' },
  { name: 'সদর হাসপাতাল', role: 'both' },
  { name: 'স্থানীয় ডায়াগনস্টিক ল্যাব', role: 'outbound' },
  { name: 'ফিজিওথেরাপি সেন্টার', role: 'outbound' },
];
const DEFAULT_CHAMBER_VITALS_FIELDS = [
  { key: 'BP', label: 'BP', placeholder: '120/80 mmHg' },
  { key: 'Pulse', label: 'Pulse', placeholder: '76 /min' },
  { key: 'Temp', label: 'Temp', placeholder: '98.4 °F' },
  { key: 'SpO2', label: 'SpO2', placeholder: '98%' },
  { key: 'RBS', label: 'RBS', placeholder: 'mmol/L বা mg/dL' },
];
const CHAMBER_CONFIG_STORAGE_KEY = 'sohojtech_chamber_custom_lists_v1';

function normalizeVitalsFieldsList(rawList) {
  const source = Array.isArray(rawList) ? rawList : DEFAULT_CHAMBER_VITALS_FIELDS;
  const seen = new Set();
  const out = [];
  source.forEach(item => {
    if (!item) return;
    let label = '';
    let placeholder = '';
    if (typeof item === 'string') {
      label = item.trim();
    } else if (typeof item === 'object') {
      label = String(item.label || item.key || item.name || '').trim();
      placeholder = String(item.placeholder || '').trim();
    }
    if (!label) return;
    const normKey = label.toLowerCase();
    if (seen.has(normKey)) return;
    seen.add(normKey);
    out.push({
      key: label,
      label,
      placeholder: placeholder || `${label} মান`,
    });
  });
  return out.length ? out : DEFAULT_CHAMBER_VITALS_FIELDS.map(x => ({ ...x }));
}

function normalizeReferralRole(role) {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'inbound' || r === 'outbound' || r === 'both') return r;
  return 'both';
}

function normalizeReferralPartnerList(rawList, fallbackList) {
  const source = Array.isArray(rawList) ? rawList : fallbackList;
  const map = new Map();
  source.forEach(entry => {
    if (!entry) return;
    let name = '';
    let role = 'both';
    if (typeof entry === 'string') {
      name = entry.trim();
      role = 'both';
    } else if (typeof entry === 'object') {
      name = String(entry.name || entry.label || '').trim();
      role = normalizeReferralRole(entry.role);
    }
    if (!name) return;
    if (map.has(name)) {
      const prevRole = map.get(name);
      if (prevRole !== role) map.set(name, 'both');
    } else {
      map.set(name, role);
    }
  });
  if (!map.size && Array.isArray(fallbackList)) {
    fallbackList.forEach(item => {
      const n = String(item.name || item).trim();
      if (n) map.set(n, normalizeReferralRole(item.role));
    });
  }
  return Array.from(map.entries()).map(([name, role]) => ({ name, role }));
}

const DEFAULT_CHAMBER_PRESCRIPTION_PRESETS = {
  dose: ['1 tab', '1/2 tab', '5 ml', '10 ml'],
  frequency: ['OD', 'BD', 'TDS', 'QHS', 'SOS'],
  duration: ['3 দিন', '5 দিন', '7 দিন', '14 দিন', '1 মাস'],
  instruction: ['খাবার পর', 'খাবার আগে', 'রাতে শোয়ার আগে', 'প্রয়োজনে'],
};

function getChamberPrescriptionPresets(kind) {
  const k = ['dose', 'frequency', 'duration', 'instruction'].includes(kind) ? kind : 'dose';
  const cfg = loadChamberCustomConfig();
  const list = cfg.prescriptionPresets && Array.isArray(cfg.prescriptionPresets[k])
    ? cfg.prescriptionPresets[k]
    : DEFAULT_CHAMBER_PRESCRIPTION_PRESETS[k];
  return list.slice();
}

function addChamberPrescriptionPresetPill(kind, inputId, refreshFnName) {
  const k = ['dose', 'frequency', 'duration', 'instruction'].includes(kind) ? kind : 'dose';
  const input = document.getElementById(inputId);
  const val = String(input?.value || '').trim();
  if (!val) return toast('আগে কুইক-পিলের মান লিখুন।', 'w');
  const cfg = loadChamberCustomConfig();
  cfg.prescriptionPresets = cfg.prescriptionPresets || {
    dose: DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.dose.slice(),
    frequency: DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.frequency.slice(),
    duration: DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.duration.slice(),
    instruction: DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.instruction.slice(),
  };
  if (!cfg.prescriptionPresets[k].includes(val)) {
    cfg.prescriptionPresets[k].push(val);
    saveChamberCustomConfig(cfg);
  }
  if (input) input.value = '';
  if (refreshFnName && typeof window[refreshFnName] === 'function') {
    window[refreshFnName]();
  }
  toast('কুইক-পিল যোগ হয়েছে।', 's');
}

function removeChamberPrescriptionPresetPill(kind, pillVal, refreshFnName) {
  const k = ['dose', 'frequency', 'duration', 'instruction'].includes(kind) ? kind : 'dose';
  const cfg = loadChamberCustomConfig();
  const base = (cfg.prescriptionPresets && Array.isArray(cfg.prescriptionPresets[k]))
    ? cfg.prescriptionPresets[k]
    : DEFAULT_CHAMBER_PRESCRIPTION_PRESETS[k].slice();
  const next = base.filter(x => x !== pillVal);
  if (!next.length) return toast('অন্তত একটি কুইক-পিল রাখা দরকার।', 'w');
  cfg.prescriptionPresets = cfg.prescriptionPresets || {};
  cfg.prescriptionPresets[k] = next;
  saveChamberCustomConfig(cfg);
  if (refreshFnName && typeof window[refreshFnName] === 'function') {
    window[refreshFnName]();
  }
  toast('কুইক-পিল বাদ দেওয়া হয়েছে।', 's');
}

function renderChamberPrescriptionPillRow(kind, targetInputId, refreshFnName, options = {}) {
  const k = ['dose', 'frequency', 'duration', 'instruction'].includes(kind) ? kind : 'dose';
  const labelMap = {
    dose: 'ডোজ পিল',
    frequency: 'ফ্রিকোয়েন্সি পিল',
    duration: 'সময়কাল পিল',
    instruction: 'নির্দেশনা পিল',
  };
  const pills = getChamberPrescriptionPresets(k);
  const addInputId = `chamber-pill-add-${k}-${String(targetInputId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const pillHtml = pills.map(v => `
    <span class="inline-flex items-center rounded-full border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 overflow-hidden">
      <button type="button" onclick="quickFillChamberPrescriptionField('${k}','${esc(v)}','${esc(targetInputId)}')" class="px-2 py-0.5 text-[10px] text-slate-700 dark:text-slate-200 hover:text-brand">${esc(v)}</button>
      <button type="button" onclick="removeChamberPrescriptionPresetPill('${k}','${esc(v)}','${esc(refreshFnName || '')}')" class="pr-1.5 pl-0.5 py-0.5 text-[10px] text-slate-400 hover:text-rose-600" title="পিল বাদ দিন">&times;</button>
    </span>`).join('');
  if (options.compact) {
    return `<div class="flex flex-wrap items-center gap-1 mt-1">${pillHtml}</div>`;
  }
  return `
    <div class="space-y-1">
      <div class="text-[10px] font-semibold text-slate-400">${labelMap[k]}</div>
      <div class="flex flex-wrap gap-1">${pillHtml}</div>
      <div class="flex gap-1.5">
        <input id="${addInputId}" type="text" maxlength="60" placeholder="নতুন ${labelMap[k]} লিখুন"
          class="flex-1 min-w-[120px] px-2 py-1 text-[11px] border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
        <button type="button" onclick="addChamberPrescriptionPresetPill('${k}','${addInputId}','${esc(refreshFnName || '')}')"
          class="px-2 py-1 text-[11px] font-semibold rounded bg-slate-800 dark:bg-slate-600 text-white">+ যোগ</button>
      </div>
    </div>`;
}

function loadChamberCustomConfig() {
  const fallback = {
    chamberCategories: CHAMBER_CATEGORIES.slice(),
    homecareCategories: HOMECARE_CATEGORIES.slice(),
    referralPartners: normalizeReferralPartnerList(DEFAULT_CHAMBER_REFERRAL_PARTNERS, DEFAULT_CHAMBER_REFERRAL_PARTNERS),
    chamberNoteChips: CHAMBER_NOTE_CHIPS.chamber.slice(),
    homecareNoteChips: CHAMBER_NOTE_CHIPS.home_service.slice(),
    vitalsFields: normalizeVitalsFieldsList(DEFAULT_CHAMBER_VITALS_FIELDS),
  };
  try {
    const raw = localStorage.getItem(CHAMBER_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const cleanArr = (arr, def) => {
      if (!Array.isArray(arr)) return def.slice();
      const cleaned = arr.map(x => String(x || '').trim()).filter(Boolean);
      return cleaned.length ? [...new Set(cleaned)] : def.slice();
    };
    const pSrc = parsed.prescriptionPresets && typeof parsed.prescriptionPresets === 'object' ? parsed.prescriptionPresets : {};
    return {
      chamberCategories: cleanArr(parsed.chamberCategories, fallback.chamberCategories),
      homecareCategories: cleanArr(parsed.homecareCategories, fallback.homecareCategories),
      referralPartners: normalizeReferralPartnerList(parsed.referralPartners, fallback.referralPartners),
      chamberNoteChips: cleanArr(parsed.chamberNoteChips, fallback.chamberNoteChips),
      homecareNoteChips: cleanArr(parsed.homecareNoteChips, fallback.homecareNoteChips),
      vitalsFields: normalizeVitalsFieldsList(parsed.vitalsFields),
      prescriptionPresets: {
        dose: cleanArr(pSrc.dose, DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.dose),
        frequency: cleanArr(pSrc.frequency, DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.frequency),
        duration: cleanArr(pSrc.duration, DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.duration),
        instruction: cleanArr(pSrc.instruction, DEFAULT_CHAMBER_PRESCRIPTION_PRESETS.instruction),
      },
    };
  } catch (_) {
    return fallback;
  }
}

function saveChamberCustomConfig(cfg) {
  try {
    localStorage.setItem(CHAMBER_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch (_) {}
}

function getChamberCategoriesForDomain(domain, extraVal) {
  const cfg = loadChamberCustomConfig();
  const base = domain === 'home_service' ? cfg.homecareCategories : cfg.chamberCategories;
  const extra = String(extraVal || '').trim();
  return extra && !base.includes(extra) ? [...base, extra] : base.slice();
}

function getChamberReferralPartners(directionFilter, extraVal) {
  const cfg = loadChamberCustomConfig();
  const dir = ['inbound', 'outbound'].includes(directionFilter) ? directionFilter : 'all';
  const filtered = cfg.referralPartners
    .filter(item => dir === 'all' || item.role === 'both' || item.role === dir)
    .map(item => item.name);
  const extra = String(extraVal || '').trim();
  return extra && !filtered.includes(extra) ? [...filtered, extra] : filtered;
}

function addChamberListItem(listKind, inputId, roleHint) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const val = String(input.value || '').trim();
  if (!val) return toast('আগে নাম বা নোট লিখুন।', 'w');
  const cfg = loadChamberCustomConfig();
  const domain = (document.getElementById('chamber-service-domain') && document.getElementById('chamber-service-domain').value) || 'chamber';
  const effectiveKind = listKind === 'note_active'
    ? (domain === 'home_service' ? 'note_homecare' : 'note_chamber')
    : listKind;

  if (effectiveKind === 'vitals_field') {
    const phInput = document.getElementById('new-vitals-placeholder-input') || document.getElementById('chamber-quick-vital-ph');
    const phVal = phInput ? String(phInput.value || '').trim() : '';
    const exists = cfg.vitalsFields.some(f => f.label.toLowerCase() === val.toLowerCase());
    if (!exists) {
      cfg.vitalsFields.push({
        key: val,
        label: val,
        placeholder: phVal || `${val} মান`,
      });
      saveChamberCustomConfig(cfg);
    }
    input.value = '';
    if (phInput) phInput.value = '';
    renderChamberVitalsFields();
    renderChamberCustomListManager();
    toast('নতুন ভাইটালস ফিল্ড যুক্ত হয়েছে।', 's');
    return;
  }

  if (effectiveKind === 'partner_inbound' || effectiveKind === 'partner_outbound' || effectiveKind === 'partner_both' || effectiveKind === 'partner') {
    const roleSelect = document.getElementById('new-referral-partner-role');
    const chosenRole = normalizeReferralRole(roleHint || (effectiveKind === 'partner_inbound' ? 'inbound' : (effectiveKind === 'partner_outbound' ? 'outbound' : (roleSelect ? roleSelect.value : 'both'))));
    const existing = cfg.referralPartners.find(item => item.name === val);
    if (existing) {
      existing.role = existing.role === chosenRole ? existing.role : 'both';
    } else {
      cfg.referralPartners.push({ name: val, role: chosenRole });
    }
    saveChamberCustomConfig(cfg);
    input.value = '';
    renderChamberReferralPartnerDatalist(val);
    renderChamberCustomListManager();
    toast('রেফারেল পার্টনার লিস্টে যুক্ত হয়েছে।', 's');
    return;
  }

  const key = effectiveKind === 'homecare'
    ? 'homecareCategories'
    : (effectiveKind === 'note_chamber'
      ? 'chamberNoteChips'
      : (effectiveKind === 'note_homecare' ? 'homecareNoteChips' : 'chamberCategories'));
  if (!cfg[key].includes(val)) {
    cfg[key].push(val);
    saveChamberCustomConfig(cfg);
  }
  input.value = '';
  if (effectiveKind === 'chamber' || effectiveKind === 'homecare') {
    renderChamberCategoryOptions(domain, val);
  }
  renderChamberCustomListManager();
  renderChamberNoteChips();
  toast('লিস্টে যুক্ত হয়েছে।', 's');
}

function removeChamberListItem(listKind, itemVal, targetRole) {
  const cfg = loadChamberCustomConfig();
  const domain = (document.getElementById('chamber-service-domain') && document.getElementById('chamber-service-domain').value) || 'chamber';

  if (listKind === 'vitals_field') {
    const nextFields = cfg.vitalsFields.filter(f => f.label !== itemVal);
    if (!nextFields.length) return toast('অন্তত একটি ভাইটালস ফিল্ড রাখা দরকার।', 'w');
    cfg.vitalsFields = nextFields;
    saveChamberCustomConfig(cfg);
    renderChamberVitalsFields();
    renderChamberCustomListManager();
    toast('ভাইটালস ফিল্ড বাদ দেওয়া হয়েছে।', 's');
    return;
  }

  if (listKind === 'partner_inbound' || listKind === 'partner_outbound' || listKind === 'partner') {
    const roleToRemove = targetRole || (listKind === 'partner_inbound' ? 'inbound' : (listKind === 'partner_outbound' ? 'outbound' : 'both'));
    const nextPartners = [];
    cfg.referralPartners.forEach(item => {
      if (item.name !== itemVal) {
        nextPartners.push(item);
        return;
      }
      if (item.role === 'both' && (roleToRemove === 'inbound' || roleToRemove === 'outbound')) {
        nextPartners.push({ name: item.name, role: roleToRemove === 'inbound' ? 'outbound' : 'inbound' });
      }
    });
    if (!nextPartners.length) return toast('অন্তত একটি রেফারেল পার্টনার রাখা দরকার।', 'w');
    cfg.referralPartners = nextPartners;
    saveChamberCustomConfig(cfg);
    renderChamberReferralPartnerDatalist();
    renderChamberCustomListManager();
    toast('রেফারেল লিস্ট থেকে বাদ দেওয়া হয়েছে।', 's');
    return;
  }

  const key = listKind === 'homecare'
    ? 'homecareCategories'
    : (listKind === 'note_chamber'
      ? 'chamberNoteChips'
      : (listKind === 'note_homecare' ? 'homecareNoteChips' : 'chamberCategories'));
  const next = cfg[key].filter(x => x !== itemVal);
  if (!next.length) return toast('অন্তত একটি আইটেম রাখা দরকার।', 'w');
  cfg[key] = next;
  saveChamberCustomConfig(cfg);
  if (listKind === 'chamber' || listKind === 'homecare') {
    renderChamberCategoryOptions(domain);
  }
  renderChamberCustomListManager();
  renderChamberNoteChips();
  toast('লিস্ট থেকে বাদ দেওয়া হয়েছে।', 's');
}

function renderChamberReferralPartnerDatalist(preferredVal) {
  const partnerInput = document.getElementById('chamber-referral-partner');
  if (!partnerInput) return;
  let dl = document.getElementById('chamber-referral-partner-options');
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = 'chamber-referral-partner-options';
    partnerInput.parentNode.appendChild(dl);
    partnerInput.setAttribute('list', 'chamber-referral-partner-options');
  }
  const dirVal = (document.getElementById('chamber-referral-direction') && document.getElementById('chamber-referral-direction').value) || 'all';
  const partners = getChamberReferralPartners(dirVal, preferredVal || partnerInput.value);
  dl.innerHTML = partners.map(pName => `<option value="${esc(pName)}"></option>`).join('');
}

function renderChamberCustomListManager() {
  const host = document.getElementById('chamber-custom-lists-panel');
  if (!host) return;
  const cfg = loadChamberCustomConfig();
  const inboundPartners = cfg.referralPartners.filter(x => x.role === 'inbound' || x.role === 'both');
  const outboundPartners = cfg.referralPartners.filter(x => x.role === 'outbound' || x.role === 'both');

  const renderSection = (title, kind, items, inputId, placeholder) => `
    <div class="border border-slate-200 dark:border-slate-700 rounded-lg p-3">
      <div class="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">${esc(title)}</div>
      <div class="flex gap-2 mb-2">
        <input id="${inputId}" type="text" placeholder="${esc(placeholder)}"
          class="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
        <button type="button" onclick="addChamberListItem('${kind}', '${inputId}')"
          class="px-3 py-1.5 text-xs font-semibold rounded-lg bg-brand text-white">যোগ</button>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${items.map(item => `
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
            ${esc(item)}
            <button type="button" onclick="removeChamberListItem('${kind}', '${esc(item)}')" class="text-rose-500 hover:text-rose-700 font-bold" title="বাদ দিন">&times;</button>
          </span>`).join('')}
      </div>
    </div>`;

  const renderPartnerRoleBox = (title, roleKey, listItems, inputId, placeholder) => `
    <div class="border border-slate-200 dark:border-slate-700 rounded-lg p-3">
      <div class="flex items-center justify-between gap-2 mb-2">
        <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">${esc(title)}</span>
        <span class="text-[10px] text-slate-400">উভয় দিকেও রাখা যায়</span>
      </div>
      <div class="flex gap-2 mb-2">
        <input id="${inputId}" type="text" placeholder="${esc(placeholder)}"
          class="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
        <button type="button" onclick="addChamberListItem('${roleKey === 'inbound' ? 'partner_inbound' : 'partner_outbound'}', '${inputId}', '${roleKey}')"
          class="px-3 py-1.5 text-xs font-semibold rounded-lg bg-brand text-white">যোগ</button>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${listItems.map(p => `
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
            ${esc(p.name)}${p.role === 'both' ? ' <em class="not-italic text-[10px] text-indigo-600 dark:text-indigo-300">(উভয়)</em>' : ''}
            <button type="button" onclick="removeChamberListItem('${roleKey === 'inbound' ? 'partner_inbound' : 'partner_outbound'}', '${esc(p.name)}', '${roleKey}')" class="text-rose-500 hover:text-rose-700 font-bold" title="বাদ দিন">&times;</button>
          </span>`).join('')}
      </div>
    </div>`;

  host.innerHTML = `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
      ${renderSection('চেম্বার সার্ভিস ক্যাটাগরি', 'chamber', cfg.chamberCategories, 'new-chamber-cat-input', 'যেমন: Dental, Eye')}
      ${renderSection('হোম সার্ভিস লিস্ট', 'homecare', cfg.homecareCategories, 'new-homecare-cat-input', 'যেমন: Nebulization')}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
      ${renderPartnerRoleBox('ইনবাউন্ড রেফারেল লিস্ট (যাদের থেকে আসে)', 'inbound', inboundPartners, 'new-inbound-partner-input', 'ডাক্তার / ক্লিনিক / হাসপাতালের নাম')}
      ${renderPartnerRoleBox('আউটগোয়িং রেফারেল লিস্ট (যাদের কাছে পাঠানো হয়)', 'outbound', outboundPartners, 'new-outbound-partner-input', 'হাসপাতাল / ল্যাব / কনসালট্যান্টের নাম')}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
      ${renderSection('দ্রুত নোট (চেম্বার)', 'note_chamber', cfg.chamberNoteChips, 'new-chamber-note-input', 'যেমন: BP Check, Follow-up 7d')}
      ${renderSection('দ্রুত নোট (হোম কেয়ার)', 'note_homecare', cfg.homecareNoteChips, 'new-homecare-note-input', 'যেমন: Dressing Done, Catheter Ok')}
    </div>
    <div class="border border-slate-200 dark:border-slate-700 rounded-lg p-3 mt-3">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">ভাইটালস ফিল্ড কাস্টমাইজেশন (চিকিৎসকের প্রয়োজন অনুযায়ী)</span>
        <span class="text-[11px] text-slate-400">BP, Pulse, Temp, SpO2, RBS সহ যেকোনো ফিল্ড তৈরি বা বাদ দিন</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
        <input id="new-vitals-field-input" type="text" maxlength="40" placeholder="ফিল্ডের নাম (যেমন: Weight, BMI)"
          class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
        <input id="new-vitals-placeholder-input" type="text" maxlength="40" placeholder="প্লেসহোল্ডার / একক (যেমন: kg)"
          class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
        <button type="button" onclick="addChamberListItem('vitals_field', 'new-vitals-field-input')"
          class="px-3 py-1.5 text-xs font-semibold rounded-lg bg-brand text-white">ফিল্ড যোগ</button>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${(cfg.vitalsFields || []).map(f => `
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
            ${esc(f.label)}${f.placeholder ? ` <span class="text-slate-400">(${esc(f.placeholder)})</span>` : ''}
            <button type="button" onclick="removeChamberListItem('vitals_field', '${esc(f.label)}')" class="text-rose-500 hover:text-rose-700 font-bold" title="ফিল্ড বাদ দিন">&times;</button>
          </span>`).join('')}
      </div>
    </div>`;
}
const CHAMBER_NOTE_CHIPS = {
  chamber: ['Ortho Follow-up', 'General Review', 'Procedure', 'Physio Referral'],
  home_service: ['Saline', 'Cannulation', 'Wound Dressing', 'Stitch/Stapler Removal', 'Catheter/NG Tube', 'Diabetic Foot Care'],
};

function getChamberOrgName(){const st=(typeof APP_STATE!=="undefined"&&APP_STATE)||{};const n=String(st.pharmacyName||"").trim();return n||"Talukdar Chikitsaloy";}

function renderChamberCategoryOptions(domain, preferredVal) {
  const sel = document.getElementById('chamber-category');
  if (!sel) return;
  const current = preferredVal || sel.value;
  const list = getChamberCategoriesForDomain(domain, current);
  const nextVal = list.includes(current) ? current : list[0];
  sel.innerHTML = list.map(item => `<option value="${esc(item)}">${esc(item)}</option>`).join('');
  sel.value = nextVal;
  renderChamberReferralPartnerDatalist();
}

function chamberServiceDomain(visit) {
  return visit.serviceDomain || (visit.category === 'HomeCare' ? 'home_service' : 'chamber');
}

function canManagePrescriptions() {
  return !APP_STATE.readOnly
    && (!APP_STATE.isStaffMember || APP_STATE.staffRole === 'doctor');
}

function renderChamberModule() {
  const container = document.getElementById('chamber-content');
  if (!container) return;
  chamberSelectedDate = chamberSelectedDate || todayStr();

  container.innerHTML = `
    <details class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 mb-4">
      <summary class="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">সার্ভিস ক্যাটাগরি, হোম সার্ভিস ও রেফারেল লিস্ট কাস্টমাইজ (যোগ / বাদ)</summary>
      <div id="chamber-custom-lists-panel"></div>
    </details>
    <div id="chamber-error" class="hidden bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm rounded-lg px-3 py-2 mb-3"></div>
    <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 mb-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-500 mb-1">সামারি / ফলো-আপের তারিখ</label>
          <input id="chamber-summary-date" type="date" value="${esc(chamberSelectedDate)}" onchange="onChamberSummaryDateChange(this.value)"
            class="px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
        </div>
        <label id="chamber-manager-fee-control" class="hidden items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input id="chamber-manager-fee-toggle" type="checkbox" onchange="toggleChamberManagerFeeEdit(this.checked)" class="rounded border-slate-300 text-brand"/>
          <span>ম্যানেজার ভিজিট ফি এডিট করতে পারবেন</span>
        </label>
      </div>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
        <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">চেম্বার সামারি</h3>
        <div id="chamber-summary" class="text-xs text-slate-500 dark:text-slate-400">লোড হচ্ছে...</div>
      </div>
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
        <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">হোম সার্ভিস সামারি</h3>
        <div id="home-service-summary" class="text-xs text-slate-500 dark:text-slate-400">লোড হচ্ছে...</div>
      </div>
    </div>
    <div class="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <section class="xl:col-span-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5">
        <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-4">
          <i class="fa-solid fa-notes-medical text-brand mr-1"></i> দ্রুত ভিজিট এন্ট্রি
        </h3>
        <p id="chamber-org-subtitle" class="text-[11px] text-slate-400 -mt-3 mb-3">${esc(getChamberOrgName())} · Chamber, Ortho, Procedure &amp; HomeCare</p>
        <div id="chamber-edit-lock" class="hidden text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2 mb-3"></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="sm:col-span-2">
            <label class="block text-xs font-semibold text-slate-500 mb-1">সেবার ধরন</label>
            <select id="chamber-service-domain" onchange="onChamberServiceDomainChange(this.value)"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white">
              <option value="chamber">চেম্বার</option>
              <option value="home_service">হোম সার্ভিস</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">ফোন *</label>
            <input id="chamber-phone" type="tel" autocomplete="tel" inputmode="tel" oninput="onChamberPhoneInput(this.value)"
              placeholder="ফোন নম্বর লিখুন"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-brand"/>
            <div id="chamber-phone-hint" class="text-[11px] text-slate-400 mt-1 min-h-4"></div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">নাম *</label>
            <input id="chamber-name" type="text" autocomplete="name" placeholder="রোগীর নাম"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
            <div id="chamber-address-reference" class="text-[11px] text-slate-400 mt-1 min-h-4"></div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">বয়স</label>
            <input id="chamber-age" type="number" min="0" step="1" inputmode="numeric" placeholder="বছর"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">ক্যাটাগরি</label>
            <select id="chamber-category"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white">
            </select>
          </div>
            <div><label class="block text-xs font-semibold text-slate-500 mb-1">স্ট্যাটাস</label><select id="chamber-status" onchange="this.dataset.manualTouch='1'" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"><option value="Completed">সম্পন্ন (Completed)</option><option value="Scheduled">শিডিউলড (Scheduled)</option><option value="Cancelled">বাতিল (Cancelled)</option></select></div>
            <div class="sm:col-span-2"><label class="block text-xs font-semibold text-slate-500 mb-1">ঠিকানা / হোম ভিজিট লোকেশন</label><input id="chamber-address" type="text" maxlength="300" placeholder="গ্রাম / মহল্লা / বাড়ি বা লোকেশন" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/></div>
            <div class="sm:col-span-2 border border-slate-200 dark:border-slate-700 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-900/30 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="text-xs font-semibold text-slate-600 dark:text-slate-300"><i class="fa-solid fa-heart-pulse mr-1 text-rose-500"></i>ভাইটালস (আলাদা ফিল্ড)</label>
                <span class="text-[11px] text-slate-400">চিকিৎসকের প্রয়োজন অনুযায়ী ফিল্ড যোগ ও বাদ দেওয়া যায়</span>
              </div>
              <div id="chamber-vitals-fields-grid" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2"></div>
              <div class="flex flex-wrap gap-2 pt-1">
                <input id="chamber-quick-vital-name" type="text" maxlength="40" placeholder="নতুন ফিল্ডের নাম (যেমন: Weight, RR)"
                  class="flex-1 min-w-[150px] px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
                <input id="chamber-quick-vital-ph" type="text" maxlength="40" placeholder="উদাহরণ/একক (ঐচ্ছিক, যেমন: kg)"
                  class="w-40 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
                <button type="button" onclick="addChamberListItem('vitals_field', 'chamber-quick-vital-name')"
                  class="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 dark:bg-slate-600 text-white hover:opacity-95">+ ফিল্ড যোগ</button>
              </div>
            </div>
            <div><label class="block text-xs font-semibold text-slate-500 mb-1">ডায়াগনসিস / প্রসিডিউর</label><input id="chamber-diagnosis" type="text" maxlength="250" placeholder="প্রাথমিক ডায়াগনসিস বা প্রসিডিউর" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/></div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-semibold text-slate-500 mb-1">দ্রুত নোট</label>
            <div id="chamber-note-chips" class="flex flex-wrap gap-1.5 mb-2"></div>
            <div class="flex gap-2 mb-2">
              <input id="chamber-quick-note-add-input" type="text" maxlength="80" placeholder="নতুন দ্রুত নোট যোগ করুন (যেমন: BP Normal, Dressing)"
                class="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
              <button type="button" onclick="addChamberListItem('note_active', 'chamber-quick-note-add-input')"
                class="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 dark:bg-slate-600 text-white hover:opacity-95">+ নোট যোগ</button>
            </div>
            <textarea id="chamber-note" rows="2" maxlength="1000" placeholder="সংক্ষিপ্ত নোট (ঐচ্ছিক)"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"></textarea>
          </div>
          <div class="sm:col-span-2 border border-slate-200 dark:border-slate-700 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-900/30 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="text-xs font-semibold text-indigo-700 dark:text-indigo-300"><i class="fa-solid fa-share-from-square mr-1"></i>রেফারেল তথ্য (ইনবাউন্ড / আউটগোয়িং)</label>
              <select id="chamber-referral-direction" onchange="onChamberReferralDirectionChange(this.value)"
                class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white">
                <option value="none">রেফারেল নেই</option>
                <option value="inbound">ইনবাউন্ড (আমার কাছে রেফার এসেছে)</option>
                <option value="outbound">আউটগোয়িং (আমি রেফার করেছি / পাঠিয়েছি)</option>
              </select>
            </div>
            <div id="chamber-referral-fields" class="hidden grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div>
                <label class="block text-[11px] font-semibold text-slate-500 mb-1">রেফারেলের ধরন</label>
                <select id="chamber-referral-type"
                  class="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white">
                  <option value="doctor">ডাক্তার / কনসালট্যান্ট</option>
                  <option value="hospital">হাসপাতাল / ক্লিনিক</option>
                  <option value="diagnostic">ডায়াগনোস্টিক / স্যাম্পল</option>
                  <option value="external_partner">এক্সটারনাল সার্ভিস পার্টনার</option>
                </select>
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-500 mb-1">ডাক্তার / প্রতিষ্ঠান / পার্টনার</label>
                <input id="chamber-referral-partner" type="text" maxlength="160" placeholder="নাম, বিভাগ বা ফোন"
                  class="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-500 mb-1">রেফারেল কারণ / স্যাম্পল নোট</label>
                <input id="chamber-referral-note" type="text" maxlength="250" placeholder="যেমন: Ortho কনসাল্ট / Blood sample / Home care"
                  class="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
              </div>
            </div>
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-semibold text-slate-500 mb-1">ওষুধ রেফারেন্স (শুধু দেখুন / নোটে যোগ করুন)</label>
            <input id="chamber-medicine-search" type="search" oninput="renderChamberMedicineReferences(this.value)" placeholder="Brand / Generic / Strength খুঁজুন"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
            <div id="chamber-medicine-results" class="mt-2 space-y-1"></div>
          </div>
          <div class="sm:col-span-2">
            <div class="flex items-center justify-between gap-2 mb-2">
              <label class="block text-xs font-semibold text-slate-500">প্রেসক্রিপশন আইটেম</label>
              ${canManagePrescriptions() ? '<button type="button" onclick="openChamberPrescriptionBuilder()" class="text-brand text-xs font-semibold"><i class="fa-solid fa-plus mr-1"></i>আইটেম যোগ</button>' : ''}
            </div>
            <div id="chamber-prescription-list" class="space-y-1"></div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">ফলো-আপ তারিখ</label>
            <input id="chamber-followup" type="date"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 mb-1">ফি (৳)</label>
            <input id="chamber-fee" type="number" min="0" step="0.01" inputmode="decimal" placeholder="০"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4">
          <button type="button" id="chamber-save-btn" onclick="saveChamberVisit(false)" class="btn btn-primary btn-block">
            <i class="fa-solid fa-floppy-disk mr-1"></i> ভিজিট সেভ
          </button>
          <button type="button" id="chamber-send-btn" onclick="saveChamberVisit(true)" class="btn btn-brand-outline btn-block">
            <i class="fa-solid fa-cash-register mr-1"></i> সেভ করে ফার্মেসিতে পাঠান
          </button>
        </div>
      </section>

      <section class="space-y-4">
        <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
          <div id="chamber-serial-queue-board" class="text-sm text-slate-500">সিরিয়াল কিউ লোড হচ্ছে...</div>
        </div>
        <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
          <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
            <i class="fa-solid fa-calendar-check text-brand mr-1"></i> ফলো-আপ / কেয়ার
          </h3>
          <div id="chamber-followup-filters" class="flex flex-wrap gap-1 mb-2"></div>
          <div id="chamber-followups" class="space-y-2 text-sm text-slate-500">লোড হচ্ছে...</div>
        </div>
        <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
          <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
            <i class="fa-solid fa-clock-rotate-left text-brand mr-1"></i> সাম্প্রতিক ভিজিট
          </h3>
          <div id="chamber-recent-filters" class="flex flex-wrap gap-1 mb-2"></div>
          <div id="chamber-recent" class="space-y-2 text-sm text-slate-500">লোড হচ্ছে...</div>
        </div>
      </section>
    </div>
    <section class="mt-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h3 class="text-sm font-semibold text-slate-700 dark:text-slate-200">
            <i class="fa-solid fa-user-injured text-brand mr-1"></i> রোগী ব্যবস্থাপনা
          </h3>
          <p class="text-[11px] text-slate-400 mt-1">লোড থাকা ভিজিট ও গ্রাহক ডেটা ব্যবহার — অতিরিক্ত সার্চ নেই</p>
        </div>
        <input id="chamber-patient-search" type="search" value="${esc(chamberPatientSearch)}" oninput="setChamberPatientSearch(this.value)" placeholder="নাম বা ফোন দিয়ে রোগী খুঁজুন"
          class="w-full sm:w-64 px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
      </div>
      <div id="chamber-patient-filters" class="flex flex-wrap gap-1 mb-3"></div>
      <div class="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-3">
        <div id="chamber-patient-list" class="max-h-[520px] overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg"></div>
        <div id="chamber-patient-profile" class="border border-slate-200 dark:border-slate-700 rounded-lg p-4 min-h-[220px]"></div>
      </div>
    </section>
  `;

  renderChamberNoteChips();
  renderChamberMedicineReferences('');
  renderChamberPrescriptionList();
  loadChamberPermissions();
  renderChamberVisitLists();
  renderChamberPatientManagement();
  renderChamberCustomListManager();
  renderChamberReferralPartnerDatalist();
}

function normalizeChamberPhone(value) {
  return String(value || '').trim().replace(/[^\d+]/g, '');
}

function onChamberPhoneInput(value) {
  clearTimeout(chamberLookupTimer);
  const phone = normalizeChamberPhone(value);
  const hint = document.getElementById('chamber-phone-hint');
  if (phone.replace(/\D/g, '').length < 5) {
    if (hint) hint.textContent = '';
    return;
  }
  if (hint) hint.textContent = 'আগের ভিজিট খোঁজা হচ্ছে...';
  chamberLookupTimer = setTimeout(() => lookupChamberPhone(phone), 300);
}

async function lookupChamberPhone(phone) {
  const requestId = ++chamberLookupRequest;
  try {
    const snapshot = await userCol('chamber_visits').where('phone', '==', phone).limit(10).get();
    if (requestId !== chamberLookupRequest || normalizeChamberPhone(document.getElementById('chamber-phone')?.value) !== phone) return;
    const visits = snapshot.docs.map(doc => doc.data()).sort((a, b) => chamberVisitTime(b) - chamberVisitTime(a));
    const latest = visits.slice(0, 3);
    const newest = latest[0];
    const customer = APP_STATE.customers.find(c => normalizeChamberPhone(c.phone).replace(/\D/g, '') === phone.replace(/\D/g, ''));
    if (newest) {
      document.getElementById('chamber-name').value = newest.name || '';
      document.getElementById('chamber-age').value = newest.age || '';
    } else if (customer) {
      document.getElementById('chamber-name').value = customer.name || '';
      document.getElementById('chamber-age').value = '';
    } else {
      document.getElementById('chamber-name').value = '';
      document.getElementById('chamber-age').value = '';
    }
    const _ae=document.getElementById("chamber-address");if(_ae&&!_ae.value.trim()){const _pv=(newest&&newest.address)||(customer&&customer.address)||"";if(_pv)_ae.value=_pv;}
      const addressEl = document.getElementById('chamber-address-reference');
      if(addressEl){const _pv=(newest&&newest.address)||(customer&&customer.address)||"";if(_pv&&!addressEl.textContent)addressEl.textContent=`ঠিকানা: ${_pv}`;const _ae=document.getElementById("chamber-address");if(_ae&&!_ae.value.trim()&&_pv)_ae.value=_pv;}
    if (addressEl) addressEl.textContent = customer?.address ? `ঠিকানা (রেফারেন্স): ${customer.address}` : '';
    const hint = document.getElementById('chamber-phone-hint');
    if (hint) hint.textContent = latest.length ? `${latest.length}টি সাম্প্রতিক ভিজিট পাওয়া গেছে` : customer ? 'গ্রাহক তালিকা থেকে মিলেছে' : 'নতুন রোগী';
  } catch (err) {
    if (requestId === chamberLookupRequest) showChamberError('আগের ভিজিট খুঁজতে সমস্যা: ' + humanizeError(err));
  }
}

function chamberVisitTime(visit) {
  if (visit.createdAt && typeof visit.createdAt.toDate === 'function') return visit.createdAt.toDate().getTime();
  return Date.parse(visit.date || '') || 0;
}

function appendChamberNote(text) {
  const field = document.getElementById('chamber-note');
  if (!field) return;
  const next = field.value.trim() ? `${field.value.trim()}, ${text}` : text;
  if (next.length > 1000) return showChamberError('নোট সর্বোচ্চ ১০০০ অক্ষর হতে পারবে।');
  field.value = next;
  field.focus();
}

function renderChamberNoteChips() {
  const domain = document.getElementById('chamber-service-domain')?.value || 'chamber';
  const container = document.getElementById('chamber-note-chips');
  if (!container) return;
  const cfg = loadChamberCustomConfig();
  const chips = domain === 'home_service' ? cfg.homecareNoteChips : cfg.chamberNoteChips;
  const chipKind = domain === 'home_service' ? 'note_homecare' : 'note_chamber';
  container.innerHTML = chips
    .map(chip => `<span class="inline-flex items-center rounded-full border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 overflow-hidden">
      <button type="button" onclick="appendChamberNote('${esc(chip)}')" class="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-brand">${esc(chip)}</button>
      <button type="button" onclick="removeChamberListItem('${chipKind}', '${esc(chip)}')" class="pr-1.5 pl-0.5 py-1 text-[11px] text-slate-400 hover:text-rose-600" title="দ্রুত নোট বাদ দিন">&times;</button>
    </span>`)
    .join('');
}


function chamberVitalsDomId(label) {
  const clean = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (clean) return `chamber-vital-${clean}`;
  let h = 0;
  for (let i = 0; i < String(label).length; i++) h = ((h << 5) - h + String(label).charCodeAt(i)) | 0;
  return `chamber-vital-f_${Math.abs(h)}`;
}

const VITALS_QUICK_PRESETS = {
  BP: ['120/80', '110/70', '130/85', '140/90'],
  Pulse: ['72', '76', '80', '84'],
  Temp: ['98.4', '98.6', '99.0', '100.2'],
  SpO2: ['98%', '97%', '99%', '95%'],
  RBS: ['5.5', '6.0', '7.8', '110'],
  Weight: ['55 kg', '60 kg', '65 kg', '70 kg'],
  RR: ['16', '18', '20'],
  BMI: ['22.0', '23.5', '24.9'],
};

function normalizeBpInputValue(rawVal) {
  const txt = String(rawVal || '').trim();
  if (!txt) return '';
  const match = txt.match(/(\d{2,3})\s*[\/\-\\s]+\s*(\d{2,3})/);
  if (match) {
    return `${match[1]}/${match[2]}`;
  }
  return txt;
}

function formatChamberVitalForSave(label, rawVal) {
  const val = String(rawVal || '').trim();
  if (!val) return '';
  if (String(label || '').trim().toLowerCase() === 'bp') {
    const bp = normalizeBpInputValue(val);
    return /mmhg/i.test(bp) ? bp : `${bp} mmHg`;
  }
  return val;
}

function applyChamberVitalPreset(vitalLabel, presetVal) {
  const input = document.getElementById(chamberVitalsDomId(vitalLabel));
  if (!input) return;
  input.value = String(presetVal || '');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
}

function renderChamberVitalsFields(initialMapOrText) {
  const host = document.getElementById('chamber-vitals-fields-grid');
  if (!host) return;
  const currentValues = readChamberVitalsValues(initialMapOrText);
  const cfg = loadChamberCustomConfig();
  const fields = cfg.vitalsFields || DEFAULT_CHAMBER_VITALS_FIELDS;

  host.innerHTML = fields.map(f => {
    const id = chamberVitalsDomId(f.label);
    const val = currentValues[f.label] || '';
    const presets = VITALS_QUICK_PRESETS[f.label] || [];
    const presetHtml = presets.length
      ? `<div class="flex flex-wrap gap-1 mt-1.5">${presets.map(pv => `<button type="button" onclick="applyChamberVitalPreset('${esc(f.label)}', '${esc(pv)}')" class="px-1.5 py-0.5 text-[10px] rounded bg-slate-200/80 dark:bg-slate-600 text-slate-700 dark:text-slate-100 hover:bg-brand hover:text-white transition">${esc(pv)}</button>`).join('')}</div>`
      : '';
    const onBlurAttr = String(f.label || '').trim().toLowerCase() === 'bp'
      ? ` onblur="this.value=normalizeBpInputValue(this.value)"`
      : '';
    return `
      <div class="bg-white/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-lg p-2">
        <label for="${id}" class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">${esc(f.label)}</label>
        <input id="${id}" data-vital-label="${esc(f.label)}" type="text" maxlength="80" value="${esc(val)}"${onBlurAttr}
          placeholder="${esc(f.placeholder || f.label)}"
          class="w-full px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
        ${presetHtml}
      </div>`;
  }).join('');
}

function parseLegacyVitalsText(vitalsText) {
  const map = {};
  const raw = String(vitalsText || '').trim();
  if (!raw) return map;
  raw.split(/[·|;/,\n]+/).forEach(part => {
    const chunk = part.trim();
    if (!chunk) return;
    const colonIdx = chunk.indexOf(':');
    if (colonIdx > 0) {
      const k = chunk.slice(0, colonIdx).trim();
      const v = chunk.slice(colonIdx + 1).trim();
      if (k && v) map[k] = v;
    }
  });
  return map;
}

function readChamberVitalsValues(seedInput) {
  const result = {};
  if (seedInput && typeof seedInput === 'object') {
    Object.entries(seedInput).forEach(([k, v]) => {
      const cleanK = String(k || '').trim();
      const cleanV = String(v || '').trim();
      if (cleanK && cleanV) result[cleanK] = cleanV;
    });
  } else if (typeof seedInput === 'string' && seedInput.trim()) {
    Object.assign(result, parseLegacyVitalsText(seedInput));
  }
  const inputs = document.querySelectorAll('#chamber-vitals-fields-grid [data-vital-label]');
  if (inputs && inputs.length) {
    inputs.forEach(el => {
      const lbl = String(el.getAttribute('data-vital-label') || '').trim();
      const val = String(el.value || '').trim();
      if (lbl) result[lbl] = val;
    });
  }
  return result;
}

function setChamberVitalsFromVisit(visit) {
  const map = {};
  if (visit && visit.vitalsMap && typeof visit.vitalsMap === 'object') {
    Object.entries(visit.vitalsMap).forEach(([k, v]) => {
      const cleanK = String(k || '').trim();
      const cleanV = String(v || '').trim();
      if (cleanK && cleanV) map[cleanK] = cleanV;
    });
  }
  if (visit && visit.vitals) {
    const parsed = parseLegacyVitalsText(visit.vitals);
    Object.entries(parsed).forEach(([k, v]) => {
      if (!map[k]) map[k] = v;
    });
  }
  const cfg = loadChamberCustomConfig();
  const existingLabels = new Set((cfg.vitalsFields || []).map(f => f.label.toLowerCase()));
  let addedExtra = false;
  Object.keys(map).forEach(k => {
    if (!existingLabels.has(k.toLowerCase()) && map[k]) {
      cfg.vitalsFields.push({ key: k, label: k, placeholder: `${k} মান` });
      existingLabels.add(k.toLowerCase());
      addedExtra = true;
    }
  });
  if (addedExtra) saveChamberCustomConfig(cfg);
  renderChamberVitalsFields();
  const host = document.getElementById('chamber-vitals-fields-grid');
  if (!host) return;
  const inputs = host.querySelectorAll('[data-vital-label]');
  inputs.forEach(el => {
    const lbl = String(el.getAttribute('data-vital-label') || '').trim();
    const matchedKey = Object.keys(map).find(mk => mk.toLowerCase() === lbl.toLowerCase());
    el.value = matchedKey ? map[matchedKey] : '';
  });
  if (!Object.keys(map).length && visit && visit.vitals) {
    const firstInput = host.querySelector('[data-vital-label]');
    if (firstInput) firstInput.value = String(visit.vitals).trim();
  }
}

function clearChamberVitalsFields() {
  const host = document.getElementById('chamber-vitals-fields-grid');
  if (!host) return;
  host.querySelectorAll('[data-vital-label]').forEach(el => { el.value = ''; });
}

function collectChamberVitalsPayload() {
  const cfg = loadChamberCustomConfig();
  const fields = cfg.vitalsFields || DEFAULT_CHAMBER_VITALS_FIELDS;
  const host = document.getElementById('chamber-vitals-fields-grid');
  const vitalsMap = {};
  const parts = [];

  if (host && host.querySelectorAll('[data-vital-label]').length) {
    fields.forEach(f => {
      const el = document.getElementById(chamberVitalsDomId(f.label));
      const rawVal = el ? String(el.value || '').trim() : '';
      const val = formatChamberVitalForSave(f.label, rawVal);
      if (val) {
        vitalsMap[f.label] = val;
        parts.push(`${f.label}: ${val}`);
      }
    });
    host.querySelectorAll('[data-vital-label]').forEach(el => {
      const lbl = String(el.getAttribute('data-vital-label') || '').trim();
      const val = String(el.value || '').trim();
      if (lbl && val && !vitalsMap[lbl]) {
        vitalsMap[lbl] = val;
        parts.push(`${lbl}: ${val}`);
      }
    });
  } else {
    const legacyEl = document.getElementById('chamber-vitals');
    const legacyVal = legacyEl ? String(legacyEl.value || '').trim() : '';
    if (legacyVal) parts.push(legacyVal);
  }

  return {
    vitals: parts.join(' · '),
    vitalsMap,
  };
}

function chamberVisitStatus(v){const x=String((v&&v.status)||"").trim();return ["Scheduled","Completed","Cancelled"].includes(x)?x:"Completed";}
function chamberStatusLabel(st){const x=chamberVisitStatus({status:st});return x==="Scheduled"?"শিডিউলড":x==="Cancelled"?"বাতিল":"সম্পন্ন";}
function onChamberServiceDomainChange(domain, preferredCategory){
  const normalizedDomain = domain === 'home_service' ? 'home_service' : 'chamber';
  renderChamberCategoryOptions(normalizedDomain, preferredCategory);
  const e=document.getElementById("chamber-status");
  if(e&&!chamberEditingVisitId&&!e.dataset.manualTouch)e.value=normalizedDomain==="home_service"?"Scheduled":"Completed";
  renderChamberNoteChips();
}

function onChamberReferralDirectionChange(direction){
  const dir = ['inbound', 'outbound'].includes(direction) ? direction : 'none';
  const wrap = document.getElementById('chamber-referral-fields');
  if(!wrap) return;
  if(dir === 'none'){
    wrap.classList.add('hidden');
    const partner = document.getElementById('chamber-referral-partner');
    const note = document.getElementById('chamber-referral-note');
    if(partner) partner.value = '';
    if(note) note.value = '';
  } else {
    wrap.classList.remove('hidden');
    renderChamberReferralPartnerDatalist();
  }
}

let chamberPrescriptionBuilderMode = 'master';
let chamberPrescriptionSearchTimer = null;

function renderChamberPrescriptionList() {
  const box = document.getElementById('chamber-prescription-list');
  if (!box) return;
  const reusable = chamberPrescriptionReusableVisits();
  if (!chamberPrescriptionDraft.length) {
    box.innerHTML = `<div class="text-xs text-slate-400 py-1">কোনো প্রেসক্রিপশন আইটেম যোগ হয়নি।${reusable.length && canManagePrescriptions() ? `<button type="button" onclick="reusePreviousChamberPrescription()" class="ml-2 text-brand text-xs font-semibold">পূর্বের প্রেসক্রিপশন পুনঃব্যবহার</button>` : ''}</div>`;
    return;
  }
  box.innerHTML = chamberPrescriptionDraft.map((item, index) => `
    <div class="flex items-start justify-between gap-2 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
      <div class="min-w-0">
        <div class="text-xs font-semibold text-slate-700 dark:text-slate-200">${esc(item.name)}</div>
        <div class="text-[11px] text-slate-400">${esc([item.dosage, item.frequency, item.duration].filter(Boolean).join(' · '))}${item.instruction ? ` · ${esc(item.instruction)}` : ''}</div>
        ${item.source === 'master'
          ? `<span class="text-[10px] ${item.stockAvailable ? 'text-emerald-600' : 'text-red-500'}">${item.stockAvailable ? 'স্টকে আছে' : 'স্টক শূন্য'}</span>`
          : '<span class="text-[10px] text-slate-400">কাস্টম / ফ্রি-টেক্সট</span>'}
      </div>
      ${canManagePrescriptions() ? `<div class="flex gap-1 text-[11px] whitespace-nowrap">
        <button type="button" onclick="moveChamberPrescriptionItem(${index},-1)" title="উপরে" ${index === 0 ? 'disabled' : ''}>▲</button>
        <button type="button" onclick="moveChamberPrescriptionItem(${index},1)" title="নিচে" ${index === chamberPrescriptionDraft.length - 1 ? 'disabled' : ''}>▼</button>
        <button type="button" onclick="editChamberPrescriptionItem(${index})" title="এডিট" class="text-brand">এডিট</button>
        <button type="button" onclick="duplicateChamberPrescriptionItem(${index})" title="ডুপ্লিকেট" class="text-slate-500">ডুপ্লিকেট</button>
        <button type="button" onclick="removeChamberPrescriptionItem(${index})" title="মুছুন" class="text-red-500">মুছুন</button>
      </div>` : ''}
    </div>`).join('');
}

function removeChamberPrescriptionItem(index) {
  if (!canManagePrescriptions()) return;
  chamberPrescriptionDraft.splice(index, 1);
  renderChamberPrescriptionList();
}

function moveChamberPrescriptionItem(index, delta) {
  if (!canManagePrescriptions()) return;
  const target = index + delta;
  if (target < 0 || target >= chamberPrescriptionDraft.length) return;
  const [item] = chamberPrescriptionDraft.splice(index, 1);
  chamberPrescriptionDraft.splice(target, 0, item);
  renderChamberPrescriptionList();
}

function duplicateChamberPrescriptionItem(index) {
  if (!canManagePrescriptions()) return;
  const source = chamberPrescriptionDraft[index];
  if (!source) return;
  const copy = { ...source, id: 'RX-' + Date.now() + '-' + Math.floor(Math.random() * 1000) };
  chamberPrescriptionDraft.splice(index + 1, 0, copy);
  renderChamberPrescriptionList();
}

function editChamberPrescriptionItem(index) {
  if (!canManagePrescriptions()) return;
  const item = chamberPrescriptionDraft[index];
  if (!item) return;
  const dosage = window.prompt('ডোজ', item.dosage || '');
  if (dosage === null) return;
  const frequency = window.prompt('ফ্রিকোয়েন্সি', item.frequency || '');
  if (frequency === null) return;
  const duration = window.prompt('সময়কাল', item.duration || '');
  if (duration === null) return;
  const instruction = window.prompt('নির্দেশনা', item.instruction || '');
  if (instruction === null) return;
  Object.assign(item, {
    dosage: String(dosage).trim(),
    frequency: String(frequency).trim(),
    duration: String(duration).trim(),
    instruction: String(instruction).trim(),
  });
  renderChamberPrescriptionList();
}

function chamberPrescriptionReusableVisits() {
  const phone = normalizeChamberPhone(document.getElementById('chamber-phone')?.value);
  const normalized = phone.replace(/\D/g, '');
  return (chamberVisitData.recent || [])
    .filter(visit => Array.isArray(visit.prescriptionItems) && visit.prescriptionItems.length)
    .filter(visit => !normalized || normalizeChamberPhone(visit.phone).replace(/\D/g, '') === normalized)
    .sort((a, b) => chamberVisitTime(b) - chamberVisitTime(a));
}

function reusePreviousChamberPrescription() {
  if (!canManagePrescriptions()) return;
  const previous = chamberPrescriptionReusableVisits()[0];
  if (!previous) return toast('পূর্বের প্রেসক্রিপশন পাওয়া যায়নি।', 'w');
  const reused = previous.prescriptionItems.map(item => ({
    ...item,
    id: 'RX-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
  }));
  chamberPrescriptionDraft = chamberPrescriptionDraft.concat(reused).slice(0, 60);
  renderChamberPrescriptionList();
  toast('পূর্বের প্রেসক্রিপশন আইটেম পুনঃব্যবহার করা হয়েছে।', 's');
}

function openChamberPrescriptionBuilder() {
  if (!canManagePrescriptions()) return;
  document.getElementById('chamber-prescription-modal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'chamber-prescription-modal';
  modal.className = 'fixed inset-0 z-[9995] bg-black/50 flex items-center justify-center p-4';
  modal.innerHTML = `
    <div class="bg-white dark:bg-slate-800 rounded-xl p-5 max-w-lg w-full max-h-[90vh] overflow-y-auto">
      <h4 class="font-bold text-slate-800 dark:text-white mb-3">প্রেসক্রিপশন আইটেম যোগ</h4>
      <div class="flex gap-2 mb-3">
        <button type="button" onclick="setChamberPrescriptionMode('master')" id="chamber-presc-master-btn" class="btn btn-sm btn-primary flex-1">মাস্টার ওষুধ</button>
        <button type="button" onclick="setChamberPrescriptionMode('freetext')" id="chamber-presc-free-btn" class="btn btn-sm btn-secondary flex-1">ফ্রি-টেক্সট / কাস্টম</button>
      </div>
      <div id="chamber-prescription-builder-body"></div>
      <button type="button" onclick="closeChamberPrescriptionBuilder()" class="btn btn-secondary btn-block mt-3">বন্ধ করুন</button>
    </div>`;
  document.body.appendChild(modal);
  openAppModal(modal.id, closeChamberPrescriptionBuilder);
  setChamberPrescriptionMode(chamberPrescriptionBuilderMode);
}

function closeChamberPrescriptionBuilder() {
  document.getElementById('chamber-prescription-modal')?.remove();
  clearTimeout(chamberPrescriptionSearchTimer);
}

function quickFillChamberPrescriptionField(field, value) {
  const ids = {
    dose: 'chamber-p-free-dosage',
    frequency: 'chamber-p-free-frequency',
    duration: 'chamber-p-free-duration',
  };
  const el = document.getElementById(ids[field]);
  if (el) el.value = value;
}

function setChamberPrescriptionMode(mode) {
  chamberPrescriptionBuilderMode = mode === 'freetext' ? 'freetext' : 'master';
  const masterBtn = document.getElementById('chamber-presc-master-btn');
  const freeBtn = document.getElementById('chamber-presc-free-btn');
  if (masterBtn) masterBtn.className = `btn btn-sm flex-1 ${mode === 'master' ? 'btn-primary' : 'btn-secondary'}`;
  if (freeBtn) freeBtn.className = `btn btn-sm flex-1 ${mode === 'freetext' ? 'btn-primary' : 'btn-secondary'}`;
  const body = document.getElementById('chamber-prescription-builder-body');
  if (!body) return;
  if (mode === 'freetext') {
    body.innerHTML = `
      <div class="space-y-2">
        <input id="chamber-p-free-name" type="text" maxlength="300" placeholder="ওষুধ / চিকিৎসা / কাস্টম নির্দেশনা *" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"/>
        <div class="flex flex-wrap gap-1" aria-label="ডোজ প্রিসেট">
          ${['1 tab','1/2 tab','5 ml','10 ml'].map(v => `<button type="button" onclick="quickFillChamberPrescriptionField('dose','${v}')" class="px-2 py-1 text-[10px] rounded-full border border-slate-200 dark:border-slate-600">${v}</button>`).join('')}
        </div>
        <div class="flex flex-wrap gap-1" aria-label="ফ্রিকোয়েন্সি প্রিসেট">
          ${['OD','BD','TDS','QHS','SOS'].map(v => `<button type="button" onclick="quickFillChamberPrescriptionField('frequency','${v}')" class="px-2 py-1 text-[10px] rounded-full border border-slate-200 dark:border-slate-600">${v}</button>`).join('')}
        </div>
        <div class="flex flex-wrap gap-1" aria-label="সময়কাল প্রিসেট">
          ${['3 দিন','5 দিন','7 দিন','14 দিন','1 মাস'].map(v => `<button type="button" onclick="quickFillChamberPrescriptionField('duration','${v}')" class="px-2 py-1 text-[10px] rounded-full border border-slate-200 dark:border-slate-600">${v}</button>`).join('')}
        </div>
        <div class="grid grid-cols-2 gap-2">
          <input id="chamber-p-free-dosage" type="text" maxlength="100" placeholder="ডোজ" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"/>
          <input id="chamber-p-free-frequency" type="text" maxlength="100" placeholder="ফ্রিকোয়েন্সি" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"/>
          <input id="chamber-p-free-duration" type="text" maxlength="100" placeholder="সময়কাল" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"/>
          <input id="chamber-p-free-instruction" type="text" maxlength="300" placeholder="বিশেষ নির্দেশনা" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"/>
        </div>
        <button type="button" onclick="addChamberFreePrescriptionItem()" class="btn btn-primary btn-block">কাস্টম আইটেম যোগ করুন</button>
      </div>`;
    document.getElementById('chamber-p-free-name')?.focus();
  } else {
    body.innerHTML = `
      <input id="chamber-p-master-search" type="search" oninput="onChamberMasterPrescriptionSearch(this.value)" placeholder="Brand / Generic / Strength / Form খুঁজুন" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"/>
      <div id="chamber-p-master-results" class="mt-2 space-y-1"></div>`;
    renderChamberMasterPrescriptionResults('');
  }
}

function onChamberMasterPrescriptionSearch(query) {
  renderChamberMasterPrescriptionResults(query);
  clearTimeout(chamberPrescriptionSearchTimer);
  const term = String(query || '').trim();
  if (term.length < 2 || typeof apiSearchGlobalMedicines !== 'function') return;
  chamberPrescriptionSearchTimer = setTimeout(async () => {
    try {
      const res = await apiSearchGlobalMedicines(term);
      if (!res.success || !Array.isArray(res.results)) return;
      const box = document.getElementById('chamber-p-master-results');
      if (!box) return;
      const existing = box.innerHTML;
      const globalRows = res.results.slice(0, 5).map(m => `
        <div class="flex justify-between gap-2 border-t border-slate-100 dark:border-slate-700 py-1.5">
          <div class="text-xs text-slate-600 dark:text-slate-300">${esc(`${m.brand || ''} ${m.doseForm || ''} ${m.strength || ''}`.trim())}</div>
          <span class="text-[10px] text-slate-400">গ্লোবাল; স্থানীয় master না</span>
        </div>`).join('');
      box.innerHTML = existing + (globalRows ? `<div class="text-[10px] text-slate-400 mt-2">গ্লোবাল রেফারেন্স</div>${globalRows}` : '');
    } catch (_) {}
  }, 300);
}

function renderChamberMasterPrescriptionResults(query) {
  const box = document.getElementById('chamber-p-master-results');
  if (!box) return;
  const term = String(query || '').trim().toLowerCase();
  const matches = APP_STATE.medicines
    .filter(m => !term || `${m.brand || ''} ${m.generic || ''} ${m.doseForm || ''} ${m.strength || ''}`.toLowerCase().includes(term))
    .slice(0, 8);
  if (!matches.length) {
    box.innerHTML = '<div class="text-xs text-slate-400 py-2">মাস্টার ওষুধ মেলেনি।</div>';
    return;
  }
  box.innerHTML = matches.map(m => {
    const inv = APP_STATE.inventory.find(row => row.medId === m.id);
    const stock = Number(inv?.totalStock) || 0;
    return `<div class="border-b border-slate-100 dark:border-slate-700 py-2">
      <div class="flex justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">${esc(`${m.brand || ''} ${m.doseForm || ''} ${m.strength || ''}`.trim())}</div>
          <div class="text-[10px] ${stock > 0 ? 'text-emerald-600' : 'text-red-500'}">${stock > 0 ? `স্টকে আছে (${stock})` : 'স্টক শূন্য / স্টকের বাইরে'}</div>
        </div>
        <button type="button" onclick="addChamberMasterPrescriptionItem('${esc(m.id)}')" class="text-brand text-xs font-semibold whitespace-nowrap">যোগ করুন</button>
      </div>
      <div class="grid grid-cols-2 gap-1 mt-2">
        <input id="chamber-p-dose-${m.id}" type="text" maxlength="100" placeholder="ডোজ" class="px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700"/>
        <input id="chamber-p-frequency-${m.id}" type="text" maxlength="100" placeholder="ফ্রিকোয়েন্সি" class="px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700"/>
        <input id="chamber-p-duration-${m.id}" type="text" maxlength="100" placeholder="সময়কাল" class="px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700"/>
        <input id="chamber-p-instruction-${m.id}" type="text" maxlength="300" placeholder="নির্দেশনা" class="px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700"/>
      </div>
    </div>`;
  }).join('');
}

function addChamberMasterPrescriptionItem(medId) {
  if (!canManagePrescriptions()) return;
  const med = APP_STATE.medicines.find(m => m.id === medId);
  if (!med) return showChamberError('এই মাস্টার ওষুধটি খুঁজে পাওয়া যায়নি।');
  const inv = APP_STATE.inventory.find(row => row.medId === medId);
  const stock = Number(inv?.totalStock) || 0;
  const name = `${med.brand || ''} ${med.doseForm || ''} ${med.strength || ''}`.trim();
  chamberPrescriptionDraft.push({
    id: 'RX-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    source: 'master',
    medId,
    name,
    brand: med.brand || '',
    generic: med.generic || '',
    doseForm: med.doseForm || '',
    strength: med.strength || '',
    dosage: document.getElementById(`chamber-p-dose-${medId}`)?.value.trim() || '',
    frequency: document.getElementById(`chamber-p-frequency-${medId}`)?.value.trim() || '',
    duration: document.getElementById(`chamber-p-duration-${medId}`)?.value.trim() || '',
    instruction: document.getElementById(`chamber-p-instruction-${medId}`)?.value.trim() || '',
    stockAvailable: stock > 0,
  });
  if (chamberPrescriptionDraft.length > 60) chamberPrescriptionDraft = chamberPrescriptionDraft.slice(0, 60);
  renderChamberPrescriptionList();
  toast('মাস্টার প্রেসক্রিপশন আইটেম যোগ হয়েছে।', 's');
}

function sendChamberPrescriptionsToPOS(visitId) {
  if (!canManagePrescriptions()) return toast('শুধু Owner বা Doctor PRESCRIPTION POS handoff করতে পারবেন।', 'w');
  if (APP_STATE.readOnly) return toast('Read-only মোডে POS-এ ওষুধ পাঠানো যাবে না।', 'w');
  const visit = findChamberVisit(visitId);
  if (!visit) return showChamberError('ভিজিট পাওয়া যায়নি।');
  const stocked = (Array.isArray(visit.prescriptionItems) ? visit.prescriptionItems : [])
    .filter(item => item && item.source === 'master' && item.medId);
  let added = 0;
  stocked.forEach(item => {
    const inv = APP_STATE.inventory.find(row => row.medId === item.medId);
    if (!inv || (Number(inv.totalStock) || 0) <= 0) return;
    const nearest = (inv.batches || []).find(batch => (Number(batch.stock) || 0) > 0);
    APP_STATE.posItems.push({
      medId: item.medId,
      name: item.name || `${item.brand || ''} ${item.doseForm || ''} ${item.strength || ''}`.trim(),
      qty: 1,
      price: Number(inv.sellPrice) || 0,
      costPrice: Number(nearest?.cost) || 0,
      discountPct: 0,
      discountAmt: 0,
      prescriptionVisitId: visit.id,
      prescriptionLineId: item.id,
      prescriptionSource: 'master',
      prescriptionInstruction: [item.dosage, item.frequency, item.duration, item.instruction].filter(Boolean).join(' · '),
    });
    added++;
  });
  if (!added) return toast('স্টকযুক্ত কোনো মাস্টার প্রেসক্রিপশন আইটেম পাওয়া যায়নি।', 'w');
  goTab('pos');
  toast(`${added}টি স্টকযুক্ত প্রেসক্রিপশন আইটেম POS-এ যোগ হয়েছে।`, 's');
}

function buildChamberPrescriptionRecordForPreview(visitId) {
  const doctorProfile = getChamberDoctorProfile();
  if (visitId) {
    const visit = findChamberVisit(visitId);
    if (!visit) return null;
    return {
      isDraft: false,
      doctorProfile,
      orgName: getChamberOrgName(),
      name: visit.name || '',
      age: visit.age || '',
      phone: visit.phone || '',
      address: visit.address || '',
      date: visit.date || '',
      domainText: chamberServiceDomain(visit) === 'home_service' ? 'হোম সার্ভিস' : 'চেম্বার',
      category: visit.category || '',
      vitals: visit.vitals || '',
      diagnosis: visit.diagnosis || '',
      note: visit.note || '',
      followUpDate: visit.followUpDate || '',
      items: Array.isArray(visit.prescriptionItems) ? visit.prescriptionItems : [],
    };
  }
  const vitalsPayload = typeof collectChamberVitalsPayload === 'function' ? collectChamberVitalsPayload() : { vitals: '' };
  const domainVal = document.getElementById('chamber-service-domain')?.value || 'chamber';
  return {
    isDraft: true,
    doctorProfile,
    orgName: getChamberOrgName(),
    name: document.getElementById('chamber-name')?.value.trim() || 'নাম উল্লেখ নেই',
    age: document.getElementById('chamber-age')?.value.trim() || '',
    phone: document.getElementById('chamber-phone')?.value.trim() || '',
    address: document.getElementById('chamber-address')?.value.trim() || '',
    date: document.getElementById('chamber-date')?.value || chamberSelectedDate || '',
    domainText: domainVal === 'home_service' ? 'হোম সার্ভিস' : 'চেম্বার',
    category: document.getElementById('chamber-category')?.value || '',
    vitals: vitalsPayload.vitals || '',
    diagnosis: document.getElementById('chamber-diagnosis')?.value.trim() || '',
    note: document.getElementById('chamber-note')?.value.trim() || '',
    followUpDate: document.getElementById('chamber-followup')?.value || '',
    items: Array.isArray(chamberPrescriptionDraft) ? chamberPrescriptionDraft.slice() : [],
  };
}

function renderChamberPrescriptionSheetHtml(rec) {
  const rows = rec.items.length
    ? rec.items.map((item, index) => `
      <tr>
        <td style="width:36px;text-align:center">${index + 1}</td>
        <td><strong>${esc(item.name || '')}</strong></td>
        <td>${esc([item.dosage, item.frequency, item.duration].filter(Boolean).join(' · ') || '-')}</td>
        <td>${esc(item.instruction || '-')}</td>
      </tr>`).join('')
    : '<tr><td colspan="4" style="text-align:center;color:#64748b">কোনো প্রেসক্রিপশন আইটেম যোগ হয়নি</td></tr>';

  const metaBits = [
    rec.date ? `তারিখ: ${esc(rec.date)}` : '',
    `ধরন: ${esc(rec.domainText)}`,
    rec.category ? `বিভাগ: ${esc(rec.category)}` : '',
  ].filter(Boolean).join(' · ');

  const clinicalBits = [
    rec.vitals ? `<strong>ভাইটালস:</strong> ${esc(rec.vitals)}` : '',
    rec.diagnosis ? `<strong>ডায়াগনসিস:</strong> ${esc(rec.diagnosis)}` : '',
  ].filter(Boolean).join(' &nbsp;|&nbsp; ');

  const dp = rec.doctorProfile || {};
  const hasDocHeader = dp.name || dp.degree || dp.regNo || dp.specialty;
  const hasDocFooter = dp.chamberAddress || dp.contact;

  return `
    <div style="border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
      <div>
        <div style="font-size:18px;font-weight:700;color:#0f172a">${esc(rec.orgName)}</div>
        ${hasDocHeader ? `
          <div style="margin-top:4px;font-size:12px;color:#0f172a">
            ${dp.name ? `<strong>${esc(dp.name)}</strong>` : ''}
            ${dp.regNo ? ` <span style="color:#475569">· রেজি: ${esc(dp.regNo)}</span>` : ''}
            ${dp.degree ? `<div style="font-size:11px;color:#334155">${esc(dp.degree)}</div>` : ''}
            ${dp.specialty ? `<div style="font-size:11px;color:#475569">${esc(dp.specialty)}</div>` : ''}
          </div>` : ''}
        <div style="font-size:12px;color:#475569;margin-top:3px">প্রেসক্রিপশন${rec.isDraft ? ' (ড্রাফট প্রিভিউ)' : ''}</div>
      </div>
      <div style="font-size:12px;color:#334155;text-align:right">${metaBits}</div>
    </div>
    <div style="font-size:13px;color:#0f172a;margin-bottom:8px">
      <strong>রোগী:</strong> ${esc(rec.name)}
      ${rec.age ? ` · <strong>বয়স:</strong> ${esc(rec.age)}` : ''}
      ${rec.phone ? ` · <strong>ফোন:</strong> ${esc(rec.phone)}` : ''}
      ${rec.address ? `<br><strong>ঠিকানা:</strong> ${esc(rec.address)}` : ''}
    </div>
    ${clinicalBits ? `<div style="font-size:12px;color:#1e293b;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px;margin-bottom:10px">${clinicalBits}</div>` : ''}
    <div style="font-weight:700;font-size:13px;color:#0f172a;margin-bottom:6px">Rx</div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:12px">
      <thead>
        <tr>
          <th style="border:1px solid #cbd5e1;padding:7px 8px;background:#f1f5f9;font-size:12px;text-align:center">#</th>
          <th style="border:1px solid #cbd5e1;padding:7px 8px;background:#f1f5f9;font-size:12px;text-align:left">ওষুধ / আইটেম</th>
          <th style="border:1px solid #cbd5e1;padding:7px 8px;background:#f1f5f9;font-size:12px;text-align:left">ডোজ · ফ্রিকোয়েন্সি · সময়কাল</th>
          <th style="border:1px solid #cbd5e1;padding:7px 8px;background:#f1f5f9;font-size:12px;text-align:left">নির্দেশনা</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    ${rec.note ? `<div style="font-size:12px;color:#334155;margin-bottom:6px"><strong>পরামর্শ / নোট:</strong> ${esc(rec.note)}</div>` : ''}
    ${rec.followUpDate ? `<div style="font-size:12px;color:#0f766e;font-weight:600">পরবর্তী ফলো-আপ: ${esc(rec.followUpDate)}</div>` : ''}
    ${hasDocFooter ? `<div style="margin-top:10px;padding-top:8px;border-top:1px dashed #cbd5e1;font-size:11px;color:#475569">${esc([dp.chamberAddress, dp.contact].filter(Boolean).join(' · '))}</div>` : ''}`;
}

function closeChamberPrescriptionPreview() {
  document.getElementById('chamber-prescription-preview-modal')?.remove();
}

function openChamberPrescriptionPreview(visitId) {
  const rec = buildChamberPrescriptionRecordForPreview(visitId);
  if (!rec) return showChamberError('ভিজিট পাওয়া যায়নি।');
  closeChamberPrescriptionPreview();
  const modal = document.createElement('div');
  modal.id = 'chamber-prescription-preview-modal';
  modal.dataset.visitId = visitId || '';
  modal.className = 'fixed inset-0 z-[9997] bg-black/50 flex items-center justify-center p-4';
  modal.innerHTML = `
    <div class="bg-white dark:bg-slate-800 rounded-xl p-5 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-4">
      <div class="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-2.5">
        <h4 class="font-bold text-slate-800 dark:text-white text-sm"><i class="fa-solid fa-file-prescription mr-1.5 text-brand"></i>প্রেসক্রিপশন প্রিভিউ</h4>
        <button type="button" onclick="closeChamberPrescriptionPreview()" class="text-slate-400 hover:text-slate-600 text-lg leading-none">&times;</button>
      </div>
      <div class="bg-white text-slate-900 border border-slate-200 rounded-lg p-4 shadow-sm">
        ${renderChamberPrescriptionSheetHtml(rec)}
      </div>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" onclick="openChamberDoctorProfileModal()" class="btn btn-secondary btn-sm"><i class="fa-solid fa-user-doctor mr-1"></i>ডাক্তার প্রোফাইল</button>
        <button type="button" onclick="printChamberPrescription(${visitId ? `'${esc(visitId)}'` : 'null'})" class="btn btn-primary btn-sm"><i class="fa-solid fa-print mr-1"></i>প্রিন্ট করুন</button>
        <button type="button" onclick="closeChamberPrescriptionPreview()" class="btn btn-secondary btn-sm">বন্ধ করুন</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  openAppModal(modal.id, closeChamberPrescriptionPreview);
}

function printChamberPrescription(visitId) {
  const rec = buildChamberPrescriptionRecordForPreview(visitId);
  if (!rec) return showChamberError('ভিজিট পাওয়া যায়নি।');
  const printWindow = window.open('', '_blank', 'width=840,height=640');
  if (!printWindow) return toast('Print popup ব্লক হয়েছে। প্রিভিউ থেকে পুনরায় চেষ্টা করুন।', 'w');
  printWindow.document.write(`<!doctype html><html><head><title>Prescription - ${esc(rec.name)}</title><style>
    body{font-family:sans-serif;padding:24px;color:#0f172a}
    table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #cbd5e1;padding:7px 8px;font-size:12px}
    @media print{body{padding:12px}}
  </style></head><body>
    ${renderChamberPrescriptionSheetHtml(rec)}
  </body></html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function addChamberFreePrescriptionItem() {
  if (!canManagePrescriptions()) return;
  const name = document.getElementById('chamber-p-free-name')?.value.trim() || '';
  if (!name) return showChamberError('কাস্টম আইটেমের নাম লিখুন।');
  chamberPrescriptionDraft.push({
    id: 'RX-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    source: 'freetext',
    medId: null,
    name,
    brand: name,
    generic: '',
    doseForm: '',
    strength: '',
    dosage: document.getElementById('chamber-p-free-dosage')?.value.trim() || '',
    frequency: document.getElementById('chamber-p-free-frequency')?.value.trim() || '',
    duration: document.getElementById('chamber-p-free-duration')?.value.trim() || '',
    instruction: document.getElementById('chamber-p-free-instruction')?.value.trim() || '',
    stockAvailable: false,
  });
  if (chamberPrescriptionDraft.length > 60) chamberPrescriptionDraft = chamberPrescriptionDraft.slice(0, 60);
  closeChamberPrescriptionBuilder();
  renderChamberPrescriptionList();
  toast('কাস্টম প্রেসক্রিপশন আইটেম যোগ হয়েছে।', 's');
}

function renderChamberMedicineReferences(query) {
  const container = document.getElementById('chamber-medicine-results');
  if (!container) return;
  const term = String(query || '').trim().toLowerCase();
  if (!term) {
    container.innerHTML = '';
    return;
  }
  const matches = APP_STATE.medicines
    .filter(m => `${m.brand || ''} ${m.generic || ''} ${m.doseForm || ''} ${m.strength || ''}`.toLowerCase().includes(term))
    .slice(0, 8)
    .map(m => {
      const inv = APP_STATE.inventory.find(row => row.medId === m.id);
      return {
        id: m.id,
        label: `${m.brand || ''} ${m.doseForm || ''} ${m.strength || ''}`.trim(),
        generic: m.generic || '',
        totalStock: inv?.totalStock || 0,
        sellPrice: inv?.sellPrice || 0,
      };
    });
  if (!matches.length) {
    container.innerHTML = '<div class="text-xs text-slate-400 py-1">কোনো ওষুধ মেলেনি।</div>';
    return;
  }
  container.innerHTML = matches.map((m, index) => `
    <div class="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-700/60 py-1.5">
      <div class="min-w-0">
        <div class="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">${esc(m.label)}</div>
        <div class="text-[11px] text-slate-400">${esc(m.generic)} · স্টক ${m.totalStock} · ৳${fmt(m.sellPrice)}</div>
      </div>
      <button type="button" data-medicine-index="${index}" class="text-brand text-[11px] font-semibold whitespace-nowrap">নোটে যোগ</button>
    </div>`).join('');
  container.querySelectorAll('[data-medicine-index]').forEach(button => {
    button.addEventListener('click', () => appendChamberNote(matches[Number(button.dataset.medicineIndex)].label));
  });
}

function onChamberSummaryDateChange(value) {
  chamberSelectedDate = value || todayStr();
  renderChamberVisitLists();
}

function normalizePatientIdentity(value) {
  return normalizeChamberPhone(value).replace(/\D/g, '');
}

function chamberPatientKey(visit) {
  const phone = normalizePatientIdentity(visit?.phone);
  if (phone) return `phone:${phone}`;
  const name = String(visit?.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return name ? `name:${name}` : '';
}

function buildChamberPatientGroups() {
  const visitsByKey = new Map();
  const seenVisitIds = new Set();
  const visitSources = [
    ...(chamberVisitData.dayVisits || []),
    ...(chamberVisitData.followups || []),
    ...(chamberVisitData.recent || []),
  ];
  visitSources.forEach(visit => {
    if (!visit) return;
    const visitId = visit.id || `${visit.phone || ''}|${visit.date || ''}|${visit.name || ''}`;
    if (seenVisitIds.has(visitId)) return;
    seenVisitIds.add(visitId);
    const key = chamberPatientKey(visit);
    if (!key) return;
    if (!visitsByKey.has(key)) visitsByKey.set(key, []);
    visitsByKey.get(key).push(visit);
  });

  return [...visitsByKey.entries()].map(([key, visits]) => {
    const sortedVisits = visits.slice().sort((a, b) => chamberVisitTime(b) - chamberVisitTime(a));
    const latest = sortedVisits[0] || {};
    const phone = normalizePatientIdentity(latest.phone);
    const customer = (APP_STATE.customers || []).find(c =>
      normalizePatientIdentity(c.phone) === phone ||
      (!phone && String(c.name || '').trim().toLowerCase() === String(latest.name || '').trim().toLowerCase())
    );
    const followup = sortedVisits.find(visit => visit.followUpDate);
    return {
      key,
      name: latest.name || customer?.name || 'নাম নেই',
      phone: latest.phone || customer?.phone || '',
      address: customer?.address || '',
      due: Number(customer?.due) || 0,
      visits: sortedVisits,
      latest,
      followup,
    };
  }).sort((a, b) => chamberVisitTime(b.latest) - chamberVisitTime(a.latest));
}

function setChamberPatientSearch(value) {
  chamberPatientSearch = String(value || '').trim();
  renderChamberPatientManagement();
}

function selectChamberPatient(patientKey) {
  chamberSelectedPatientKey = String(patientKey || '');
  renderChamberPatientManagement();
}

function canViewChamberFee() {
  if (!APP_STATE.isStaffMember) return true;
  if (APP_STATE.staffRole === 'manager') return true;
  return false;
}

function renderChamberPatientProfile(patient) {
  const profileEl = document.getElementById('chamber-patient-profile');
  if (!profileEl) return;
  if (!patient) {
    profileEl.innerHTML = '<div class="text-xs text-slate-400 text-center py-12">রোগী নির্বাচন করুন।</div>';
    return;
  }

  const domainLabel = visit => chamberServiceDomain(visit) === 'home_service' ? 'হোম সার্ভিস' : 'চেম্বার';
  const timeline = patient.visits.slice().sort((a, b) => chamberVisitTime(a) - chamberVisitTime(b)).reverse();
  profileEl.innerHTML = `
    <div class="flex flex-wrap justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3 mb-3">
      <div>
        <h4 class="font-bold text-slate-800 dark:text-white">${esc(patient.name)}</h4>
        <div class="text-xs text-slate-400">${esc(patient.phone || 'ফোন নেই')}${patient.address ? ' · ' + esc(patient.address) : ''}</div>
      </div>
      ${patient.due > 0 ? `<span class="text-xs font-semibold text-red-600 bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded-full h-fit">বাকি ৳${fmt(patient.due)}</span>` : ''}
    </div>
    ${timeline.length ? timeline.map(visit => {
      const prescription = Array.isArray(visit.prescriptionItems) ? visit.prescriptionItems : [];
      const visitId = esc(visit.id || '');
      const feeBlock = canViewChamberFee() && Number(visit.fee) > 0 ? ` · ফি ৳${fmt(visit.fee)}` : '';
      return `<div class="border-b border-slate-100 dark:border-slate-700/60 py-3 last:border-0">
        <div class="flex flex-wrap justify-between gap-2">
          <div class="text-xs font-semibold text-slate-700 dark:text-slate-200">${esc(visit.date || '')} · ${esc(domainLabel(visit))} · ${esc(visit.category || '')}${feeBlock}</div>
          ${visit.followUpDate ? `<span class="text-[10px] text-emerald-600">ফলো-আপ: ${esc(visit.followUpDate)}</span>` : ''}
        </div>
        ${renderChamberReferralBadge(visit)}
        ${visit.note ? `<div class="text-xs text-slate-500 mt-1">${esc(visit.note)}</div>` : ''}
        ${prescription.length ? `
          <div class="mt-2 rounded-lg bg-slate-50 dark:bg-slate-900/30 px-3 py-2">
            <div class="text-[10px] font-semibold text-slate-500 mb-1">প্রেসক্রিপশন (${prescription.length})</div>
            ${prescription.map(item => `<div class="text-xs text-slate-600 dark:text-slate-300 py-0.5">• ${esc(item.name || '')}${item.dosage ? ' · ' + esc(item.dosage) : ''}${item.frequency ? ' · ' + esc(item.frequency) : ''}${item.duration ? ' · ' + esc(item.duration) : ''}${item.instruction ? ' · ' + esc(item.instruction) : ''}</div>`).join('')}
            <div class="flex flex-wrap gap-3 mt-2">
              ${visitId ? `<button type="button" onclick="printChamberPrescription('${visitId}')" class="text-slate-500 text-[11px] font-semibold"><i class="fa-solid fa-print mr-1"></i>প্রিন্ট</button>` : ''}
              ${visitId && canManagePrescriptions() ? `<button type="button" onclick="reusePatientVisitPrescription('${visitId}')" class="text-brand text-[11px] font-semibold"><i class="fa-solid fa-copy mr-1"></i>প্রেসক্রিপশন পুনঃব্যবহার</button>` : ''}
            </div>
          </div>` : '<div class="text-[10px] text-slate-400 mt-1">প্রেসক্রিপশন নেই</div>'}
      </div>`;
    }).join('') : '<div class="text-xs text-slate-400 text-center py-8">কোনো ভিজিট ইতিহাস নেই।</div>'}`;
}

function reusePatientVisitPrescription(visitId) {
  if (!canManagePrescriptions()) return;
  const visits = [
    ...(chamberVisitData.dayVisits || []),
    ...(chamberVisitData.followups || []),
    ...(chamberVisitData.recent || []),
  ];
  const visit = visits.find(v => v.id === visitId);
  if (!visit || !Array.isArray(visit.prescriptionItems)) return toast('পূর্বের প্রেসক্রিপশন পাওয়া যায়নি।', 'w');
  const reused = visit.prescriptionItems.map(item => ({
    ...item,
    id: 'RX-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
  }));
  chamberPrescriptionDraft = chamberPrescriptionDraft.concat(reused).slice(0, 60);
  renderChamberPrescriptionList();
  toast('রোগীর পূর্বের প্রেসক্রিপশন ড্রাফটে যোগ হয়েছে।', 's');
  document.getElementById('chamber-note')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function setChamberPatientFilter(filter) {
  chamberPatientFilter = ['all', 'chamber', 'home_service', 'followup'].includes(filter) ? filter : 'all';
  renderChamberPatientManagement();
}

function renderChamberPatientManagement() {
  const listEl = document.getElementById('chamber-patient-list');
  const profileEl = document.getElementById('chamber-patient-profile');
  const filterEl = document.getElementById('chamber-patient-filters');
  if (!listEl || !profileEl || !filterEl) return;

  const filterOptions = [
    { id: 'all', label: 'সব রোগী' },
    { id: 'chamber', label: 'চেম্বার' },
    { id: 'home_service', label: 'হোম সার্ভিস' },
    { id: 'followup', label: 'ফলো-আপ' },
  ];
  filterEl.innerHTML = filterOptions.map(option => `
    <button type="button" onclick="setChamberPatientFilter('${option.id}')"
      class="px-2.5 py-1 text-[10px] rounded-full border ${chamberPatientFilter === option.id ? 'bg-brand/10 border-brand text-brand' : 'border-slate-200 dark:border-slate-600 text-slate-500'}">${option.label}</button>`).join('');

  const query = chamberPatientSearch.toLowerCase();
  let patients = buildChamberPatientGroups();
  patients = patients.filter(patient => {
    const matchesSearch = !query
      || patient.name.toLowerCase().includes(query)
      || patient.phone.toLowerCase().includes(query);
    if (!matchesSearch) return false;
    if (chamberPatientFilter === 'chamber') return patient.visits.some(visit => chamberServiceDomain(visit) === 'chamber');
    if (chamberPatientFilter === 'home_service') return patient.visits.some(visit => chamberServiceDomain(visit) === 'home_service');
    if (chamberPatientFilter === 'followup') return patient.visits.some(visit => !!visit.followUpDate);
    return true;
  });

  if (chamberSelectedPatientKey && !patients.some(patient => patient.key === chamberSelectedPatientKey)) {
    chamberSelectedPatientKey = '';
  }
  if (!chamberSelectedPatientKey && patients.length) chamberSelectedPatientKey = patients[0].key;

  listEl.innerHTML = patients.length ? patients.map(patient => {
    const latestDomain = chamberServiceDomain(patient.latest);
    const domainLabel = latestDomain === 'home_service' ? 'হোম সার্ভিস' : 'চেম্বার';
    const hasFollowup = patient.visits.some(visit => !!visit.followUpDate);
    return `<button type="button" onclick="selectChamberPatient('${esc(patient.key)}')"
      class="w-full text-left px-3 py-3 border-b border-slate-100 dark:border-slate-700/60 ${patient.key === chamberSelectedPatientKey ? 'bg-brand/5' : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'}">
      <div class="flex justify-between gap-2">
        <span class="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">${esc(patient.name)}</span>
        <span class="text-[10px] text-slate-400 whitespace-nowrap">${esc(patient.latest.date || '')}</span>
      </div>
      <div class="text-[10px] text-slate-400 mt-1">${esc(patient.phone)} · ${patient.visits.length} ভিজিট</div>
      <div class="flex gap-1 mt-1">
        <span class="px-1.5 py-0.5 rounded-full text-[9px] ${latestDomain === 'home_service' ? 'bg-orange-50 text-orange-600' : 'bg-brand/10 text-brand'}">${domainLabel} · ${esc(patient.latest.category || '')}</span>
        ${hasFollowup ? '<span class="px-1.5 py-0.5 rounded-full text-[9px] bg-emerald-50 text-emerald-600">ফলো-আপ</span>' : ''}
      </div>
    </button>`;
  }).join('') : '<div class="text-xs text-slate-400 text-center py-8">কোনো রোগী পাওয়া যায়নি।</div>';

  const patient = patients.find(p => p.key === chamberSelectedPatientKey);
  renderChamberPatientProfile(patient);
}

const VALID_CHAMBER_VISIT_FILTERS = ['all', 'chamber', 'home_service', 'inbound', 'outbound'];

function matchesChamberVisitFilter(visit, filterKey) {
  const active = VALID_CHAMBER_VISIT_FILTERS.includes(filterKey) ? filterKey : 'all';
  if (active === 'all') return true;
  if (active === 'chamber' || active === 'home_service') return chamberServiceDomain(visit) === active;
  if (active === 'inbound' || active === 'outbound') return visit && visit.referralDirection === active;
  return true;
}

function setChamberVisitFilter(listType, filterKey) {
  const nextFilter = VALID_CHAMBER_VISIT_FILTERS.includes(filterKey) ? filterKey : 'all';
  if (listType === 'followup') chamberFollowupFilter = nextFilter;
  else chamberRecentFilter = nextFilter;
  renderChamberVisitData();
}

function renderChamberFilterPills(containerId, listType, activeFilter) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const options = [
    { id: 'all', label: 'সব' },
    { id: 'chamber', label: 'চেম্বার' },
    { id: 'home_service', label: 'হোম সার্ভিস' },
    { id: 'inbound', label: 'ইনবাউন্ড রেফারেল' },
    { id: 'outbound', label: 'আউটগোয়িং রেফারেল' },
  ];
  container.innerHTML = options.map(option => `
    <button type="button" onclick="setChamberVisitFilter('${listType}', '${option.id}')"
      class="px-2 py-1 text-[10px] rounded-full border ${activeFilter === option.id ? 'bg-brand/10 border-brand text-brand' : 'border-slate-200 dark:border-slate-600 text-slate-500'}">${option.label}</button>`).join('');
}

async function loadChamberPermissions() {
  const control = document.getElementById('chamber-manager-fee-control');
  const toggle = document.getElementById('chamber-manager-fee-toggle');
  if (!control || !toggle) return;
  if (!APP_STATE.isStaffMember) {
    control.classList.remove('hidden');
    control.classList.add('flex');
  } else {
    control.classList.add('hidden');
  }
  const res = await apiGetChamberPermissions();
  if (res.success) {
    chamberManagerCanEditFee = res.managerCanEditFee === true;
    toggle.checked = chamberManagerCanEditFee;
  }
}

async function toggleChamberManagerFeeEdit(enabled) {
  if (APP_STATE.isStaffMember || APP_STATE.readOnly) return;
  const res = await apiSetChamberPermissions(enabled);
  if (!res.success) {
    const toggle = document.getElementById('chamber-manager-fee-toggle');
    if (toggle) toggle.checked = chamberManagerCanEditFee;
    showChamberError(res.message);
    return;
  }
  chamberManagerCanEditFee = res.managerCanEditFee;
  toast('ম্যানেজার ফি এডিটের অনুমতি আপডেট হয়েছে।', 's');
}

function findChamberVisit(visitId) {
  const all = [
    ...(chamberVisitData.dayVisits || []),
    ...(chamberVisitData.followups || []),
    ...(chamberVisitData.recent || []),
  ];
  return all.find(visit => visit.id === visitId) || null;
}

function canEditChamberVisits() {
  return !APP_STATE.readOnly
    && (!APP_STATE.isStaffMember || ['manager', 'doctor'].includes(APP_STATE.staffRole));
}

function editChamberVisit(visitId) {
  if (!canEditChamberVisits()) return;
  const visit = findChamberVisit(visitId);
  if (!visit) {
    showChamberError('ভিজিটটি সেকশনের ডেটাতে পাওয়া যায়নি। তালিকা রিফ্রেশ করে আবার চেষ্টা করুন।');
    return;
  }

  chamberEditingVisitId = visitId;
  document.getElementById('chamber-phone').value = visit.phone || '';
  document.getElementById('chamber-name').value = visit.name || '';
  document.getElementById('chamber-age').value = visit.age || 0;
    const editDomain = chamberServiceDomain(visit);
    document.getElementById('chamber-service-domain').value = editDomain;
    renderChamberCategoryOptions(editDomain, visit.category || '');
    {const e=document.getElementById("chamber-status");if(e){e.value=chamberVisitStatus(visit);delete e.dataset.manualTouch;}}
    const _ad=document.getElementById("chamber-address");if(_ad)_ad.value=visit.address||"";
    setChamberVitalsFromVisit(visit);
    const _dg=document.getElementById("chamber-diagnosis");if(_dg)_dg.value=visit.diagnosis||"";
    const _st=document.getElementById("chamber-status");if(_st){_st.value=chamberVisitStatus(visit);delete _st.dataset.manualTouch;}
    document.getElementById('chamber-note').value = visit.note || '';
    const refDir = ['inbound', 'outbound'].includes(visit.referralDirection) ? visit.referralDirection : 'none';
    const refDirEl = document.getElementById('chamber-referral-direction');
    if (refDirEl) refDirEl.value = refDir;
    onChamberReferralDirectionChange(refDir);
    if (refDir !== 'none') {
      const refTypeEl = document.getElementById('chamber-referral-type');
      const refPartnerEl = document.getElementById('chamber-referral-partner');
      const refNoteEl = document.getElementById('chamber-referral-note');
      if (refTypeEl && visit.referralType) refTypeEl.value = visit.referralType;
      if (refPartnerEl) refPartnerEl.value = visit.referralPartner || '';
      if (refNoteEl) refNoteEl.value = visit.referralNote || '';
    }
    document.getElementById('chamber-followup').value = visit.followUpDate || '';
    document.getElementById('chamber-fee').value = visit.fee || 0;
  chamberPrescriptionDraft = (Array.isArray(visit.prescriptionItems) ? visit.prescriptionItems : []).map(item => ({ ...item }));
  renderChamberPrescriptionList();

  ['chamber-phone', 'chamber-name', 'chamber-age'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.readOnly = true;
  });

  const isOwner = !APP_STATE.isStaffMember;
  const isManager = APP_STATE.staffRole === 'manager';
  const canEditFee = isOwner || (isManager && chamberManagerCanEditFee);
  const feeInput = document.getElementById('chamber-fee');
  if (feeInput) feeInput.readOnly = !canEditFee;

  const lock = document.getElementById('chamber-edit-lock');
  if (lock) {
    lock.classList.remove('hidden');
    lock.textContent = `এডিট মোড · ভিজিট তারিখ: ${visit.date || '—'} · ফোন/নাম/বয়স লক`;
  }

  document.getElementById('chamber-save-btn').innerHTML = '<i class="fa-solid fa-floppy-disk mr-1"></i> পরিবর্তন সেভ';
  const sendButton = document.getElementById('chamber-send-btn');
  sendButton.textContent = 'বাতিল';
  sendButton.className = 'btn btn-secondary btn-block';
  sendButton.onclick = cancelChamberEdit;
  renderChamberNoteChips();
  document.getElementById('chamber-note').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function cancelChamberEdit() {
  chamberEditingVisitId = null;
  chamberPrescriptionDraft = [];
  renderChamberPrescriptionList();
  ['chamber-phone', 'chamber-name', 'chamber-age'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.readOnly = false;
  });
  const feeInput = document.getElementById('chamber-fee');
  if (feeInput) feeInput.readOnly = false;
  document.getElementById('chamber-phone').value = '';
  document.getElementById('chamber-name').value = '';
  document.getElementById('chamber-age').value = '';
    document.getElementById('chamber-service-domain').value = 'chamber';
    renderChamberCategoryOptions('chamber', 'Ortho');
    {const e=document.getElementById("chamber-status");if(e){e.value="Completed";delete e.dataset.manualTouch;}}
    ["chamber-address","chamber-diagnosis"].forEach(id=>{const el=document.getElementById(id);if(el)el.value="";});
    clearChamberVitalsFields();
    const _st=document.getElementById("chamber-status");if(_st){_st.value="Completed";delete _st.dataset.manualTouch;}
    document.getElementById('chamber-note').value = '';
    clearChamberVitalsFields();
    const refDirEl = document.getElementById('chamber-referral-direction');
    if (refDirEl) refDirEl.value = 'none';
    onChamberReferralDirectionChange('none');
    document.getElementById('chamber-followup').value = '';
  chamberPrescriptionDraft = [];
  renderChamberPrescriptionList();
  document.getElementById('chamber-fee').value = '';
  const lock = document.getElementById('chamber-edit-lock');
  if (lock) {
    lock.classList.add('hidden');
    lock.textContent = '';
  }
  document.getElementById('chamber-save-btn').innerHTML = '<i class="fa-solid fa-floppy-disk mr-1"></i> ভিজিট সেভ';
  const sendButton = document.getElementById('chamber-send-btn');
  sendButton.innerHTML = '<i class="fa-solid fa-cash-register mr-1"></i> সেভ করে ফার্মেসিতে পাঠান';
  sendButton.className = 'btn btn-brand-outline btn-block';
  sendButton.onclick = function () { saveChamberVisit(true); };
  renderChamberNoteChips();
}

async function deleteChamberVisit(visitId) {
  if (APP_STATE.readOnly || APP_STATE.isStaffMember && APP_STATE.staffRole !== 'manager') return;
  if (!visitId || !confirm('এই ভিজিট মুছে ফেলতে চান?')) return;
  const res = await apiDeleteChamberVisit(visitId);
  if (!res.success) {
    showChamberError(res.message);
    return;
  }
  if (chamberEditingVisitId === visitId) cancelChamberEdit();
  toast('ভিজিট মুছে ফেলা হয়েছে।', 's');
  await renderChamberVisitLists();
}

async function saveChamberVisit(sendToPos) {
  if (chamberSaving || guardReadOnly()) return;
  hideEl('chamber-error');
  if (!navigator.onLine) return showChamberError('ভিজিট সেভ করতে ইন্টারনেট সংযোগ প্রয়োজন।');

  const phone = normalizeChamberPhone(document.getElementById('chamber-phone').value);
  const name = document.getElementById('chamber-name').value.trim();
  const ageText = document.getElementById('chamber-age').value.trim();
  const age = ageText ? Number(ageText) : 0;
  const serviceDomain = document.getElementById('chamber-service-domain').value;
  const category = document.getElementById('chamber-category').value;
  const status = chamberVisitStatus({ status: document.getElementById("chamber-status")?.value });
    const address = (document.getElementById("chamber-address")?.value || "").trim();
    const vitalsPayload = collectChamberVitalsPayload();
    const vitals = vitalsPayload.vitals;
    const vitalsMap = vitalsPayload.vitalsMap;
    const diagnosis = (document.getElementById("chamber-diagnosis")?.value || "").trim();
    const note = document.getElementById('chamber-note').value.trim();
  const followUpDate = document.getElementById('chamber-followup').value;
  const feeText = document.getElementById('chamber-fee').value.trim();
  const fee = feeText ? Number(feeText) : 0;

  if (phone.replace(/\D/g, '').length < 5) return showChamberError('সঠিক ফোন নম্বর লিখুন।');
  if (phone.length > 24) return showChamberError('ফোন নম্বর ২৪ অক্ষরের মধ্যে লিখুন।');
  if (!name || name.length > 120) return showChamberError('রোগীর নাম লিখুন (সর্বোচ্চ ১২০ অক্ষর)।');
  if (!Number.isFinite(age) || age < 0) return showChamberError('বয়স সঠিকভাবে লিখুন।');
  if (!['chamber', 'home_service'].includes(serviceDomain)) return showChamberError('সেবার ধরন সঠিক নয়।');
  if (!CHAMBER_CATEGORIES.includes(category)) return showChamberError('ক্যাটাগরি নির্বাচন সঠিক নয়।');
  if (!Number.isFinite(fee) || fee < 0) return showChamberError('ফি সঠিকভাবে লিখুন।');

  chamberSaving = true;
  ['chamber-save-btn', 'chamber-send-btn'].forEach(id => {
    const button = document.getElementById(id);
    if (button) button.disabled = true;
  });
  try {
    if (chamberEditingVisitId) {
      const existing = findChamberVisit(chamberEditingVisitId);
      if (!existing) {
        showChamberError('এডিট করা ভিজিটটি খুঁজে পাওয়া যায়নি।');
        return;
      }
      const isOwner = !APP_STATE.isStaffMember;
      const isManager = APP_STATE.staffRole === 'manager';
      const canEditFee = isOwner || (isManager && chamberManagerCanEditFee);
      const fields = {
        serviceDomain,
        category,
        status,
        address,
        vitals,
        vitalsMap,
        diagnosis,
        note,
        followUpDate,
        fee: canEditFee ? round2(fee) : (existing.fee || 0),
        prescriptionItems: chamberPrescriptionDraft,
      };
      const res = await apiUpdateChamberVisit(chamberEditingVisitId, fields);
      if (!res.success) {
        showChamberError(res.message);
        return;
      }
      toast('ভিজিট আপডেট হয়েছে।', 's');
      cancelChamberEdit();
      await renderChamberVisitLists();
      return;
    }

    const visitRef = userCol('chamber_visits').doc();
    const visit = {
      id: visitRef.id,
      date: todayStr(),
      phone,
      name,
      age,
      serviceDomain,
      category,
      note,
      followUpDate,
      fee: round2(fee),
      prescriptionItems: chamberPrescriptionDraft,
      createdByUid: APP_STATE.currentUser.uid,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    };
    const addRes = await apiAddChamberVisit(visit);
    if (!addRes.success) throw new Error(addRes.message);

    document.getElementById('chamber-note').value = '';
    document.getElementById('chamber-followup').value = '';
      const savedRefDirEl = document.getElementById('chamber-referral-direction');
      if (savedRefDirEl) savedRefDirEl.value = 'none';
      onChamberReferralDirectionChange('none');
    toast('ভিজিট সেভ হয়েছে।', 's');
    await renderChamberVisitLists();

    if (sendToPos) {
      APP_STATE.posItems.push({
        isService: true,
        serviceCategory: category,
        serviceDomain,
        visitId: visit.id,
        medId: '',
        name: `${category} ফি — ${name}`,
        qty: 1,
        price: visit.fee,
        costPrice: 0,
        discountPct: 0,
        discountAmt: 0,
      });
      goTab('pos');
    }
  } catch (err) {
    showChamberError('ভিজিট সেভ করতে সমস্যা: ' + humanizeError(err));
  } finally {
    chamberSaving = false;
    ['chamber-save-btn', 'chamber-send-btn'].forEach(id => {
      const button = document.getElementById(id);
      if (button) button.disabled = false;
    });
  }
}

async function renderChamberVisitLists() {
  const followupsEl = document.getElementById('chamber-followups');
  const recentEl = document.getElementById('chamber-recent');
  if (!followupsEl || !recentEl) return;
  const requestId = ++chamberListRequest;
  try {
    const visits = userCol('chamber_visits');
    const selectedDate = chamberSelectedDate || todayStr();
    const [daySnapshot, followupSnapshot, recentSnapshot] = await Promise.all([
      visits.where('date', '==', selectedDate).get(),
      visits.where('followUpDate', '==', selectedDate).get(),
      visits.orderBy('createdAt', 'desc').limit(8).get(),
    ]);
    if (requestId !== chamberListRequest || selectedDate !== chamberSelectedDate) return;
    chamberVisitData = {
      date: selectedDate,
      dayVisits: daySnapshot.docs.map(doc => doc.data()),
      followups: followupSnapshot.docs.map(doc => doc.data()),
      recent: recentSnapshot.docs.map(doc => doc.data()),
    };
    renderChamberVisitData();
    renderChamberPatientManagement();
  } catch (err) {
    if (requestId !== chamberListRequest) return;
    const message = 'ভিজিট তালিকা লোড করতে সমস্যা: ' + humanizeError(err);
    followupsEl.textContent = message;
    recentEl.textContent = message;
    const chamberSummary = document.getElementById('chamber-summary');
    const homeSummary = document.getElementById('home-service-summary');
    if (chamberSummary) chamberSummary.textContent = message;
    if (homeSummary) homeSummary.textContent = message;
  }
}

const DEFAULT_CHAMBER_SERIAL_SLOTS = [
  { id: 'morning', label: 'সকাল স্লট', window: '09:00 - 12:30', capacity: 25, domains: ['chamber', 'referral'] },
  { id: 'evening', label: 'সন্ধ্যা স্লট', window: '16:00 - 21:00', capacity: 35, domains: ['chamber', 'referral'] },
  { id: 'home_visit', label: 'হোম সার্ভিস স্লট', window: 'দিনব্যাপী নির্ধারিত', capacity: 15, domains: ['home_service'] },
];

const CHAMBER_SERIAL_META_STORAGE_KEY = 'sohojtech_chamber_serial_meta_v1';

function loadChamberSerialSlots() {
  const cfg = loadChamberCustomConfig();
  const rawSlots = Array.isArray(cfg.serialSlots) && cfg.serialSlots.length ? cfg.serialSlots : DEFAULT_CHAMBER_SERIAL_SLOTS;
  return rawSlots.map((sl, idx) => ({
    id: String(sl.id || `slot_${idx + 1}`).trim(),
    label: String(sl.label || `স্লট ${idx + 1}`).trim(),
    window: String(sl.window || '').trim(),
    capacity: Math.max(1, Number(sl.capacity) || 20),
    domains: Array.isArray(sl.domains) && sl.domains.length ? sl.domains.slice() : ['chamber', 'home_service', 'referral'],
  }));
}

function saveChamberSerialSlots(slots) {
  const cfg = loadChamberCustomConfig();
  cfg.serialSlots = slots;
  saveChamberCustomConfig(cfg);
}

function loadChamberSerialMeta() {
  try {
    const raw = localStorage.getItem(CHAMBER_SERIAL_META_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveChamberSerialMeta(meta) {
  try {
    localStorage.setItem(CHAMBER_SERIAL_META_STORAGE_KEY, JSON.stringify(meta || {}));
  } catch (_) {}
}

function classifyChamberVisitStream(visit) {
  if (!visit) return 'chamber';
  const dir = String(visit.referralDirection || '').trim();
  const partner = String(visit.referralPartner || '').trim();
  const cat = String(visit.category || '').toLowerCase();
  if (dir === 'inbound' || dir === 'outbound' || partner || cat.includes('refer') || cat.includes('রেফার')) {
    return 'referral';
  }
  if (typeof chamberServiceDomain === 'function' && chamberServiceDomain(visit) === 'home_service') {
    return 'home_service';
  }
  return 'chamber';
}

function getSuggestedChamberSerialAndSlot(dateStr, streamKey) {
  const targetDate = dateStr || chamberSelectedDate || todayStr();
  const stream = ['chamber', 'home_service', 'referral'].includes(streamKey) ? streamKey : 'chamber';
  const slots = loadChamberSerialSlots().filter(sl => sl.domains.includes(stream));
  const fallbackSlot = slots[0] || loadChamberSerialSlots()[0];
  const dayVisits = (chamberVisitData && chamberVisitData.date === targetDate && Array.isArray(chamberVisitData.dayVisits))
    ? chamberVisitData.dayVisits
    : [];
  const meta = loadChamberSerialMeta();
  const existingSerials = dayVisits.map((v, i) => {
    const m = (v && v.id && meta[v.id]) || {};
    const num = Number(m.serialNo || v.serialNo || (i + 1));
    return Number.isFinite(num) && num > 0 ? num : (i + 1);
  });
  const nextSerial = existingSerials.length ? Math.max(...existingSerials) + 1 : 1;

  const slotCounts = {};
  dayVisits.forEach(v => {
    const m = (v && v.id && meta[v.id]) || {};
    const sId = m.slotId || v.slotId || (classifyChamberVisitStream(v) === 'home_service' ? 'home_visit' : 'evening');
    slotCounts[sId] = (slotCounts[sId] || 0) + 1;
  });

  const openSlot = slots.find(sl => (slotCounts[sl.id] || 0) < sl.capacity) || fallbackSlot;
  return {
    serialNo: nextSerial,
    slotId: openSlot ? openSlot.id : 'morning',
    slotLabel: openSlot ? openSlot.label : 'সকাল স্লট',
    slotCounts,
  };
}

function assignChamberVisitSerialSlot(visitId, nextSlotId, nextSerialNo) {
  if (!visitId) return;
  const meta = loadChamberSerialMeta();
  const current = meta[visitId] && typeof meta[visitId] === 'object' ? meta[visitId] : {};
  meta[visitId] = {
    ...current,
    slotId: nextSlotId !== undefined ? nextSlotId : current.slotId,
    serialNo: nextSerialNo !== undefined ? Math.max(1, Number(nextSerialNo) || 1) : current.serialNo,
  };
  saveChamberSerialMeta(meta);
  renderChamberSerialQueueBoard();
  toast('সিরিয়াল ও স্লট আপডেট হয়েছে।', 's');
}

function moveChamberVisitSerial(visitId, delta) {
  const targetDate = chamberSelectedDate || todayStr();
  const dayVisits = (chamberVisitData && chamberVisitData.date === targetDate && Array.isArray(chamberVisitData.dayVisits))
    ? chamberVisitData.dayVisits.slice()
    : [];
  if (!dayVisits.length) return;
  const ordered = getOrderedChamberQueueItems(dayVisits);
  const idx = ordered.findIndex(v => v.id === visitId);
  if (idx === -1) return;
  const swapIdx = idx + delta;
  if (swapIdx < 0 || swapIdx >= ordered.length) return;
  const a = ordered[idx];
  const b = ordered[swapIdx];
  const meta = loadChamberSerialMeta();
  const serialA = a._serialNo;
  const serialB = b._serialNo;
  meta[a.id] = { ...(meta[a.id] || {}), serialNo: serialB };
  meta[b.id] = { ...(meta[b.id] || {}), serialNo: serialA };
  saveChamberSerialMeta(meta);
  renderChamberSerialQueueBoard();
}

function addChamberSerialSlotConfig() {
  const labelEl = document.getElementById('chamber-new-slot-label');
  const windowEl = document.getElementById('chamber-new-slot-window');
  const capEl = document.getElementById('chamber-new-slot-cap');
  const domainEl = document.getElementById('chamber-new-slot-domain');
  const label = String(labelEl?.value || '').trim();
  if (!label) return toast('আগে স্লটের নাম লিখুন।', 'w');
  const win = String(windowEl?.value || '').trim() || 'নির্ধারিত সময়';
  const cap = Math.max(1, Number(capEl?.value) || 20);
  const domVal = domainEl?.value || 'all';
  const domains = domVal === 'all' ? ['chamber', 'home_service', 'referral'] : [domVal];
  const id = 'slot_' + Date.now();
  const slots = loadChamberSerialSlots();
  slots.push({ id, label, window: win, capacity: cap, domains });
  saveChamberSerialSlots(slots);
  if (labelEl) labelEl.value = '';
  if (windowEl) windowEl.value = '';
  renderChamberSerialQueueBoard();
  toast('নতুন স্লট যুক্ত হয়েছে।', 's');
}

function removeChamberSerialSlotConfig(slotId) {
  const slots = loadChamberSerialSlots();
  if (slots.length <= 1) return toast('অন্তত একটি স্লট রাখা দরকার।', 'w');
  const next = slots.filter(sl => sl.id !== slotId);
  saveChamberSerialSlots(next);
  renderChamberSerialQueueBoard();
  toast('স্লট বাদ দেওয়া হয়েছে।', 's');
}

function getOrderedChamberQueueItems(visits) {
  const meta = loadChamberSerialMeta();
  const slots = loadChamberSerialSlots();
  const slotMap = Object.fromEntries(slots.map(sl => [sl.id, sl]));
  return (Array.isArray(visits) ? visits : []).map((v, i) => {
    const stream = classifyChamberVisitStream(v);
    const m = (v && v.id && meta[v.id]) || {};
    const slotId = m.slotId || v.slotId || (stream === 'home_service' ? 'home_visit' : 'evening');
    const serialNo = Number(m.serialNo || v.serialNo || (i + 1));
    return {
      ...v,
      _stream: stream,
      _slotId: slotId,
      _slotLabel: (slotMap[slotId] && slotMap[slotId].label) || slotId,
      _serialNo: Number.isFinite(serialNo) && serialNo > 0 ? serialNo : (i + 1),
    };
  }).sort((a, b) => a._serialNo - b._serialNo);
}

let chamberActiveQueueStream = 'all';

function setChamberQueueStreamFilter(stream) {
  chamberActiveQueueStream = ['all', 'chamber', 'home_service', 'referral'].includes(stream) ? stream : 'all';
  renderChamberSerialQueueBoard();
}

function renderChamberSerialQueueBoard() {
  const host = document.getElementById('chamber-serial-queue-board');
  if (!host) return;
  const targetDate = chamberSelectedDate || todayStr();
  const rawVisits = (chamberVisitData && chamberVisitData.date === targetDate && Array.isArray(chamberVisitData.dayVisits))
    ? chamberVisitData.dayVisits
    : [];
  const ordered = getOrderedChamberQueueItems(rawVisits);
  const slots = loadChamberSerialSlots();
  const suggestion = getSuggestedChamberSerialAndSlot(targetDate, chamberActiveQueueStream === 'all' ? 'chamber' : chamberActiveQueueStream);

  const counts = {
    all: ordered.length,
    chamber: ordered.filter(x => x._stream === 'chamber').length,
    home_service: ordered.filter(x => x._stream === 'home_service').length,
    referral: ordered.filter(x => x._stream === 'referral').length,
  };

  const filtered = chamberActiveQueueStream === 'all'
    ? ordered
    : ordered.filter(x => x._stream === chamberActiveQueueStream);

  const streamBadge = (st) => {
    if (st === 'home_service') return '<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-teal-50 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300">হোম সার্ভিস</span>';
    if (st === 'referral') return '<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">রেফারেল</span>';
    return '<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">চেম্বার</span>';
  };

  const slotCards = slots.map(sl => {
    const used = ordered.filter(x => x._slotId === sl.id).length;
    const pct = Math.min(100, Math.round((used / Math.max(1, sl.capacity)) * 100));
    return `
      <div class="border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50/70 dark:bg-slate-800/70 space-y-1">
        <div class="flex items-center justify-between gap-1">
          <span class="text-xs font-bold text-slate-800 dark:text-white">${esc(sl.label)}</span>
          <span class="text-[11px] font-semibold text-brand">${used}/${sl.capacity}</span>
        </div>
        <div class="text-[10px] text-slate-500">${esc(sl.window)}</div>
        <div class="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
          <div class="h-full bg-brand" style="width:${pct}%"></div>
        </div>
      </div>`;
  }).join('');

  const rowsHtml = filtered.length
    ? filtered.map((item, idx) => {
      const st = String(item.status || 'Scheduled');
      const slotOptions = slots.map(sl => `<option value="${esc(sl.id)}" ${item._slotId === sl.id ? 'selected' : ''}>${esc(sl.label)}</option>`).join('');
      const extraInfo = item._stream === 'home_service'
        ? (item.address ? `ঠিকানা: ${item.address}` : '')
        : (item._stream === 'referral'
          ? `রেফারেল: ${item.referralPartner || item.category || ''}`
          : (item.category || ''));
      return `
        <div class="border border-slate-200 dark:border-slate-700 rounded-lg p-3 bg-white dark:bg-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-start gap-2.5 min-w-0">
            <span class="px-2 py-1 text-xs font-bold rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shrink-0">#${item._serialNo}</span>
            <div class="min-w-0 space-y-0.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-sm font-bold text-slate-800 dark:text-white">${esc(item.name || 'নাম নেই')}</span>
                ${streamBadge(item._stream)}
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">${esc(st)}</span>
              </div>
              <div class="text-xs text-slate-500 flex flex-wrap gap-2">
                ${item.phone ? `<span><i class="fa-solid fa-phone mr-1"></i>${esc(item.phone)}</span>` : ''}
                ${extraInfo ? `<span>· ${esc(extraInfo)}</span>` : ''}
                ${item.vitals ? `<span>· ${esc(item.vitals)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <select onchange="assignChamberVisitSerialSlot('${esc(item.id)}', this.value)" class="px-2 py-1 text-[11px] border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
              ${slotOptions}
            </select>
            ${idx > 0 ? `<button type="button" onclick="moveChamberVisitSerial('${esc(item.id)}', -1)" class="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-600" title="উপরে নিন"><i class="fa-solid fa-arrow-up"></i></button>` : ''}
            ${idx < filtered.length - 1 ? `<button type="button" onclick="moveChamberVisitSerial('${esc(item.id)}', 1)" class="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-600" title="নিচে নিন"><i class="fa-solid fa-arrow-down"></i></button>` : ''}
            ${item.id ? `<button type="button" onclick="editChamberVisit('${esc(item.id)}')" class="px-2 py-1 text-[11px] font-semibold rounded bg-brand/10 text-brand">ওপেন</button>` : ''}
            ${item.id && st === 'Scheduled' ? `<button type="button" onclick="quickCompleteChamberVisit('${esc(item.id)}')" class="px-2 py-1 text-[11px] font-semibold rounded bg-emerald-50 text-emerald-700">সম্পন্ন</button>` : ''}
          </div>
        </div>`;
    }).join('')
    : '<div class="text-xs text-slate-400 text-center py-4 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">নির্বাচিত তারিখে এই ধারায় কোনো সিরিয়াল নেই। পরবর্তী সিরিয়াল হবে #' + suggestion.serialNo + '।</div>';

  host.innerHTML = `
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 class="font-bold text-slate-800 dark:text-white text-sm"><i class="fa-solid fa-list-ol mr-1.5 text-brand"></i>স্মার্ট সিরিয়াল কিউ ও স্লট বোর্ড (${esc(targetDate)})</h4>
          <p class="text-[11px] text-slate-500">পরবর্তী সিরিয়াল: <strong>#${suggestion.serialNo}</strong> · প্রস্তাবিত স্লট: <strong>${esc(suggestion.slotLabel)}</strong></p>
        </div>
        <div class="flex flex-wrap gap-1">
          <button type="button" onclick="setChamberQueueStreamFilter('all')" class="px-2.5 py-1 text-[11px] font-semibold rounded-full ${chamberActiveQueueStream === 'all' ? 'bg-brand text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">সব (${counts.all})</button>
          <button type="button" onclick="setChamberQueueStreamFilter('chamber')" class="px-2.5 py-1 text-[11px] font-semibold rounded-full ${chamberActiveQueueStream === 'chamber' ? 'bg-brand text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">চেম্বার (${counts.chamber})</button>
          <button type="button" onclick="setChamberQueueStreamFilter('home_service')" class="px-2.5 py-1 text-[11px] font-semibold rounded-full ${chamberActiveQueueStream === 'home_service' ? 'bg-brand text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">হোম সার্ভিস (${counts.home_service})</button>
          <button type="button" onclick="setChamberQueueStreamFilter('referral')" class="px-2.5 py-1 text-[11px] font-semibold rounded-full ${chamberActiveQueueStream === 'referral' ? 'bg-brand text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">রেফারেল (${counts.referral})</button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">${slotCards}</div>

      <div class="space-y-2">${rowsHtml}</div>

      <details class="border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50/50 dark:bg-slate-900/30">
        <summary class="text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">স্লট ম্যানেজমেন্ট (নতুন স্লট যোগ / ক্যাপাসিটি দেখুন)</summary>
        <div class="mt-2.5 space-y-2">
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-1.5">
            <input id="chamber-new-slot-label" type="text" maxlength="60" placeholder="স্লটের নাম (যেমন: দুপুর স্লট)" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700"/>
            <input id="chamber-new-slot-window" type="text" maxlength="60" placeholder="সময় (যেমন: 13:00 - 15:00)" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700"/>
            <input id="chamber-new-slot-cap" type="number" min="1" max="500" value="20" placeholder="ক্যাপাসিটি" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700"/>
            <select id="chamber-new-slot-domain" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-700">
              <option value="all">সব ধারা</option>
              <option value="chamber">চেম্বার</option>
              <option value="home_service">হোম সার্ভিস</option>
              <option value="referral">রেফারেল</option>
            </select>
          </div>
          <button type="button" onclick="addChamberSerialSlotConfig()" class="btn btn-xs btn-primary">+ স্লট যোগ করুন</button>
          <div class="flex flex-wrap gap-1.5 pt-1">
            ${slots.map(sl => `<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600">${esc(sl.label)} (${esc(sl.window)} · max ${sl.capacity}) ${slots.length > 1 ? `<button type="button" onclick="removeChamberSerialSlotConfig('${esc(sl.id)}')" class="text-rose-500 font-bold">&times;</button>` : ''}</span>`).join('')}
          </div>
        </div>
      </details>
    </div>`;
}

function renderChamberVisitData() {
  const chamberSummary = document.getElementById('chamber-summary');
  const homeSummary = document.getElementById('home-service-summary');
  const followupsEl = document.getElementById('chamber-followups');
  const recentEl = document.getElementById('chamber-recent');
  if (!chamberSummary || !homeSummary || !followupsEl || !recentEl) return;

  const visitDomain = visit => chamberServiceDomain(visit);
  const chamberVisits = chamberVisitData.dayVisits.filter(visit => visitDomain(visit) === 'chamber');
  const homeVisits = chamberVisitData.dayVisits.filter(visit => visitDomain(visit) === 'home_service');
  const chamberFollowups = chamberVisitData.followups.filter(visit => visitDomain(visit) === 'chamber');
  const homeFollowups = chamberVisitData.followups.filter(visit => visitDomain(visit) === 'home_service');
  const totalFee = visits => round2(visits.reduce((sum, visit) => sum + (Number(visit.fee) || 0), 0));
  chamberSummary.innerHTML = `ভিজিট: <strong>${chamberVisits.length}</strong> · মোট ফি: <strong>৳${fmt(totalFee(chamberVisits))}</strong> · আজকের ফলো-আপ: <strong>${chamberFollowups.length}</strong>`;
  homeSummary.innerHTML = `হোম সার্ভিস: <strong>${homeVisits.length}</strong> · মোট চার্জ: <strong>৳${fmt(totalFee(homeVisits))}</strong> · আজকের কেয়ার ফলো-আপ: <strong>${homeFollowups.length}</strong>`;

  const followups = chamberVisitData.followups
    .filter(visit => matchesChamberVisitFilter(visit, chamberFollowupFilter))
    .sort((a, b) => chamberVisitTime(a) - chamberVisitTime(b));
  const recent = chamberVisitData.recent
    .filter(visit => matchesChamberVisitFilter(visit, chamberRecentFilter));

  renderChamberFilterPills('chamber-followup-filters', 'followup', chamberFollowupFilter);
  renderChamberFilterPills('chamber-recent-filters', 'recent', chamberRecentFilter);
  followupsEl.innerHTML = followups.length
    ? followups.map(visit => renderChamberVisitRow(visit, true)).join('')
    : '<div class="text-xs text-slate-400 py-2">এই তারিখে কোনো ফলো-আপ নেই।</div>';
  recentEl.innerHTML = recent.length
    ? recent.map(visit => renderChamberVisitRow(visit, false)).join('')
    : '<div class="text-xs text-slate-400 py-2">কোনো সাম্প্রতিক ভিজিট নেই।</div>';
}

async function quickCompleteChamberVisit(visitId){
  if(!visitId||guardReadOnly())return;
  try{
    const r=await apiUpdateChamberVisit(visitId,{status:"Completed"});
    if(!r||!r.success)return toast((r&&r.message)||"স্ট্যাটাস আপডেট ব্যর্থ","e");
    toast("ভিজিট সম্পন্ন হিসেবে মার্ক করা হয়েছে।","s");
    await renderChamberVisitLists();
  }catch(err){toast("আপডেট করতে সমস্যা: "+humanizeError(err),"e");}
}

function renderChamberReferralBadge(visit) {
  const dir = visit && ['inbound', 'outbound'].includes(visit.referralDirection) ? visit.referralDirection : 'none';
  if (dir === 'none') return '';
  const isInbound = dir === 'inbound';
  const badgeLabel = isInbound ? 'ইনবাউন্ড রেফারেল' : 'আউটগোয়িং রেফারেল';
  const badgeCls = isInbound
    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200'
    : 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200';
  const typeMap = {
    doctor: 'ডাক্তার',
    hospital: 'হাসপাতাল/ক্লিনিক',
    diagnostic: 'ডায়াগনস্টিক/ল্যাব',
    pharmacy: 'ফার্মেসি',
    physiotherapy: 'ফিজিওথেরাপি',
    homecare: 'হোম কেয়ার',
    other: 'অন্যান্য',
  };
  const typeLabel = visit.referralType ? (typeMap[visit.referralType] || visit.referralType) : '';
  const partnerText = visit.referralPartner ? esc(visit.referralPartner) : '';
  const noteText = visit.referralNote ? esc(visit.referralNote) : '';
  const metaParts = [typeLabel ? esc(typeLabel) : '', partnerText].filter(Boolean).join(' · ');
  return `<div class="text-[11px] mt-0.5 flex items-center flex-wrap gap-1.5"><span class="px-1.5 py-0.5 rounded text-[10px] font-semibold ${badgeCls}"><i class="fa-solid ${isInbound ? 'fa-arrow-right-to-bracket' : 'fa-arrow-right-from-bracket'} mr-1"></i>${badgeLabel}</span>${metaParts ? `<span class="text-slate-600 dark:text-slate-300 font-medium">${metaParts}</span>` : ''}${noteText ? `<span class="text-slate-500 dark:text-slate-400">(${noteText})</span>` : ''}</div>`;
}

function renderChamberVisitRow(visit, isFollowup) {
  const dateLabel = isFollowup ? visit.followUpDate : visit.date;
  const domainLabel = chamberServiceDomain(visit) === 'home_service' ? 'হোম সার্ভিস' : 'চেম্বার';
  const st = chamberVisitStatus(visit);
  const stCls = st === 'Scheduled' ? 'bg-amber-100 text-amber-800' : (st === 'Cancelled' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700');
  const canEdit = !APP_STATE.readOnly && (!APP_STATE.isStaffMember || ['manager', 'doctor'].includes(APP_STATE.staffRole));
  const canDelete = !APP_STATE.readOnly && (!APP_STATE.isStaffMember || APP_STATE.staffRole === 'manager');
  const prescriptionCount = Array.isArray(visit.prescriptionItems) ? visit.prescriptionItems.length : 0;
  const visitId = esc(visit.id || '');
  const actions = visit.id ? `<div class="flex justify-end gap-3 mt-1 flex-wrap">${canEdit && st === 'Scheduled' ? `<button type="button" onclick="quickCompleteChamberVisit('${visitId}')" class="text-emerald-600 text-[11px] font-semibold"><i class="fa-solid fa-check mr-1"></i>সম্পন্ন করুন</button>` : ''}${prescriptionCount ? `<button type="button" onclick="printChamberPrescription('${visitId}')" class="text-slate-500 text-[11px] font-semibold"><i class="fa-solid fa-print mr-1"></i>প্রেসক্রিপশন</button>${canManagePrescriptions() ? `<button type="button" onclick="sendChamberPrescriptionsToPOS('${visitId}')" class="text-emerald-600 text-[11px] font-semibold"><i class="fa-solid fa-capsules mr-1"></i>স্টক ওষুধ POS</button>` : ''}` : ''}${canEdit ? `<button type="button" onclick="editChamberVisit('${visitId}')" class="text-brand text-[11px] font-semibold"><i class="fa-solid fa-pen mr-1"></i>এডিট</button>` : ''}${canDelete ? `<button type="button" onclick="deleteChamberVisit('${visitId}')" class="text-red-500 text-[11px] font-semibold"><i class="fa-solid fa-trash mr-1"></i>মুছুন</button>` : ''}</div>` : '';
  const vd = [visit.vitals ? `ভাইটালস: ${esc(visit.vitals)}` : '', visit.diagnosis ? `ডায়াগনসিস: ${esc(visit.diagnosis)}` : ''].filter(Boolean).join(' · ');
  return `<div class="border-b border-slate-100 dark:border-slate-700/60 pb-2 last:border-0"><div class="flex justify-between items-center gap-2"><span class="font-semibold text-slate-700 dark:text-slate-200 truncate">${esc(visit.name || '')}</span><div class="flex items-center gap-1.5 shrink-0"><span class="px-1.5 py-0.5 rounded text-[10px] font-semibold ${stCls}">${esc(chamberStatusLabel(st))}</span><span class="text-[11px] text-slate-400 whitespace-nowrap">${esc(dateLabel)}</span></div></div><div class="text-[11px] text-slate-500 dark:text-slate-400">${esc(domainLabel)} · ${esc(visit.phone || '')} · ${esc(visit.category || '')}${visit.fee ? ` · ৳${fmt(visit.fee)}` : ''}</div>${visit.address ? `<div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5"><i class="fa-solid fa-location-dot mr-1 text-slate-400"></i>${esc(visit.address)}</div>` : ''}${vd ? `<div class="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">${vd}</div>` : ''}${renderChamberReferralBadge(visit)}${visit.note ? `<div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${esc(visit.note)}</div>` : ''}${actions}</div>`;
}

function showChamberError(message) {
  const error = document.getElementById('chamber-error');
  if (!error) return toast(message, 'e');
  error.textContent = message;
  error.classList.remove('hidden');
}

window.refreshChamberFreePrescriptionBuilder = () => setChamberPrescriptionMode('freetext');
window.refreshChamberMasterPrescriptionResults = () => renderChamberMasterPrescriptionResults(document.getElementById('chamber-p-master-search')?.value || '');
