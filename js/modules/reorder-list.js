'use strict';

// ════════════════════════════════════════════════════════════
// REORDER QUICK-LIST MODULE — ধাপ ৩৩.৩
// Dashboard-এর স্টকশূন্য/স্বল্প-স্টক suggestion থেকে ট্রিগার হয়।
// preferredSupplierId (ধাপ ৩৩.২) অনুযায়ী গ্রুপ, ভেতরে preferredRepId
// অনুযায়ী সাব-গ্রুপ। কোনো navigate নেই — সম্পূর্ণ ইনলাইন মডাল।
// কপি-বাটন ছাড়া কোনো auto-send/API-cost নেই — সম্পূর্ণ rule-based,
// ফ্রি-টিয়ার ফিচার (AI Business Assistant/ধাপ ৩৪-এ পরে reorderListDraft
// হিসেবে এক্সপোজ হবে, কিন্তু এই rule-based ভার্সনই সবসময় fallback থাকবে)।
// ════════════════════════════════════════════════════════════

// ────────────────────────────────────────────────────────────
// DATA — candidates বের করা ও গ্রুপ করা
// ────────────────────────────────────────────────────────────
function getReorderCandidates() {
  const to = todayStr();
  const from = addDaysStr(to, -29);
  const stockHealth = buildAnalyticsStockHealth(
    APP_STATE.inventory,
    APP_STATE.sales,
    from,
    to,
    APP_STATE.purchases,
    APP_STATE.medicines,
    { includeZeroStock: true }
  );
  const healthByMedId = new Map(stockHealth.map(row => [row.medId, row]));

  return APP_STATE.inventory
    .filter(inv => inv.status === 'out' || inv.status === 'low')
    .map(inv => {
      const med = APP_STATE.medicines.find(m => m.id === inv.medId);
      const health = healthByMedId.get(inv.medId) || {};
      const isHoldExpired = health.daysLeft !== null && health.daysLeft !== undefined && health.daysLeft <= 0;
      const hasActiveDemand = !health.isDead && !health.isSlow
        && (Number(health.velocity) > 0 || (health.daysSinceLastSold !== null && health.daysSinceLastSold < 30));
      const priorityClass = health.isDead || isHoldExpired ? 'hold'
        : health.isSlow ? 'slow'
          : hasActiveDemand ? 'active'
            : 'hold';
      return {
        medId: inv.medId,
        brand: inv.brand,
        doseForm: inv.doseForm,
        strength: inv.strength,
        totalStock: inv.totalStock,
        status: inv.status,
        preferredSupplierId: med?.preferredSupplierId || '',
        preferredRepId: med?.preferredRepId || '',
        isDead: !!health.isDead,
        isSlow: !!health.isSlow,
        isExpired: isHoldExpired,
        neverSold: !!health.neverSold,
        daysSinceLastSold: health.daysSinceLastSold ?? null,
        lastSoldDate: health.lastSoldDate || 'কখনো বিক্রি হয়নি',
        daysLeft: health.daysLeft ?? null,
        velocity: Number(health.velocity) || 0,
        suggestedReorderQty: health.suggestedReorderQty,
        purchaseCount: health.purchaseCount ?? 0,
        averagePurchaseIntervalDays: health.averagePurchaseIntervalDays ?? null,
        priorityClass,
        hasActiveDemand,
      };
    })
    .sort((a, b) => {
      const classRank = { active: 0, slow: 1, hold: 2 };
      const rankDiff = classRank[a.priorityClass] - classRank[b.priorityClass];
      if (rankDiff) return rankDiff;
      const outDiff = (a.status === 'out' ? 0 : 1) - (b.status === 'out' ? 0 : 1);
      if (outDiff) return outDiff;
      if (a.priorityClass === 'active') {
        return b.velocity - a.velocity || (b.suggestedReorderQty || 0) - (a.suggestedReorderQty || 0);
      }
      if (a.neverSold !== b.neverSold) return a.neverSold ? -1 : 1;
      return (b.daysSinceLastSold || 0) - (a.daysSinceLastSold || 0);
    });
}

