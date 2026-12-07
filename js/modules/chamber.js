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

const CHAMBER_CATEGORIES = ['Ortho', 'General', 'Procedure', 'HomeCare'];
const CHAMBER_NOTE_CHIPS = {
  chamber: ['Ortho Follow-up', 'General Review', 'Procedure', 'Physio Referral'],
  home_service: ['Saline', 'Cannulation', 'Wound Dressing', 'Stitch/Stapler Removal', 'Catheter/NG Tube', 'Diabetic Foot Care'],
};

function chamberServiceDomain(visit) {
  return visit.serviceDomain || (visit.category === 'HomeCare' ? 'home_service' : 'chamber');
}

function renderChamberModule() {
  const container = document.getElementById('chamber-content');
  if (!container) return;
  chamberSelectedDate = chamberSelectedDate || todayStr();

  container.innerHTML = `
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
        <p class="text-[11px] text-slate-400 -mt-3 mb-3">Talukdar Chikitsaloy · Chamber, Ortho, Procedure &amp; HomeCare</p>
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
              <option value="Ortho">Ortho</option>
              <option value="General">General</option>
              <option value="Procedure">Procedure</option>
              <option value="HomeCare">HomeCare</option>
            </select>
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-semibold text-slate-500 mb-1">দ্রুত নোট</label>
            <div id="chamber-note-chips" class="flex flex-wrap gap-1.5 mb-2"></div>
            <textarea id="chamber-note" rows="2" maxlength="1000" placeholder="সংক্ষিপ্ত নোট (ঐচ্ছিক)"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"></textarea>
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-semibold text-slate-500 mb-1">ওষুধ রেফারেন্স (শুধু দেখুন / নোটে যোগ করুন)</label>
            <input id="chamber-medicine-search" type="search" oninput="renderChamberMedicineReferences(this.value)" placeholder="Brand / Generic / Strength খুঁজুন"
              class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/>
            <div id="chamber-medicine-results" class="mt-2 space-y-1"></div>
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
  `;

  renderChamberNoteChips();
  renderChamberMedicineReferences('');
  loadChamberPermissions();
  renderChamberVisitLists();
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
    const addressEl = document.getElementById('chamber-address-reference');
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
  container.innerHTML = CHAMBER_NOTE_CHIPS[domain]
    .map(chip => `<button type="button" onclick="appendChamberNote('${esc(chip)}')" class="px-2 py-1 text-[11px] rounded-full border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-brand hover:text-brand">${esc(chip)}</button>`)
    .join('');
}