// রিটার্ন করে: { supplierGroups: [{supplierId, supplier, repGroups:[{repId,repName,repPhone,meds}], noRepMeds}], unassigned: [] }
function buildReorderGroups(candidates) {
  const bySupplier = new Map();
  const unassigned = [];

  candidates.forEach(c => {
    if (!c.preferredSupplierId) { unassigned.push(c); return; }
    const supplier = APP_STATE.suppliers.find(s => s.id === c.preferredSupplierId);
    if (!supplier) {
      // ✅ সরবরাহকারী মুছে ফেলা হয়ে থাকলে — silently unassigned-এ ফেলা না দিয়ে
      // আলাদা ট্যাগ সহ unassigned-এ রাখা হচ্ছে, যাতে ইউজার বুঝতে পারেন কেন এটা এখানে
      unassigned.push({ ...c, supplierDeleted: true });
      return;
    }
    if (!bySupplier.has(c.preferredSupplierId)) {
      bySupplier.set(c.preferredSupplierId, { supplier, repMap: new Map(), noRepMeds: [] });
    }
    const bucket = bySupplier.get(c.preferredSupplierId);
    if (c.preferredRepId) {
      if (!bucket.repMap.has(c.preferredRepId)) bucket.repMap.set(c.preferredRepId, []);
      bucket.repMap.get(c.preferredRepId).push(c);
    } else {
      bucket.noRepMeds.push(c);
    }
  });

  const supplierGroups = Array.from(bySupplier.entries()).map(([supplierId, bucket]) => ({
    supplierId,
    supplier: bucket.supplier,
    repGroupKeys: Array.from(bucket.repMap.keys()), // পরে representative নাম বসানোর জন্য রাখা হলো
    repMap: bucket.repMap,
    noRepMeds: bucket.noRepMeds,
  }));

  return { supplierGroups, unassigned };
}

// ────────────────────────────────────────────────────────────
// REPRESENTATIVES — শুধু যেসব সরবরাহকারীর গ্রুপে repId লাগবে, তাদেরই ফেচ
// ────────────────────────────────────────────────────────────
async function fetchRepsForSupplierGroups(supplierGroups) {
  const repDataMap = {}; // supplierId -> { repId -> {name, phone} }
  const needed = supplierGroups.filter(g => g.repGroupKeys.length > 0);

  await Promise.all(needed.map(async (g) => {
    const res = await apiGetRepresentatives(g.supplierId);
    repDataMap[g.supplierId] = {};
    if (res.success) {
      res.representatives.forEach(r => { repDataMap[g.supplierId][r.id] = r; });
    }
  }));

  return repDataMap;
}

// ────────────────────────────────────────────────────────────
// MODAL — খোলা + প্রগ্রেসিভ লোড
// ────────────────────────────────────────────────────────────
let _reorderModalState = { allCandidates: [], repDataMap: {}, activeFilter: 'all' };

function filterReorderCandidatesByTab(candidates, filterKey) {
  if (!Array.isArray(candidates)) return [];
  if (filterKey === 'active') return candidates.filter(c => c.priorityClass === 'active');
  if (filterKey === 'slow') return candidates.filter(c => c.priorityClass === 'slow');
  if (filterKey === 'hold') return candidates.filter(c => c.priorityClass === 'hold');
  return candidates;
}