function onChamberServiceDomainChange(domain) {
  const category = document.getElementById('chamber-category');
  if (category && domain === 'home_service') category.value = 'HomeCare';
  else if (category && category.value === 'HomeCare') category.value = 'General';
  renderChamberNoteChips();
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

function setChamberVisitFilter(listType, domain) {
  if (listType === 'followup') chamberFollowupFilter = domain;
  else chamberRecentFilter = domain;
  renderChamberVisitData();
}

function renderChamberFilterPills(containerId, listType, activeDomain) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const options = [
    { id: 'all', label: 'সব' },
    { id: 'chamber', label: 'চেম্বার' },
    { id: 'home_service', label: 'হোম সার্ভিস' },
  ];
  container.innerHTML = options.map(option => `
    <button type="button" onclick="setChamberVisitFilter('${listType}', '${option.id}')"
      class="px-2 py-1 text-[10px] rounded-full border ${activeDomain === option.id ? 'bg-brand/10 border-brand text-brand' : 'border-slate-200 dark:border-slate-600 text-slate-500'}">${option.label}</button>`).join('');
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
    && (!APP_STATE.isStaffMember || APP_STATE.staffRole === 'manager');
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
  document.getElementById('chamber-service-domain').value = chamberServiceDomain(visit);
  document.getElementById('chamber-category').value = CHAMBER_CATEGORIES.includes(visit.category) ? visit.category : 'General';
  document.getElementById('chamber-note').value = visit.note || '';
  document.getElementById('chamber-followup').value = visit.followUpDate || '';
  document.getElementById('chamber-fee').value = visit.fee || 0;

  ['chamber-phone', 'chamber-name', 'chamber-age'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.readOnly = true;
  });

  const canEditFee = !APP_STATE.isStaffMember || chamberManagerCanEditFee;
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
  document.getElementById('chamber-category').value = 'Ortho';
  document.getElementById('chamber-note').value = '';
  document.getElementById('chamber-followup').value = '';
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
  if (!canEditChamberVisits()) return;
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
      const canEditFee = !APP_STATE.isStaffMember || chamberManagerCanEditFee;
      const fields = {
        serviceDomain,
        category,
        note,
        followUpDate,
        fee: canEditFee ? round2(fee) : (existing.fee || 0),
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
      createdByUid: APP_STATE.currentUser.uid,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    };
    await visitRef.set(visit);

    document.getElementById('chamber-note').value = '';
    document.getElementById('chamber-followup').value = '';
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
    .filter(visit => chamberFollowupFilter === 'all' || visitDomain(visit) === chamberFollowupFilter)
    .sort((a, b) => chamberVisitTime(a) - chamberVisitTime(b));
  const recent = chamberVisitData.recent
    .filter(visit => chamberRecentFilter === 'all' || visitDomain(visit) === chamberRecentFilter);

  renderChamberFilterPills('chamber-followup-filters', 'followup', chamberFollowupFilter);
  renderChamberFilterPills('chamber-recent-filters', 'recent', chamberRecentFilter);
  followupsEl.innerHTML = followups.length
    ? followups.map(visit => renderChamberVisitRow(visit, true)).join('')
    : '<div class="text-xs text-slate-400 py-2">এই তারিখে কোনো ফলো-আপ নেই।</div>';
  recentEl.innerHTML = recent.length
    ? recent.map(visit => renderChamberVisitRow(visit, false)).join('')
    : '<div class="text-xs text-slate-400 py-2">কোনো সাম্প্রতিক ভিজিট নেই।</div>';
}

function renderChamberVisitRow(visit, isFollowup) {
  const dateLabel = isFollowup ? visit.followUpDate : visit.date;
  const domainLabel = chamberServiceDomain(visit) === 'home_service' ? 'হোম সার্ভিস' : 'চেম্বার';
  const canEditOrDelete = !APP_STATE.readOnly
    && (!APP_STATE.isStaffMember || APP_STATE.staffRole === 'manager');
  const visitId = esc(visit.id || '');
  const actions = canEditOrDelete && visit.id ? `
    <div class="flex justify-end gap-3 mt-1">
      <button type="button" onclick="editChamberVisit('${visitId}')" class="text-brand text-[11px] font-semibold"><i class="fa-solid fa-pen mr-1"></i>এডিট</button>
      <button type="button" onclick="deleteChamberVisit('${visitId}')" class="text-red-500 text-[11px] font-semibold"><i class="fa-solid fa-trash mr-1"></i>মুছুন</button>
    </div>` : '';
  return `<div class="border-b border-slate-100 dark:border-slate-700/60 pb-2 last:border-0">
    <div class="flex justify-between gap-2">
      <span class="font-semibold text-slate-700 dark:text-slate-200 truncate">${esc(visit.name || '')}</span>
      <span class="text-[11px] text-slate-400 whitespace-nowrap">${esc(dateLabel)}</span>
    </div>
    <div class="text-[11px] text-slate-500 dark:text-slate-400">${esc(domainLabel)} · ${esc(visit.phone || '')} · ${esc(visit.category || '')}${visit.fee ? ` · ৳${fmt(visit.fee)}` : ''}</div>
    ${visit.note ? `<div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${esc(visit.note)}</div>` : ''}
    ${actions}
  </div>`;
}

function showChamberError(message) {
  const error = document.getElementById('chamber-error');
  if (!error) return toast(message, 'e');
  error.textContent = message;
  error.classList.remove('hidden');
}