function renderReorderFilterTabs(allCandidates, activeFilter) {
  const counts = {
    all: allCandidates.length,
    active: allCandidates.filter(c => c.priorityClass === 'active').length,
    slow: allCandidates.filter(c => c.priorityClass === 'slow').length,
    hold: allCandidates.filter(c => c.priorityClass === 'hold').length,
  };
  const tabs = [
    { key: 'all', label: 'সব' },
    { key: 'active', label: 'Active' },
    { key: 'slow', label: 'Slow' },
    { key: 'hold', label: 'Hold' },
  ];
  return `
    <div id="reorder-filter-tabs" class="flex flex-wrap gap-1.5 mb-4">
      ${tabs.map(t => {
        const isActive = t.key === activeFilter;
        const cls = isActive
          ? 'bg-brand text-white border-brand'
          : 'bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:bg-slate-200/70 dark:hover:bg-slate-700';
        return `<button type="button" onclick="selectReorderModalFilter('${t.key}')" class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${cls}">${t.label} (${counts[t.key]})</button>`;
      }).join('')}
    </div>`;
}

function selectReorderModalFilter(filterKey) {
  const valid = ['all', 'active', 'slow', 'hold'].includes(filterKey) ? filterKey : 'all';
  _reorderModalState.activeFilter = valid;
  const tabsEl = document.getElementById('reorder-filter-tabs');
  if (tabsEl) {
    tabsEl.outerHTML = renderReorderFilterTabs(_reorderModalState.allCandidates, valid);
  }
  const filtered = filterReorderCandidatesByTab(_reorderModalState.allCandidates, valid);
  if (!filtered.length) {
    renderReorderListEmpty('এই ফিল্টারে কোনো ওষুধ নেই।');
    return;
  }
  const { supplierGroups, unassigned } = buildReorderGroups(filtered);
  renderReorderListBody(supplierGroups, unassigned, _reorderModalState.repDataMap);
}

async function openReorderQuickListModal(initialFilter = 'all') {
  const startFilter = ['all', 'active', 'slow', 'hold'].includes(initialFilter) ? initialFilter : 'all';
  _reorderModalState = { allCandidates: [], repDataMap: {}, activeFilter: startFilter };
  document.getElementById('reorder-list-modal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'reorder-list-modal';
  modal.className = 'fixed inset-0 z-[9995] bg-black/50 flex items-center justify-center p-4';
  modal.innerHTML = `
    <div class="bg-white dark:bg-slate-800 rounded-xl p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
      <h4 class="font-bold text-slate-800 dark:text-white mb-1"><i class="fa-solid fa-truck-fast text-brand mr-1"></i> রি-অর্ডার তালিকা</h4>
      <p class="text-xs text-slate-400 mb-3">স্টকশূন্য/স্বল্প-স্টক ওষুধ, সরবরাহকারী অনুযায়ী গ্রুপ করা — প্রতি গ্রুপ কপি করে সরাসরি WhatsApp/SMS-এ পাঠান।</p>
      ${renderReorderFilterTabs([], startFilter)}
      <div id="reorder-list-body">
        <div class="text-center text-slate-400 text-sm py-10"><i class="fa-solid fa-spinner fa-spin mr-2"></i>লোড হচ্ছে...</div>
      </div>
      <button onclick="document.getElementById('reorder-list-modal').remove()" class="btn btn-secondary btn-block mt-4">বন্ধ করুন</button>
    </div>`;
  document.body.appendChild(modal);
  openAppModal('reorder-list-modal', () => document.getElementById('reorder-list-modal')?.remove());

  const allCandidates = getReorderCandidates();
  _reorderModalState.allCandidates = allCandidates;
  const tabsEl = document.getElementById('reorder-filter-tabs');
  if (tabsEl) {
    tabsEl.outerHTML = renderReorderFilterTabs(allCandidates, startFilter);
  }

  if (!allCandidates.length) {
    renderReorderListEmpty();
    return;
  }

  const { supplierGroups: allSupplierGroups } = buildReorderGroups(allCandidates);
  const repDataMap = await fetchRepsForSupplierGroups(allSupplierGroups);
  if (!document.getElementById('reorder-list-body')) return; // মডাল ততক্ষণে বন্ধ হয়ে গেলে safe no-op
  _reorderModalState.repDataMap = repDataMap;

  const filtered = filterReorderCandidatesByTab(allCandidates, startFilter);
  if (!filtered.length) {
    renderReorderListEmpty('এই ফিল্টারে কোনো ওষুধ নেই।');
    return;
  }

  const { supplierGroups, unassigned } = buildReorderGroups(filtered);
  renderReorderListBody(supplierGroups, unassigned, repDataMap);
}

function renderReorderListEmpty(message = 'স্টকশূন্য/স্বল্প-স্টক কোনো ওষুধ নেই।') {
  const box = document.getElementById('reorder-list-body');
  if (!box) return;
  box.innerHTML = `<div class="text-center text-slate-400 text-sm py-10"><i class="fa-solid fa-circle-check text-2xl opacity-30 mb-2 block"></i>${esc(message)}</div>`;
}

function renderReorderListBody(supplierGroups, unassigned, repDataMap) {
  const box = document.getElementById('reorder-list-body');
  if (!box) return;

  const supplierBlocks = supplierGroups.map(g => renderSupplierGroupBlock(g, repDataMap[g.supplierId] || {})).join('');
  const unassignedBlock = unassigned.length ? renderUnassignedBlock(unassigned) : '';

  box.innerHTML = (supplierBlocks || unassignedBlock)
    ? `<div class="space-y-4">${supplierBlocks}${unassignedBlock}</div>`
    : renderReorderListEmpty() || '';

  wireReorderCopyButtons();
  wireReorderSendToPurchaseButtons(); // ✅ নতুন
}

// ────────────────────────────────────────────────────────────
// RENDER — সরবরাহকারী-গ্রুপ ব্লক (ভেতরে rep-সাব-গ্রুপ + noRep মেডিসিন)
// ────────────────────────────────────────────────────────────
function renderSupplierGroupBlock(g, reps) {
  const repBlocks = Array.from(g.repMap.entries()).map(([repId, meds]) => {
    const rep = reps[repId];
    return renderMedGroupCard({
      title: rep ? `${g.supplier.name} — ${rep.name}` : `${g.supplier.name} — (প্রতিনিধি মুছে ফেলা হয়েছে)`,
      phone: rep?.phone || g.supplier.phone || '',
      meds,
      groupKey: `sup-${g.supplierId}-rep-${repId}`,
      supplierId: g.supplierId,
    });
  }).join('');

  const noRepBlock = g.noRepMeds.length ? renderMedGroupCard({
    title: g.supplier.name,
    phone: g.supplier.phone || '',
    meds: g.noRepMeds,
    groupKey: `sup-${g.supplierId}-norep`,
    supplierId: g.supplierId,
  }) : '';

  return repBlocks + noRepBlock;
}

function renderUnassignedBlock(meds) {
  const deletedNote = meds.some(m => m.supplierDeleted)
    ? `<p class="text-[11px] text-amber-600 mb-2"><i class="fa-solid fa-triangle-exclamation mr-1"></i>এর মধ্যে কিছু ওষুধের পূর্বনির্ধারিত সরবরাহকারী মুছে ফেলা হয়েছে — Medicine Master-এ গিয়ে নতুন করে নির্ধারণ করুন।</p>`
    : '';
  return `
    <div class="border-2 border-dashed border-amber-300 dark:border-amber-700 rounded-lg p-4">
      <div class="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <h5 class="text-sm font-semibold text-amber-700 dark:text-amber-400">
          <i class="fa-solid fa-triangle-exclamation mr-1"></i> সাপ্লায়ার নির্ধারিত নেই (${meds.length} টি)
        </h5>
        <button onclick="document.getElementById('reorder-list-modal').remove(); goTab('medicine');" class="text-xs text-brand hover:underline whitespace-nowrap">
          <i class="fa-solid fa-arrow-right mr-1"></i>Medicine Master-এ গিয়ে নির্ধারণ করুন
        </button>
      </div>
      ${deletedNote}
      <div class="space-y-1">
        ${meds.map(m => renderReorderMedRow(m)).join('')}
      </div>
    </div>`;
}

// ────────────────────────────────────────────────────────────
// RENDER — একটা গ্রুপ কার্ড (সরবরাহকারী/প্রতিনিধি হেডার + মেডিসিন-তালিকা + কপি বাটন)
// ────────────────────────────────────────────────────────────
function renderMedGroupCard({ title, phone, meds, groupKey, supplierId }) {
  // ✅ ফিক্স: DOM থেকে টেক্সট parse করা ভঙ্গুর — badge/স্প্যানের টেক্সট মিশে যেতে
  // পারত। তাই কপি ও ক্রয়ে-পাঠান দুটোই বাটনের data-attribute-এ esc() করা
  // JSON রেখে সরাসরি ডেটা থেকে কাজ করে।
  const medsJson = esc(JSON.stringify(meds.map(m => ({
    medId: m.medId, brand: m.brand, doseForm: m.doseForm, strength: m.strength, status: m.status, totalStock: m.totalStock,
    isDead: m.isDead, isSlow: m.isSlow, isExpired: m.isExpired, neverSold: m.neverSold,
    daysSinceLastSold: m.daysSinceLastSold, lastSoldDate: m.lastSoldDate,
    daysLeft: m.daysLeft, velocity: m.velocity, suggestedReorderQty: m.suggestedReorderQty,
    purchaseCount: m.purchaseCount, averagePurchaseIntervalDays: m.averagePurchaseIntervalDays,
    priorityClass: m.priorityClass, hasActiveDemand: m.hasActiveDemand,
  }))));
  const sendToPurchaseBtn = supplierId ? `
        <button type="button" class="reorder-send-purchase-btn text-emerald-600 text-xs font-semibold hover:underline whitespace-nowrap"
          data-supplier-id="${esc(supplierId)}" data-meds-json="${medsJson}">
          <i class="fa-solid fa-cart-plus mr-1"></i>ক্রয়ে পাঠান
        </button>` : '';

  return `
    <div class="border border-slate-200 dark:border-slate-600 rounded-lg p-4" data-reorder-group="${esc(groupKey)}">
      <div class="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <div>
          <div class="text-sm font-semibold text-slate-800 dark:text-white">${esc(title)}</div>
          ${phone ? `<div class="text-[11px] text-slate-400 font-mono">${esc(phone)}</div>` : ''}
        </div>
        <div class="flex items-center gap-3 flex-wrap">
          <button type="button" class="reorder-copy-btn text-brand text-xs font-semibold hover:underline whitespace-nowrap"
            data-title="${esc(title)}" data-meds-json="${medsJson}">
            <i class="fa-solid fa-copy mr-1"></i>কপি করুন (${meds.length} টি)
          </button>
          ${sendToPurchaseBtn}
        </div>
      </div>
      <div class="space-y-1">
        ${meds.map(m => renderReorderMedRow(m)).join('')}
      </div>
    </div>`;
}

function renderReorderMedRow(m) {
  const statusBadge = m.status === 'out'
    ? `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400">শূন্য</span>`
    : `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">স্বল্প (${m.totalStock})</span>`;
  const priorityBadge = m.priorityClass === 'active'
    ? '<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">Active Priority Reorder</span>'
    : m.priorityClass === 'slow'
      ? '<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Slow-Moving · hold</span>'
      : '<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300">Dead / Hold-Review</span>';
  const lastSoldLabel = m.neverSold
    ? 'কখনো বিক্রি হয়নি'
    : `সর্বশেষ বিক্রি: ${esc(m.lastSoldDate)}${m.daysSinceLastSold !== null ? ` · ${m.daysSinceLastSold} দিন আগে` : ''}`;
  const suggestedQty = m.priorityClass === 'active'
    ? Number(m.suggestedReorderQty) > 0 ? `${Number(m.suggestedReorderQty)} pcs প্রস্তাবিত`
      : 'পর্যবেক্ষণ'
    : '0 — স্বয়ংক্রিয় অর্ডার নয়';
  const cadenceLabel = m.averagePurchaseIntervalDays === null
    ? (m.purchaseCount ? `${m.purchaseCount}টি purchase · cadence অপর্যাপ্ত` : 'purchase history নেই')
    : `${fmt(round2(m.averagePurchaseIntervalDays))} দিন অন্তর`;
  let expiryBadge = '';
  if (m.daysLeft !== null) {
    const expiryLabel = m.daysLeft <= 0
      ? 'মেয়াদোত্তীর্ণ'
      : m.daysLeft <= 30 ? `Expiry ৩০ দিনের মধ্যে`
        : m.daysLeft <= 60 ? `Expiry ৬০ দিনের মধ্যে`
          : m.daysLeft <= 90 ? `Expiry ৯০ দিনের মধ্যে`
            : `Expiry ${m.daysLeft} দিন`;
    expiryBadge = `<span class="text-[10px] px-1.5 py-0.5 rounded-full ${m.daysLeft <= 60 ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'}">${expiryLabel}</span>`;
  }
  return `
    <div class="text-xs px-2 py-2 rounded bg-slate-50 dark:bg-slate-900/30">
      <div class="flex items-start justify-between gap-2">
        <span class="text-slate-700 dark:text-slate-200 font-semibold truncate">${esc(m.brand)} ${esc(m.doseForm || '')} ${esc(m.strength || '')}</span>
        <div class="flex items-center gap-1 flex-wrap justify-end">${statusBadge}${priorityBadge}</div>
      </div>
      <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
        <span>${suggestedQty}</span>
        <span>Velocity ${fmt(m.velocity)} / day</span>
        <span>${esc(cadenceLabel)}</span>
        <span>${lastSoldLabel}</span>
        ${expiryBadge}
      </div>
    </div>`;
}

// ────────────────────────────────────────────────────────────
// COPY — Bengali টেক্সট বানিয়ে clipboard-এ (contact.js-এর copyToClipboardWithToast reuse)
// ────────────────────────────────────────────────────────────
function buildReorderMessageText(title, meds) {
  const lines = meds.map((m, i) =>
    `${i + 1}. ${m.brand} ${m.doseForm || ''} ${m.strength || ''} — ${m.status === 'out' ? 'স্টক শেষ' : `স্টক কম (${m.totalStock})`}`
  );
  const pharmacyName = APP_STATE.pharmacyName || 'ফার্মেসি';
  return `${pharmacyName} থেকে রি-অর্ডার অনুরোধ (${title}):\n\n${lines.join('\n')}\n\nঅনুগ্রহ করে সরবরাহের ব্যবস্থা করুন। ধন্যবাদ।`;
}

function wireReorderCopyButtons() {
  document.querySelectorAll('.reorder-copy-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const title = btn.dataset.title || 'রি-অর্ডার';
      const meds = parseReorderMedsJson(btn.dataset.medsJson);
      const text = buildReorderMessageText(title, meds);
      copyToClipboardWithToast(text, `"${title}" রি-অর্ডার তালিকা`);
    });
  });
}

// ✅ নতুন — supplierId + medId-সহ candidate তালিকা APP_STATE.purItems-এ রূপান্তর
// করে সরাসরি Purchase ফর্মে বসায়। কোনো Firestore write না — শুধু ফর্ম pre-fill,
// AI-scan flow-এর (applyAiScannedItemsToPurchaseForm) মতোই human-confirmation gate
// অক্ষত থাকে — "ক্রয় নিশ্চিত করুন" না চাপা পর্যন্ত কিছুই সংরক্ষিত হবে না।
function wireReorderSendToPurchaseButtons() {
  document.querySelectorAll('.reorder-send-purchase-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const supplierId = btn.dataset.supplierId;
      const meds = parseReorderMedsJson(btn.dataset.medsJson);
      sendReorderGroupToPurchase(supplierId, meds);
    });
  });
}

function parseReorderMedsJson(raw) {
  try { return JSON.parse(String(raw || '[]').replace(/&quot;/g, '"').replace(/&amp;/g, '&')); }
  catch (err) { return []; }
}

function sendReorderGroupToPurchase(supplierId, meds) {
  if (!meds.length) return;

  // ✅ Qty-এর একটা সাধারণ default অনুমান — বর্তমান স্টককে reorderLevel-এর
  // দ্বিগুণ পর্যন্ত পূরণ করা। এটা শুধু starting-point, ইউজার নিজে Purchase
  // ফর্মে যাচাই/সংশোধন করবেন — কোনো money-critical জায়গায় ব্যবহৃত হয় না।
  const purItems = meds.map(m => {
    const inv = APP_STATE.inventory.find(x => x.medId === m.medId);
    const med = APP_STATE.medicines.find(x => x.id === m.medId);
    const lastBatch = inv?.batches?.[0];
    const configuredReorderLevel = med?.reorderLevel === null || med?.reorderLevel === undefined || med?.reorderLevel === ''
      ? NaN
      : Number(med.reorderLevel);
    const fallbackReorderLevel = APP_STATE.lowStockLevel === null || APP_STATE.lowStockLevel === undefined
      ? NaN
      : Number(APP_STATE.lowStockLevel);
    const reorderLevel = Number.isFinite(configuredReorderLevel) && configuredReorderLevel >= 0
      ? configuredReorderLevel
      : Number.isFinite(fallbackReorderLevel) && fallbackReorderLevel >= 0 ? fallbackReorderLevel : 10;
    const activeDemand = m.priorityClass === 'active' && m.hasActiveDemand !== false
      && !m.isDead && !m.isSlow && !m.isExpired && !m.neverSold;
    const sharedSuggestedQty = Number(m.suggestedReorderQty);
    const suggestedQty = activeDemand
      ? (Number.isFinite(sharedSuggestedQty) && sharedSuggestedQty > 0
        ? Math.max(1, Math.ceil(sharedSuggestedQty))
        : Math.max(1, reorderLevel - (m.totalStock || 0)))
      : 0;
    return {
      medId: m.medId, brand: m.brand, doseForm: m.doseForm, strength: m.strength,
      qty: suggestedQty, purchasePrice: lastBatch?.cost || 0, mrp: lastBatch?.mrp || 0,
      sellPrice: inv?.sellPrice || 0, expiryDate: '', discountPct: 0, discountAmt: 0,
    };
  });

  // ✅ বিদ্যমান Purchase-ড্রাফট ফাঁকা থাকলে replace, নাহলে যোগ — AI-স্ক্যানের
  // একই কনভেনশন (applyAiScannedItemsToPurchaseForm-এর isDraftEmpty প্যাটার্ন)
  const isDraftEmpty = !APP_STATE.purItems || (APP_STATE.purItems.length === 1 && !APP_STATE.purItems[0].medId && !APP_STATE.purItems[0].aiScanned);
  APP_STATE.purItems = isDraftEmpty ? purItems : APP_STATE.purItems.concat(purItems);
  APP_STATE.purSupplierId = supplierId;

  document.getElementById('reorder-list-modal')?.remove();
  goTab('purchase'); // renderPurchaseModule() → initPurSupplierDropdown() স্বয়ংক্রিয়ভাবে supplierId pre-select করবে
  toast(`${meds.length} টি ওষুধ ক্রয়-ফর্মে বসানো হয়েছে — পরিমাণ/দাম যাচাই করে "ক্রয় নিশ্চিত করুন" চাপুন। চাইলে "খসড়া সংরক্ষণ করুন" দিয়ে পরে চালিয়ে যেতে পারেন।`, 's');
}
