'use strict';

// ✅ ধাপ ২৮: বাংলাদেশ NBR ফিসক্যাল ইয়ার — জুলাই ১ থেকে জুন ৩০
const FISCAL_MONTHS = [
  { value: 7, label: 'জুলাই' }, { value: 8, label: 'আগস্ট' }, { value: 9, label: 'সেপ্টেম্বর' },
  { value: 10, label: 'অক্টোবর' }, { value: 11, label: 'নভেম্বর' }, { value: 12, label: 'ডিসেম্বর' },
  { value: 1, label: 'জানুয়ারি' }, { value: 2, label: 'ফেব্রুয়ারি' }, { value: 3, label: 'মার্চ' },
  { value: 4, label: 'এপ্রিল' }, { value: 5, label: 'মে' }, { value: 6, label: 'জুন' },
];

// বর্তমান তারিখ থেকে শুরু করে গত ১০ বছরের ফিসক্যাল ইয়ার অপশন তৈরি করে
// value = FY-শুরুর ক্যালেন্ডার বছর (যেমন 2024 মানে "2024-25")
function getFiscalYearOptions(yearsBack = 10) {
  const now = new Date();
  const currentCalYear = now.getFullYear();
  const currentFYStartYear = now.getMonth() >= 6 ? currentCalYear : currentCalYear - 1; // মাস ৬=জুলাই (0-indexed)

  const options = [];
  for (let i = 0; i < yearsBack; i++) {
    const startYear = currentFYStartYear - i;
    options.push({ value: startYear, label: `${startYear}-${String(startYear + 1).slice(2)}` });
  }
  return options;
}

// FY-শুরুর বছর + ঐচ্ছিক ক্যালেন্ডার-মাস (১-১২) থেকে fromDate/toDate বের করে
function getFiscalPeriodRange(fyStartYear, month) {
  if (!month) {
    return { fromDate: `${fyStartYear}-07-01`, toDate: `${fyStartYear + 1}-06-30` };
  }
  // জুলাই(৭)-ডিসেম্বর(১২) → fyStartYear; জানুয়ারি(১)-জুন(৬) → fyStartYear+1
  const calYear = month >= 7 ? fyStartYear : fyStartYear + 1;
  const lastDay = new Date(calYear, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  return { fromDate: `${calYear}-${mm}-01`, toDate: `${calYear}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

function renderAnalyticsModule() {
  const c = document.getElementById('analytics-content');
  if (!c) return;
  const today = todayStr();
  APP_STATE.anaFrom = APP_STATE.anaFrom || addDaysStr(today, -29);
  APP_STATE.anaTo = APP_STATE.anaTo || today;

  const fyOptions = getFiscalYearOptions();

  c.innerHTML = `
  <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 mb-4">
    <div class="flex flex-wrap items-end gap-2">
      <div class="flex items-center gap-2"><label class="text-xs font-semibold text-slate-500">থেকে</label>
        <input type="date" id="ana-from" value="${APP_STATE.anaFrom}" onchange="onAnaDateChange()" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/></div>
      <div class="flex items-center gap-2"><label class="text-xs font-semibold text-slate-500">পর্যন্ত</label>
        <input type="date" id="ana-to" value="${APP_STATE.anaTo}" onchange="onAnaDateChange()" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white"/></div>
      <div class="flex gap-1" role="group" aria-label="Quick date range">
        <button onclick="setAnaRange(6)" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300">7d</button>
        <button onclick="setAnaRange(29)" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300">30d</button>
        <button onclick="setAnaRange(89)" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300">90d</button>
      </div>
      <select id="fy-select" aria-label="অর্থবছর" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white">
        ${fyOptions.map(fy => `<option value="${fy.value}">${esc(fy.label)}</option>`).join('')}
      </select>
      <select id="fy-month-select" aria-label="মাস" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-white">
        <option value="">— পুরো বছর —</option>
        ${FISCAL_MONTHS.map(m => `<option value="${m.value}">${esc(m.label)}</option>`).join('')}
      </select>
      <button id="fy-load-btn" onclick="loadFiscalPeriodData()" class="px-2.5 py-1.5 text-xs bg-brand hover:bg-blue-700 text-white rounded-lg font-semibold"><i class="fa-solid fa-download mr-1"></i>লোড</button>
      ${APP_STATE.olderHistoryLoaded
        ? `<span class="text-xs text-emerald-600 font-semibold"><i class="fa-solid fa-circle-check mr-1"></i>হিস্টোরি সম্পূর্ণ</span>`
        : `<button id="load-older-history-btn" onclick="loadOlderHistory()" class="px-2.5 py-1.5 text-xs border border-brand text-brand rounded-lg font-semibold"><i class="fa-solid fa-clock-rotate-left mr-1"></i>পুরনো হিস্টোরি</button>`}
      <div class="ml-auto flex items-center gap-2">
        <button type="button" onclick="printAnalyticsReports()" class="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg text-slate-700 dark:text-slate-200"><i class="fa-solid fa-print mr-1"></i>প্রিন্ট</button>
        <button type="button" onclick="downloadAnalyticsReportsCsv()" class="px-2.5 py-1.5 text-xs border border-emerald-500 text-emerald-600 rounded-lg font-semibold"><i class="fa-solid fa-file-csv mr-1"></i>CSV</button>
      </div>
    </div>
    <p class="text-[10px] text-slate-400 mt-2">তারিখের রেঞ্জ বিক্রয়/P&amp;L/ক্রয়ের সময়কাল নির্ধারণ করে। কাস্টমার বকেয়া আজকের বর্তমান ব্যালান্সের snapshot; Stock Health বর্তমান inventory, আর velocity নির্বাচিত সময়কালের।</p>
    <span id="fy-load-status" class="block text-[10px] text-slate-400 mt-1"></span>
  </div>

  ${!APP_STATE.olderHistoryLoaded ? `
  <div class="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 text-xs rounded-lg px-3 py-2 mb-4">
    <i class="fa-solid fa-circle-info mr-1"></i> বুট-টাইমে সর্বশেষ ১২ মাসের (প্রতি বিক্রয়/ক্রয়/রিটার্নে সর্বোচ্চ ৮,০০০টি) ইতিহাস লোড হয়েছে। পুরনো বকেয়া/বিক্রয় অনুপস্থিত থাকতে পারে; পূর্ণ ইতিহাস পেতে "পুরনো হিস্টোরি" চাপুন।
  </div>` : ''}
  <div id="ana-body"></div>
`;
  renderAnaBody();
}

function setAnalyticsReportTab(tab) {
  const allowed = ['all', 'sales', 'pnl', 'due', 'stock'];
  if (!allowed.includes(tab)) return;
  APP_STATE.analyticsReportTab = tab;
  renderAnaBody();
}

function renderAnalyticsReportTabs() {
  const tab = ['all', 'sales', 'pnl', 'due', 'stock'].includes(APP_STATE.analyticsReportTab)
    ? APP_STATE.analyticsReportTab : 'all';
  const options = [
    { value: 'all', label: 'সব' },
    { value: 'sales', label: 'বিক্রয় সারসংক্ষেপ' },
    { value: 'pnl', label: 'লাভ-ক্ষতি (P&L)' },
    { value: 'due', label: 'বকেয়া ও সাপ্লায়ার' },
    { value: 'stock', label: 'স্টক হেলথ' },
  ];
  return `
    <div class="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Analytics report category" aria-orientation="horizontal">
      ${options.map(option => `
        <button type="button" id="analytics-tab-${option.value}" data-analytics-tab="${option.value}" role="tab"
          aria-controls="analytics-report-panel" aria-selected="${tab === option.value}" tabindex="${tab === option.value ? '0' : '-1'}"
          onclick="setAnalyticsReportTab('${option.value}')" onkeydown="onAnalyticsReportTabKeydown(event, '${option.value}')"
          class="px-3 py-1.5 text-xs rounded-full border focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${tab === option.value ? 'bg-brand border-brand text-white' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'}">${option.label}</button>`).join('')}
    </div>`;
}

function onAnalyticsReportTabKeydown(event, currentTab) {
  const tabs = ['all', 'sales', 'pnl', 'due', 'stock'];
  const currentIndex = tabs.indexOf(currentTab);
  if (currentIndex < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const nextIndex = event.key === 'Home' ? 0
    : event.key === 'End' ? tabs.length - 1
      : (currentIndex + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
  const nextTab = tabs[nextIndex];
  setAnalyticsReportTab(nextTab);
  requestAnimationFrame(() => document.getElementById(`analytics-tab-${nextTab}`)?.focus());
}

function setAnalyticsCustomerFilter(filter) {
  const allowed = ['all', 'positive', 'vip', 'risk', 'negative'];
  if (!allowed.includes(filter)) return;
  APP_STATE.analyticsCustomerFilter = filter;
  renderAnaBody();
}

function setAnalyticsCustomerSort(sort) {
  const allowed = ['score-desc', 'score-asc', 'due-desc', 'billed-desc'];
  if (!allowed.includes(sort)) return;
  APP_STATE.analyticsCustomerSort = sort;
  renderAnaBody();
}

function setAnaRange(daysBack) {
  APP_STATE.anaTo = todayStr();
  APP_STATE.anaFrom = addDaysStr(APP_STATE.anaTo, -daysBack);
  document.getElementById('ana-from').value = APP_STATE.anaFrom;
  document.getElementById('ana-to').value = APP_STATE.anaTo;
  renderAnaBody();
}
function onAnaDateChange() {
  APP_STATE.anaFrom = document.getElementById('ana-from').value;
  APP_STATE.anaTo = document.getElementById('ana-to').value;
  renderAnaBody();
}
function addDaysStr(dateStr, delta) {
  const d = new Date(dateStr); d.setDate(d.getDate() + delta);
  return d.toISOString().split('T')[0];
}

function parseAnalyticsDateOnly(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
    ? { timestamp, year, month, day }
    : null;
}

function getAnalyticsDeadThresholdDays() {
  const value = Number(APP_STATE.analyticsStockDeadThresholdDays);
  return [60, 90, 180].includes(value) ? value : 90;
}

function getAnalyticsExpiryBucket(daysLeft) {
  if (daysLeft === null || !Number.isFinite(daysLeft)) return null;
  if (daysLeft <= 0) return 'expired';
  if (daysLeft <= 30) return '30';
  if (daysLeft <= 60) return '60';
  if (daysLeft <= 90) return '90';
  return null;
}

function compareAnalyticsLongestUnsold(a, b) {
  if (a.neverSold !== b.neverSold) return a.neverSold ? -1 : 1;
  if (!a.neverSold && a.daysSinceLastSold !== b.daysSinceLastSold) {
    return (b.daysSinceLastSold || 0) - (a.daysSinceLastSold || 0);
  }
  return (Number(b.costValue) || 0) - (Number(a.costValue) || 0);
}

function compareAnalyticsExpiryFirst(a, b) {
  if (a.daysLeft === null && b.daysLeft === null) return (Number(b.costValue) || 0) - (Number(a.costValue) || 0);
  if (a.daysLeft === null) return 1;
  if (b.daysLeft === null) return -1;
  return a.daysLeft - b.daysLeft || (Number(b.costValue) || 0) - (Number(a.costValue) || 0);
}

function buildAnalyticsStockHealth(inventory, sales, from, to, purchases = [], medicines = [], options = {}) {
  const safeArray = value => Array.isArray(value) ? value : [];
  const includeZeroStock = options && options.includeZeroStock === true;
  const fromTime = Date.parse(`${from}T00:00:00Z`);
  const toTime = Date.parse(`${to}T00:00:00Z`);
  const windowDays = Number.isFinite(fromTime) && Number.isFinite(toTime)
    ? Math.max(1, Math.floor((toTime - fromTime) / 86400000) + 1)
    : 1;
  const salesByMedicine = new Map();
  const purchasesByMedicine = new Map();
  const todayDate = parseAnalyticsDateOnly(todayStr());

  safeArray(sales).forEach(sale => {
    if (!sale || !sale.date) return;
    const inWindow = sale.date >= from && sale.date <= to;
    safeArray(sale.items).forEach(item => {
      if (!item || item.isService === true || !item.medId) return;
      const qty = Number(item.qty);
      if (!Number.isFinite(qty) || qty <= 0) return;

      const summary = salesByMedicine.get(item.medId) || { soldQty: 0, lastSoldDate: '' };
      if (inWindow) summary.soldQty += qty;
      if (sale.date > summary.lastSoldDate) summary.lastSoldDate = sale.date;
      salesByMedicine.set(item.medId, summary);
    });
  });

  safeArray(purchases).forEach((purchase, purchaseIndex) => {
    if (!purchase || !parseAnalyticsDateOnly(purchase.date)) return;
    const purchaseKey = purchase.purchaseId || `${purchase.date}:${purchaseIndex}`;
    safeArray(purchase.items).forEach(item => {
      if (!item || !item.medId || !(Number(item.qty) > 0)) return;
      if (!purchasesByMedicine.has(item.medId)) purchasesByMedicine.set(item.medId, new Map());
      purchasesByMedicine.get(item.medId).set(purchaseKey, purchase.date);
    });
  });

  const purchaseHistoryLimited = !APP_STATE.olderHistoryLoaded;
  const deadThresholdDays = getAnalyticsDeadThresholdDays();
  const localToday = new Date();
  localToday.setHours(0, 0, 0, 0);
  return safeArray(inventory).filter(inv => {
    if (!inv || !inv.medId) return false;
    const stock = Number(inv.totalStock) || 0;
    return includeZeroStock ? stock >= 0 : stock > 0;
  })
    .map(inv => {
    const summary = salesByMedicine.get(inv.medId) || { soldQty: 0, lastSoldDate: '' };
    const stock = Number(inv.totalStock) || 0;
    const soldQty = summary.soldQty;
    const velocity = soldQty / windowDays;
    const lastSold = parseAnalyticsDateOnly(summary.lastSoldDate);
    const daysSinceLastSold = lastSold && todayDate
      ? Math.max(0, Math.floor((todayDate.timestamp - lastSold.timestamp) / 86400000))
      : null;
    const monthsSinceLastSold = lastSold && todayDate
      ? Math.max(0, (todayDate.year - lastSold.year) * 12 + todayDate.month - lastSold.month - (todayDate.day < lastSold.day ? 1 : 0))
      : null;
    const expiryDate = inv.nearestExpiry ? parseExpiryDate(inv.nearestExpiry) : null;
    let daysLeft = null;
    if (expiryDate && !isNaN(expiryDate.getTime())) {
      expiryDate.setHours(0, 0, 0, 0);
      daysLeft = Math.ceil((expiryDate - localToday) / 86400000);
    }
    const purchaseDates = [...new Set((purchasesByMedicine.get(inv.medId) || new Map()).values())]
      .map(parseAnalyticsDateOnly)
      .filter(Boolean)
      .map(date => date.timestamp)
      .sort((a, b) => a - b);
    const purchaseIntervals = purchaseDates.slice(1).map((date, index) => (date - purchaseDates[index]) / 86400000);
    const med = safeArray(medicines).find(entry => entry && entry.id === inv.medId);
    const configuredReorderLevel = med?.reorderLevel === null || med?.reorderLevel === undefined || med?.reorderLevel === ''
      ? NaN
      : Number(med.reorderLevel);
    const fallbackReorderLevel = APP_STATE.lowStockLevel === null || APP_STATE.lowStockLevel === undefined
      ? NaN
      : Number(APP_STATE.lowStockLevel);
    const reorderLevel = Number.isFinite(configuredReorderLevel) && configuredReorderLevel >= 0
      ? configuredReorderLevel
      : Number.isFinite(fallbackReorderLevel) && fallbackReorderLevel >= 0 ? fallbackReorderLevel : 10;
    const reorderTargetStock = Math.max(reorderLevel, Math.ceil(velocity * 33));
    const suggestedReorderQty = velocity > 0 ? Math.max(0, reorderTargetStock - stock) : null;
    const neverSold = !summary.lastSoldDate;
    const isExpired = daysLeft !== null && daysLeft <= 0;
    const isDead = neverSold || daysSinceLastSold !== null && daysSinceLastSold >= deadThresholdDays || isExpired;
    const stockCoverageDays = velocity > 0 ? stock / velocity : null;
    const isSlow = !isDead && (
      daysSinceLastSold !== null && daysSinceLastSold >= 30
      || stockCoverageDays !== null && stockCoverageDays > 60
    );

    return {
      ...inv,
      stock,
      soldQty,
      velocity,
      lastSoldDate: summary.lastSoldDate || 'কখনো বিক্রি হয়নি',
      neverSold,
      daysSinceLastSold,
      weeksSinceLastSold: daysSinceLastSold === null ? null : Math.floor(daysSinceLastSold / 7),
      monthsSinceLastSold,
      purchaseCount: (purchasesByMedicine.get(inv.medId) || new Map()).size,
      averagePurchaseIntervalDays: purchaseIntervals.length
        ? purchaseIntervals.reduce((sum, days) => sum + days, 0) / purchaseIntervals.length
        : null,
      purchaseHistoryLimited,
      reorderLevel,
      reorderTargetStock,
      suggestedReorderQty,
      daysLeft,
      deadThresholdDays,
      isDead,
      isSlow,
    };
  });
}

function buildPeriodNetPLReport(from, to) {
  const sales = (APP_STATE.sales || []).filter(s => s && s.date >= from && s.date <= to);
  const returns = (APP_STATE.returns || []).filter(r => r && r.date >= from && r.date <= to);
  let grossSalesRevenue = 0;
  let grossSalesCogs = 0;

  sales.forEach(sale => {
    (sale.items || []).forEach(item => {
      if (!item || item.isService === true) return;
      const gross = (Number(item.qty) || 0) * (Number(item.price) || 0);
      const discount = gross * ((Number(item.discountPct) || 0) / 100);
      grossSalesRevenue = round2(grossSalesRevenue + gross - discount);
      grossSalesCogs = round2(grossSalesCogs + (Number(item.qty) || 0) * (Number(item.costPrice) || 0));
    });
  });

  const customerReturns = returns.filter(r => r.returnType === 'customer');
  const customerReturnAmount = round2(customerReturns.reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  const customerReturnedCogs = round2(customerReturns.reduce((sum, r) => sum + (Number(r.cost) || 0), 0));
  const netRevenue = round2(grossSalesRevenue - customerReturnAmount);
  const netCogs = round2(grossSalesCogs - customerReturnedCogs);
  const grossProfit = round2(netRevenue - netCogs);
  const manualIncomes = (APP_STATE.incomes || [])
    .filter(i => i && i.date >= from && i.date <= to)
    .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const operatingExpenses = (APP_STATE.expenses || [])
    .filter(e => e && e.date >= from && e.date <= to)
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const supplierWriteOffLoss = round2(returns
    .filter(r => r.returnType === 'supplier' && r.reason === 'ধ্বংস')
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  const netProfit = round2(grossProfit + manualIncomes - operatingExpenses - supplierWriteOffLoss);

  return {
    grossSalesRevenue, grossSalesCogs, customerReturnAmount, customerReturnedCogs,
    netRevenue, netCogs, grossProfit,
    manualIncomes: round2(manualIncomes),
    operatingExpenses: round2(operatingExpenses),
    supplierWriteOffLoss, netProfit,
  };
}

function buildCustomerAgingReport(asOfDate = todayStr()) {
  const asOf = parseAnalyticsDateOnly(asOfDate);
  if (!asOf) return { customers: [], buckets: { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }, totalReceivable: 0 };

  const buckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
  const customers = [];
  const salesByCustomer = new Map();
  const paymentsByCustomer = new Map();
  const returnsByCustomer = new Map();
  const dueReturnsByCustomer = new Map();
  const openingEntriesByCustomer = new Map();
  const appendByCustomer = (map, customerId, entry) => {
    if (!customerId) return;
    if (!map.has(customerId)) map.set(customerId, []);
    map.get(customerId).push(entry);
  };
  (APP_STATE.sales || []).forEach(sale => {
    if (sale && sale.customerId && sale.date <= asOfDate) appendByCustomer(salesByCustomer, sale.customerId, sale);
  });
  (APP_STATE.payments || []).forEach(payment => {
    if (payment && payment.customerId && payment.date <= asOfDate) appendByCustomer(paymentsByCustomer, payment.customerId, payment);
  });
  (APP_STATE.returns || []).forEach(ret => {
    if (!ret || ret.returnType !== 'customer' || !ret.partyId || ret.date > asOfDate) return;
    appendByCustomer(returnsByCustomer, ret.partyId, ret);
    if (ret.refundMethod === 'বাকি সমন্বয়') appendByCustomer(dueReturnsByCustomer, ret.partyId, ret);
  });
  (APP_STATE.openingEntries || []).forEach(entry => {
    if (entry && entry.category === 'গ্রাহক বাকি' && entry.clientId
      && (!entry.date || entry.date <= asOfDate)) {
      appendByCustomer(openingEntriesByCustomer, entry.clientId, entry);
    }
  });

  (APP_STATE.customers || []).filter(Boolean).forEach(customer => {
    const customerSales = salesByCustomer.get(customer.id) || [];
    const paymentRows = paymentsByCustomer.get(customer.id) || [];
    const customerReturns = returnsByCustomer.get(customer.id) || [];
    const lots = [];
    (openingEntriesByCustomer.get(customer.id) || []).forEach(entry => {
      const amount = round2(Number(entry.amount) || 0);
      if (amount > 0) lots.push({
        kind: 'opening',
        date: parseAnalyticsDateOnly(entry.date) ? entry.date : asOfDate,
        amount,
      });
    });

    customerSales.forEach(sale => {
        const amount = round2(Number(sale.due) || 0);
        if (amount > 0) lots.push({ kind: 'sale', invoiceNo: sale.invoiceNo || '', date: sale.date, amount });
      });

    const reductions = [];
    paymentRows.forEach(payment => reductions.push({ date: payment.date, amount: round2(Number(payment.amount) || 0) }));
    (dueReturnsByCustomer.get(customer.id) || [])
      .forEach(ret => reductions.push({ date: ret.date, amount: round2(Number(ret.amount) || 0) }));

    lots.sort((a, b) => a.date.localeCompare(b.date));
    reductions.sort((a, b) => a.date.localeCompare(b.date));
    reductions.forEach(reduction => {
      let remaining = reduction.amount;
      for (const lot of lots) {
        if (remaining <= 0 || lot.date > reduction.date) continue;
        const taken = Math.min(lot.amount, remaining);
        lot.amount = round2(lot.amount - taken);
        remaining = round2(remaining - taken);
      }
    });

    let remainingDue = Math.max(0, round2(Number(customer.due) || 0));
    const allocatedBeforeReconcile = round2(lots.reduce((sum, lot) => sum + Math.max(0, lot.amount), 0));
    if (allocatedBeforeReconcile !== remainingDue) {
      if (allocatedBeforeReconcile > remainingDue) {
        let excess = round2(allocatedBeforeReconcile - remainingDue);
        for (const lot of lots) {
          if (excess <= 0) break;
          const taken = Math.min(lot.amount, excess);
          lot.amount = round2(lot.amount - taken);
          excess = round2(excess - taken);
        }
      } else {
        lots.unshift({
          kind: 'reconciled',
          date: asOfDate,
          amount: round2(remainingDue - allocatedBeforeReconcile),
        });
      }
    }

    const customerBuckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    let oldestDate = null;
    let dueInvoiceCount = 0;
    let agedDue60Plus = 0;
    let agedDue90Plus = 0;
    lots.forEach(lot => {
      const amount = round2(Math.max(0, lot.amount));
      if (amount <= 0) return;
      if (lot.kind === 'sale') dueInvoiceCount += 1;
      const lotDate = parseAnalyticsDateOnly(lot.date);
      const ageDays = lotDate
        ? Math.max(0, Math.floor((asOf.timestamp - lotDate.timestamp) / 86400000))
        : 999;
      const bucket = ageDays <= 30 ? '0-30'
        : ageDays <= 60 ? '31-60'
          : ageDays <= 90 ? '61-90'
            : '90+';
      if (ageDays >= 60) agedDue60Plus = round2(agedDue60Plus + amount);
      if (ageDays > 90) agedDue90Plus = round2(agedDue90Plus + amount);
      customerBuckets[bucket] = round2(customerBuckets[bucket] + amount);
      buckets[bucket] = round2(buckets[bucket] + amount);
      if (!oldestDate || lot.date < oldestDate) oldestDate = lot.date;
    });

    const totalAllocated = round2(Object.values(customerBuckets).reduce((sum, amount) => sum + amount, 0));
    if (totalAllocated !== remainingDue) {
      const difference = round2(remainingDue - totalAllocated);
      if (difference > 0) customerBuckets['90+'] = round2(customerBuckets['90+'] + difference);
      else {
        let excess = Math.abs(difference);
        for (const key of ['90+', '61-90', '31-60', '0-30']) {
          if (excess <= 0) break;
          const taken = Math.min(customerBuckets[key], excess);
          customerBuckets[key] = round2(customerBuckets[key] - taken);
          excess = round2(excess - taken);
        }
      }
      // Keep report buckets reconciled at the grand-total level too.
      for (const key of Object.keys(buckets)) buckets[key] = round2(buckets[key]);
    }

    const reconciledCustomerTotal = round2(Object.values(customerBuckets).reduce((sum, amount) => sum + amount, 0));
    const latestPayments = paymentRows.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const lastPayment = latestPayments[0] || null;
    const oldestParsed = parseAnalyticsDateOnly(oldestDate);
    const oldestUnpaidAgeDays = oldestParsed
      ? Math.max(0, Math.floor((asOf.timestamp - oldestParsed.timestamp) / 86400000))
      : null;
    const lastSale = customerSales.reduce((latest, sale) => !latest || sale.date > latest.date ? sale : latest, null);
    const latestSaleDate = lastSale?.date || null;
    const latestSaleParsed = latestSaleDate ? parseAnalyticsDateOnly(latestSaleDate) : null;
    const daysSinceLastPurchase = latestSaleParsed
      ? Math.max(0, Math.floor((asOf.timestamp - latestSaleParsed.timestamp) / 86400000))
      : null;
    const totalBilled = round2(customerSales.reduce((sum, sale) => sum + (Number(sale.totalBill) || 0), 0));
    const customerReturnAmount = round2(customerReturns.reduce((sum, ret) => sum + (Number(ret.amount) || 0), 0));
    const initialPayments = round2(customerSales.reduce((sum, sale) => sum + (Number(sale.cashPaid) || 0), 0));
    const laterPayments = round2(paymentRows.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0));

    customers.push({
      id: customer.id,
      name: customer.name || 'নাম নেই',
      phone: customer.phone || '',
      totalBilled,
      customerReturnAmount,
      netBilled: Math.max(0, round2(totalBilled - customerReturnAmount)),
      totalPaid: round2(initialPayments + laterPayments),
      purchaseCount: customerSales.length,
      lastPurchaseDate: latestSaleDate,
      daysSinceLastPurchase,
      due: reconciledCustomerTotal,
      dueInvoiceCount,
      agedDue60Plus,
      agedDue90Plus,
      buckets: customerBuckets,
      oldestInvoiceDate: oldestDate,
      oldestUnpaidAgeDays,
      daysOverdue: oldestUnpaidAgeDays,
      lastPaymentDate: lastPayment?.date || null,
      lastPaymentAmount: lastPayment ? Number(lastPayment.amount) || 0 : null,
    });
  });

  applyCustomerRanking(customers, asOfDate);

  // Rebuild grand totals directly from reconciled customer rows.
  const grandBuckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+' : 0 };
  customers.forEach(customer => {
    Object.keys(grandBuckets).forEach(key => {
      grandBuckets[key] = round2(grandBuckets[key] + (customer.buckets[key] || 0));
    });
  });
  const totalReceivable = round2(customers.reduce((sum, customer) => sum + customer.due, 0));
  customers.sort((a, b) => b.due - a.due);
  return { customers, buckets: grandBuckets, totalReceivable };
}

function applyCustomerRanking(customers, asOfDate) {
  const maxBilled = customers.reduce((max, customer) => Math.max(max, customer.netBilled), 0);
  const maxLogBilled = Math.log1p(maxBilled) || 1;
  const asOf = parseAnalyticsDateOnly(asOfDate);

  customers.forEach(customer => {
    const purchaseRecency = customer.daysSinceLastPurchase;
    const lastPaymentParsed = customer.lastPaymentDate
      ? parseAnalyticsDateOnly(customer.lastPaymentDate)
      : null;
    const daysSinceLastPayment = lastPaymentParsed && asOf
      ? Math.max(0, Math.floor((asOf.timestamp - lastPaymentParsed.timestamp) / 86400000))
      : null;
    const paidRatio = customer.netBilled > 0
      ? Math.min(1, customer.totalPaid / customer.netBilled)
      : customer.due <= 0 ? 1 : 0;
    const valueScore = maxBilled > 0
      ? 25 * Math.log1p(customer.netBilled) / maxLogBilled
      : 0;
    const activityScore = Math.min(20, customer.purchaseCount * 4);
    const recencyScore = purchaseRecency === null ? 0
      : purchaseRecency <= 30 ? 15
        : purchaseRecency <= 90 ? 10
          : purchaseRecency <= 180 ? 5 : 0;
    const paymentScore = 40 * paidRatio;
    const dueRatio = customer.due / Math.max(customer.totalBilled, customer.due, 1);
    const duePenalty = customer.due > 0
      ? Math.min(20, dueRatio * 20)
        + (customer.agedDue60Plus > 0 ? 10 : 0)
        + (customer.agedDue90Plus > 0 ? 15 : 0)
      : 0;
    const score = Math.max(0, Math.min(100, Math.round(
      valueScore + activityScore + recencyScore + paymentScore - duePenalty
    )));
    const highDue = customer.due >= 5000
      || customer.netBilled > 0 && customer.due / customer.netBilled >= 0.25;
    const weakRecentPayment = customer.due > 0
      && (daysSinceLastPayment === null || daysSinceLastPayment >= 90);
    const riskReasons = [];
    if (customer.agedDue90Plus > 0) riskReasons.push('৯০ দিনের বেশি বকেয়া');
    else if (customer.agedDue60Plus > 0) riskReasons.push('৬০+ দিনের বকেয়া (৬০ দিন থেকে)');
    if (highDue) riskReasons.push('উচ্চ বকেয়া');
    if (weakRecentPayment) riskReasons.push('৯০ দিনে আদায় নেই');

    customer.rankScore = score;
    customer.daysSinceLastPayment = daysSinceLastPayment;
    customer.isRiskWatch = customer.due > 0 && (customer.agedDue60Plus > 0 || highDue || weakRecentPayment);
    customer.ranking = customer.isRiskWatch || customer.purchaseCount > 0 && score < 40
      ? 'negative'
      : customer.due <= 0.01 && customer.purchaseCount > 0 && score >= 55
        ? 'positive' : 'neutral';
    customer.isVip = customer.ranking === 'positive'
      && score >= 70
      && customer.purchaseCount >= 3
      && purchaseRecency !== null
      && purchaseRecency <= 90;
    customer.rankLabel = customer.isVip ? 'VIP · Positive'
      : customer.ranking === 'positive' ? 'Positive'
        : customer.ranking === 'negative' ? (customer.isRiskWatch ? 'Negative · Risk watch' : 'Negative')
          : customer.isRiskWatch ? 'Risk watch' : 'Neutral';
    customer.rankReasons = riskReasons.length
      ? riskReasons
      : customer.ranking === 'negative' ? ['কম ক্রয়/পেমেন্ট স্কোর']
        : customer.isVip ? ['নিয়মিত ক্রয় · বকেয়া নেই']
          : customer.ranking === 'positive' ? ['ভালো ক্রয় কার্যক্রম · বকেয়া নেই']
            : ['পর্যাপ্ত কার্যকলাপ নেই'];
  });
}

function buildSupplierPurchaseReport(from, to) {
  const periodPurchases = (APP_STATE.purchases || []).filter(p => p && p.date >= from && p.date <= to);
  const periodReturns = (APP_STATE.returns || []).filter(r => r && r.returnType === 'supplier' && r.date >= from && r.date <= to);
  let cashPurchases = 0;
  let duePurchases = 0;
  let purchaseCashCount = 0;
  let purchaseDueCount = 0;

  periodPurchases.forEach(purchase => {
    const total = round2(Number(purchase.totalCost) || 0);
    if (purchase.paymentType === 'নগদ') {
      purchaseCashCount += 1;
      cashPurchases = round2(cashPurchases + total);
    } else {
      purchaseDueCount += 1;
      duePurchases = round2(duePurchases + total);
    }
  });

  const supplierReturnPayable = round2(periodReturns
    .filter(r => r.reason === 'ফেরত' && r.refundMethod === 'পাওনা সমন্বয়')
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  const supplierReturnCash = round2(periodReturns
    .filter(r => r.reason === 'ফেরত' && r.refundMethod === 'নগদ ফেরত')
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
  const supplierWriteOff = round2(periodReturns
    .filter(r => r.reason === 'ধ্বংস')
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0));

  const itemMap = {};
  periodPurchases.forEach(purchase => {
    (purchase.items || []).forEach(item => {
      const name = item.brand || item.name || item.medId || 'অজানা';
      if (!itemMap[name]) itemMap[name] = { name, qty: 0, value: 0 };
      itemMap[name].qty += Number(item.qty) || 0;
      itemMap[name].value = round2(itemMap[name].value + (Number(item.qty) || 0) * (Number(item.purchasePrice) || 0));
    });
  });

  const suppliers = (APP_STATE.suppliers || []).map(supplier => {
    const supplierPayments = (APP_STATE.supplierPayments || [])
      .filter(payment => payment && payment.supplierId === supplier.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const periodSupplierPurchases = periodPurchases.filter(p => p.supplierId === supplier.id);
    return {
      id: supplier.id,
      name: supplier.name || supplier.id || 'নাম নেই',
      phone: supplier.phone || '',
      totalPayable: round2(Number(supplier.totalPayable) || 0),
      totalPaid: round2(Number(supplier.totalPaid) || 0),
      lastPaymentDate: supplierPayments[0]?.date || null,
      lastPaymentAmount: supplierPayments[0] ? Number(supplierPayments[0].amount) || 0 : null,
      periodPurchaseCount: periodSupplierPurchases.length,
      periodPurchaseValue: round2(periodSupplierPurchases.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0)),
    };
  }).sort((a, b) => b.totalPayable - a.totalPayable || b.periodPurchaseValue - a.periodPurchaseValue);

  const topItems = Object.values(itemMap).sort((a, b) => b.qty - a.qty || b.value - a.value).slice(0, 10);
  return {
    periodPurchases,
    periodPurchaseCount: periodPurchases.length,
    periodPurchaseValue: round2(periodPurchases.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0)),
    purchaseCashCount, purchaseDueCount, cashPurchases, duePurchases,
    supplierReturnPayable, supplierReturnCash, supplierWriteOff,
    suppliers, topItems,
  };
}

function buildAnalyticsReportCsv(from, to) {
  const pl = buildPeriodNetPLReport(from, to);
  const agingAsOfDate = todayStr();
  const aging = buildCustomerAgingReport(agingAsOfDate);
  const supplierReport = buildSupplierPurchaseReport(from, to);
  const stockHealth = buildAnalyticsStockHealth(
    APP_STATE.inventory, APP_STATE.sales, from, to, APP_STATE.purchases, APP_STATE.medicines
  ).slice().sort(compareAnalyticsLongestUnsold);

  const rows = [
    ['Period Net P&L Statement', `${from} - ${to}`],
    ['Gross Sales Revenue', pl.grossSalesRevenue],
    ['Customer Return Amount', pl.customerReturnAmount],
    ['Net Revenue', pl.netRevenue],
    ['Gross Sales COGS', pl.grossSalesCogs],
    ['Customer Returned COGS', pl.customerReturnedCogs],
    ['Net COGS', pl.netCogs],
    ['Gross Profit', pl.grossProfit],
    ['Manual Income', pl.manualIncomes],
    ['Operating Expenses', pl.operatingExpenses],
    ['Supplier Write-off Loss', pl.supplierWriteOffLoss],
    ['Net Profit / Loss', pl.netProfit],
    [],
    ['Customer Due Aging', `Current balance snapshot as of ${agingAsOfDate}; age since invoice/opening date; no contractual due date; unreconciled amount assigned to snapshot date`],
    ['Customer', 'Phone', 'Total Billed', 'Customer Returns', 'Net Billed', 'Total Paid', 'Current Due', 'Due Invoice Count', 'Oldest Unpaid Age Days', 'Purchase Count', 'Last Purchase Date', '0-30', '31-60', '61-90', '91+ (>90 days)', 'Rank Score', 'Rank', 'In-memory Risk Watch (not blacklist)', 'Last Payment Date', 'Last Payment Amount'],
  ];
  aging.customers.forEach(customer => rows.push([
    customer.name, customer.phone, customer.totalBilled, customer.customerReturnAmount, customer.netBilled, customer.totalPaid, customer.due,
    customer.dueInvoiceCount, customer.oldestUnpaidAgeDays ?? '', customer.purchaseCount, customer.lastPurchaseDate || '',
    customer.buckets['0-30'], customer.buckets['31-60'], customer.buckets['61-90'], customer.buckets['90+'],
    customer.rankScore, customer.rankLabel, customer.isRiskWatch ? 'Yes' : 'No',
    customer.lastPaymentDate || '', customer.lastPaymentAmount ?? '',
  ]));
  rows.push(['Total Receivable', '', '', '', '', '', aging.totalReceivable, '', '', '', '',
    aging.buckets['0-30'], aging.buckets['31-60'], aging.buckets['61-90'], aging.buckets['90+']]);
  rows.push([], ['Supplier Payable & Purchases']);
  rows.push(['Supplier', 'Phone', 'Current Payable', 'Total Paid', 'Last Payment Date', 'Last Payment Amount', 'Period Purchase Count', 'Period Purchase Value']);
  supplierReport.suppliers.forEach(supplier => rows.push([
    supplier.name, supplier.phone, supplier.totalPayable, supplier.totalPaid,
    supplier.lastPaymentDate || '', supplier.lastPaymentAmount ?? '',
    supplier.periodPurchaseCount, supplier.periodPurchaseValue,
  ]));
  rows.push(
    ['Period Purchase Count', supplierReport.periodPurchaseCount],
    ['Period Purchase Value', supplierReport.periodPurchaseValue],
    ['Cash Purchases', supplierReport.purchaseCashCount, supplierReport.cashPurchases],
    ['Due Purchases', supplierReport.purchaseDueCount, supplierReport.duePurchases],
    ['Supplier Returns - Payable Adjustment', supplierReport.supplierReturnPayable],
    ['Supplier Returns - Cash', supplierReport.supplierReturnCash],
    ['Supplier Write-offs', supplierReport.supplierWriteOff],
    [],
    ['Stock Health / Longest Unsold', `Current inventory snapshot; velocity from ${from} through ${to}; last sale age as of today; loaded history may be partial`],
    ['Medicine', 'Stock', 'Cost Value', 'Velocity / day', 'Last Sold', 'Days Since Last Sold', 'Never Sold', 'Dead', 'Slow', 'Expiry Days', 'Suggested Reorder Qty'],
  );
  stockHealth.forEach(inv => rows.push([
    inv.brand || inv.medId, inv.stock, inv.costValue || 0, inv.velocity,
    inv.lastSoldDate, inv.daysSinceLastSold ?? '', inv.neverSold ? 'Yes' : 'No',
    inv.isDead ? 'Yes' : 'No', inv.isSlow ? 'Yes' : 'No', inv.daysLeft ?? '',
    inv.suggestedReorderQty ?? '',
  ]));
  return buildCsvText(rows);
}

function downloadAnalyticsReportsCsv() {
  const from = APP_STATE.anaFrom || todayStr();
  const to = APP_STATE.anaTo || todayStr();
  downloadCsvFile(buildAnalyticsReportCsv(from, to), `analytics-reports_${from}_${to}.csv`);
  toast('Analytics CSV ডাউনলোড হয়েছে।', 's');
}

function printAnalyticsReports() {
  const from = APP_STATE.anaFrom || todayStr();
  const to = APP_STATE.anaTo || todayStr();
  const pl = buildPeriodNetPLReport(from, to);
  const agingAsOfDate = todayStr();
  const aging = buildCustomerAgingReport(agingAsOfDate);
  const supplierReport = buildSupplierPurchaseReport(from, to);
  const stockHealth = buildAnalyticsStockHealth(
    APP_STATE.inventory, APP_STATE.sales, from, to, APP_STATE.purchases, APP_STATE.medicines
  ).slice().sort(compareAnalyticsLongestUnsold);

  const plRows = [
    ['মোট বিক্রয় (Gross Sales)', pl.grossSalesRevenue],
    ['কাস্টমার রিটার্ন', -pl.customerReturnAmount],
    ['Net Revenue', pl.netRevenue],
    ['Gross Sales COGS', pl.grossSalesCogs],
    ['Customer Returned COGS', -pl.customerReturnedCogs],
    ['Net COGS', pl.netCogs],
    ['Gross Profit', pl.grossProfit],
    ['Manual Income', pl.manualIncomes],
    ['Operating Expenses', -pl.operatingExpenses],
    ['Supplier Write-off Loss', -pl.supplierWriteOffLoss],
    ['Net Profit / Loss', pl.netProfit],
  ];

  const printWindow = window.open('', '_blank', 'width=1100,height=800');
  if (!printWindow) return toast('Print popup ব্লক হয়েছে।', 'w');
  const style = `<style>
    body{font-family:Arial,sans-serif;color:#1e293b;padding:24px;font-size:12px}
    h1,h2,h3{margin:8px 0} table{width:100%;border-collapse:collapse;margin:8px 0 18px}
    th,td{border:1px solid #cbd5e1;padding:6px;text-align:left} th{background:#f1f5f9}
    td.num{text-align:right} .muted{color:#64748b} .page{page-break-after:always}
  </style>`;
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Analytics Report</title>${style}</head><body>
    <h1>${esc(APP_STATE.pharmacyName || 'ফার্মেসি')} — Analytics Report</h1>
    <p class="muted">Period reports: ${esc(from)} থেকে ${esc(to)} · Current due snapshot: ${esc(agingAsOfDate)}</p>
    <h2>Period Net P&L</h2>
    <table><tbody>${plRows.map(([label, value]) => `<tr><td>${esc(label)}</td><td class="num">৳${esc(fmt(value))}</td></tr>`).join('')}</tbody></table>
    <h2>Customer Due Aging <span class="muted">(current balance snapshot ${esc(agingAsOfDate)}; age since invoice/opening entry, not contractual due date; unmatched balance assigned to snapshot date)</span></h2>
    <p><strong>Total Receivable:</strong> ৳${esc(fmt(aging.totalReceivable))} —
      0–30: ৳${esc(fmt(aging.buckets['0-30']))},
      31–60: ৳${esc(fmt(aging.buckets['31-60']))},
      61–90: ৳${esc(fmt(aging.buckets['61-90']))},
      ৯১+ (>৯০ দিন): ৳${esc(fmt(aging.buckets['90+']))}</p>
    <table><thead><tr><th>Customer / Rank</th><th>Billed</th><th>Returns</th><th>Net Billed</th><th>Paid</th><th>Bill Count</th><th>Last Purchase</th><th>Due</th><th>Due Invoices</th><th>Oldest Age</th><th>0–30</th><th>31–60</th><th>61–90</th><th>91+ (&gt;90)</th><th>Last Payment</th></tr></thead><tbody>
      ${aging.customers.map(c => `<tr><td>${esc(c.name)}<br><span class="muted">${esc(c.rankLabel)} · ${esc(c.rankScore)} · ${esc(c.rankReasons.join(' · '))}${c.isRiskWatch ? ' · Risk watch (not blacklisted)' : ''}</span></td><td class="num">৳${esc(fmt(c.totalBilled))}</td><td class="num">৳${esc(fmt(c.customerReturnAmount))}</td><td class="num">৳${esc(fmt(c.netBilled))}</td><td class="num">৳${esc(fmt(c.totalPaid))}</td><td class="num">${esc(c.purchaseCount)}</td><td>${esc(c.lastPurchaseDate || '')}</td><td class="num">৳${esc(fmt(c.due))}</td><td class="num">${esc(c.dueInvoiceCount)}</td><td>${esc(c.oldestUnpaidAgeDays ?? '')} ${c.oldestUnpaidAgeDays === null ? '' : 'days'}</td><td class="num">৳${esc(fmt(c.buckets['0-30']))}</td><td class="num">৳${esc(fmt(c.buckets['31-60']))}</td><td class="num">৳${esc(fmt(c.buckets['61-90']))}</td><td class="num">৳${esc(fmt(c.buckets['90+']))}</td><td>${esc(c.lastPaymentDate || '')}${c.lastPaymentAmount === null ? '' : ` · ৳${esc(fmt(c.lastPaymentAmount))}`}</td></tr>`).join('') || '<tr><td colspan="15">কোনো গ্রাহক নেই</td></tr>'}
    </tbody></table>
    <h2>Supplier Payable & Purchases</h2>
    <p><strong>${supplierReport.periodPurchaseCount} purchases:</strong> ৳${esc(fmt(supplierReport.periodPurchaseValue))} —
      Cash: ৳${esc(fmt(supplierReport.cashPurchases))}, Due: ৳${esc(fmt(supplierReport.duePurchases))}</p>
    <table><thead><tr><th>Supplier</th><th>Current Payable</th><th>Total Paid</th><th>Last Payment</th><th>Period Purchases</th><th>Period Value</th></tr></thead><tbody>
      ${supplierReport.suppliers.map(s => `<tr><td>${esc(s.name)}</td><td class="num">৳${esc(fmt(s.totalPayable))}</td><td class="num">৳${esc(fmt(s.totalPaid))}</td><td>${esc(s.lastPaymentDate || '')}</td><td>${s.periodPurchaseCount}</td><td class="num">৳${esc(fmt(s.periodPurchaseValue))}</td></tr>`).join('') || '<tr><td colspan="6">কোনো সরবরাহকারী নেই</td></tr>'}
    </tbody></table>
    <h2>Stock Health / Longest Unsold</h2>
    <table><thead><tr><th>Medicine</th><th>Stock</th><th>Cost</th><th>Velocity/day</th><th>Last Sold</th><th>Age</th><th>Dead</th><th>Slow</th><th>Expiry Days</th></tr></thead><tbody>
      ${stockHealth.map(inv => `<tr><td>${esc(inv.brand || inv.medId)}</td><td>${esc(inv.stock)}</td><td class="num">৳${esc(fmt(inv.costValue || 0))}</td><td>${esc(fmt(inv.velocity))}</td><td>${esc(inv.lastSoldDate)}</td><td>${esc(inv.daysSinceLastSold ?? '')}</td><td>${inv.isDead ? 'Yes' : 'No'}</td><td>${inv.isSlow ? 'Yes' : 'No'}</td><td>${esc(inv.daysLeft ?? '')}</td></tr>`).join('') || '<tr><td colspan="9">কোনো stocked item নেই</td></tr>'}
    </tbody></table>
  </body></html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function setAnalyticsStockFilter(filter) {
  const allowed = ['all', 'dead', 'slow', 'expired', 'expiry30', 'expiry60', 'expiry90', 'longest'];
  if (!allowed.includes(filter)) {
    toast('স্টক ফিল্টারটি সঠিক নয়।', 'w');
    return;
  }
  APP_STATE.analyticsStockFilter = filter;
  if (filter === 'longest') APP_STATE.analyticsStockSort = 'lastSold';
  renderAnaBody();
}

function setAnalyticsStockDeadThreshold(days) {
  const allowed = [60, 90, 180];
  const threshold = Number(days);
  if (!allowed.includes(threshold)) {
    toast('Dead Stock বয়সের সীমা সঠিক নয়।', 'w');
    return;
  }
  APP_STATE.analyticsStockDeadThresholdDays = threshold;
  renderAnaBody();
}

function setAnalyticsStockAgeFilter(ageFilter) {
  const allowed = ['all', 'never', '30', '60', '90', 'custom'];
  if (!allowed.includes(ageFilter)) {
    toast('বিক্রির বয়সের ফিল্টারটি সঠিক নয়।', 'w');
    return;
  }
  APP_STATE.analyticsStockAgeFilter = ageFilter;
  renderAnaBody();
}

function setAnalyticsStockSort(sort) {
  const allowed = ['cost', 'lastSold', 'velocity', 'expiry'];
  if (!allowed.includes(sort)) {
    toast('স্টক সর্টটি সঠিক নয়।', 'w');
    return;
  }
  APP_STATE.analyticsStockSort = sort;
  renderAnaBody();
}

function setAnalyticsStockAction(medId, action) {
  const allowed = ['ডিসকাউন্ট/প্রমোশন', 'রিটার্ন/রিপ্লেস', 'পর্যবেক্ষণ'];
  if (!medId || !allowed.includes(action)) {
    toast('স্টক অ্যাকশনটি সঠিক নয়।', 'w');
    return;
  }
  const exists = (APP_STATE.inventory || []).some(inv => inv && inv.medId === medId);
  if (!exists) {
    toast('ওষুধটি বর্তমান ইনভেন্টরিতে নেই।', 'w');
    return;
  }
  if (!APP_STATE.analyticsStockActions) APP_STATE.analyticsStockActions = Object.create(null);
  APP_STATE.analyticsStockActions[medId] = action;
  renderAnaBody();
}

function renderAnaBody() {
  const body = document.getElementById('ana-body');
  const from = APP_STATE.anaFrom, to = APP_STATE.anaTo;
  const sales = APP_STATE.sales.filter(s => s.date >= from && s.date <= to);

  let revenue = 0, cogs = 0, discount = 0;
  const dayMap = {}, medMap = {}, custMap = {}, catMap = {};

  sales.forEach(s => {
    let saleRev = 0;
    (s.items || []).forEach(item => {
      if (!item || item.isService === true || !item.medId) return;
      const gross = item.qty * item.price;
      const disc = gross * (item.discountPct || 0) / 100;
      const net = gross - disc;
      revenue += net; discount += disc; cogs += item.qty * (item.costPrice || 0); saleRev += net;

      if (!medMap[item.medId]) medMap[item.medId] = { name: item.name, qty: 0, revenue: 0 };
      medMap[item.medId].qty += item.qty; medMap[item.medId].revenue += net;

      const med = APP_STATE.medicines.find(m => m.id === item.medId);
      const cat = med?.category || 'অজানা';
      catMap[cat] = round2((catMap[cat] || 0) + net);
    });
    dayMap[s.date] = round2((dayMap[s.date] || 0) + saleRev);
    if (saleRev > 0 && s.customerId !== 'WALK_IN') {
      if (!custMap[s.customerId]) custMap[s.customerId] = { name: s.customerName, revenue: 0, count: 0 };
      custMap[s.customerId].revenue += saleRev; custMap[s.customerId].count += 1;
    }
  });

  const grossProfit = round2(revenue - cogs);
  const topMeds = Object.values(medMap).sort((a, b) => b.qty - a.qty).slice(0, 10);
  const topMedsByRevenue = Object.values(medMap).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  const topCustomers = Object.values(custMap).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
  const catList = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(...catList.map(c => c[1]), 1);

  const safeArray = value => Array.isArray(value) ? value : [];
  let medicineRevenue = 0, serviceRevenue = 0;
  const purchaseSupplierMap = {}, manualIncomeMap = {}, expenseCategoryMap = {};
  const serviceDomainMap = {}, serviceCategoryMap = {};

  sales.forEach(sale => {
    safeArray(sale.items).forEach(item => {
      if (!item) return;
      const gross = (Number(item.qty) || 0) * (Number(item.price) || 0);
      const discount = gross * ((Number(item.discountPct) || 0) / 100);
      const net = gross - discount;
      if (item.isService === true || !item.medId) {
        serviceRevenue += net;
        if (item.isService === true) {
          const domain = item.serviceDomain === 'home_service' ? 'হোম সার্ভিস' : 'চেম্বার';
          const category = String(item.serviceCategory || 'অনির্দিষ্ট').trim() || 'অনির্দিষ্ট';
          serviceDomainMap[domain] = round2((serviceDomainMap[domain] || 0) + net);
          serviceCategoryMap[category] = round2((serviceCategoryMap[category] || 0) + net);
        }
      } else {
        medicineRevenue += net;
      }
    });
  });
  medicineRevenue = round2(medicineRevenue);
  serviceRevenue = round2(serviceRevenue);
  const medicineServiceTotal = medicineRevenue + serviceRevenue;
  const medicineShare = medicineServiceTotal > 0 ? (medicineRevenue / medicineServiceTotal) * 100 : 0;
  const serviceShare = medicineServiceTotal > 0 ? (serviceRevenue / medicineServiceTotal) * 100 : 0;
  const serviceDomainList = Object.entries(serviceDomainMap).sort((a, b) => b[1] - a[1]);
  const serviceCategoryList = Object.entries(serviceCategoryMap).sort((a, b) => b[1] - a[1]);

  safeArray(APP_STATE.incomes).filter(i => i && i.date >= from && i.date <= to).forEach(i => {
    const category = String(i.category || 'অনির্দিষ্ট').trim() || 'অনির্দিষ্ট';
    manualIncomeMap[category] = round2((manualIncomeMap[category] || 0) + (Number(i.amount) || 0));
  });
  safeArray(APP_STATE.expenses).filter(e => e && e.date >= from && e.date <= to).forEach(e => {
    const category = String(e.category || 'অনির্দিষ্ট').trim() || 'অনির্দিষ্ট';
    expenseCategoryMap[category] = round2((expenseCategoryMap[category] || 0) + (Number(e.amount) || 0));
  });
  safeArray(APP_STATE.purchases).filter(p => p && p.date >= from && p.date <= to).forEach(p => {
    const supplier = String(p.supplierName || p.supplierId || 'অনির্দিষ্ট').trim() || 'অনির্দিষ্ট';
    if (!purchaseSupplierMap[supplier]) purchaseSupplierMap[supplier] = { total: 0, count: 0 };
    purchaseSupplierMap[supplier].total = round2(purchaseSupplierMap[supplier].total + (Number(p.totalCost) || 0));
    purchaseSupplierMap[supplier].count += 1;
  });

  const manualIncomeList = Object.entries(manualIncomeMap).sort((a, b) => b[1] - a[1]);
  const expenseCategoryList = Object.entries(expenseCategoryMap).sort((a, b) => b[1] - a[1]);
  const purchaseSupplierListAll = Object.entries(purchaseSupplierMap).sort((a, b) => b[1].total - a[1].total);
  const purchaseSupplierList = purchaseSupplierListAll.slice(0, 8);
  const manualIncomeTotal = round2(manualIncomeList.reduce((sum, [, amount]) => sum + amount, 0));
  const expenseCategoryTotal = round2(expenseCategoryList.reduce((sum, [, amount]) => sum + amount, 0));
  const purchaseSupplierTotal = round2(purchaseSupplierListAll.reduce((sum, [, value]) => sum + value.total, 0));
  const periodNetPL = buildPeriodNetPLReport(from, to);
  const agingAsOfDate = todayStr();
  const customerAging = buildCustomerAgingReport(agingAsOfDate);
  const supplierPurchaseReport = buildSupplierPurchaseReport(from, to);
  const allowedReportTabs = ['all', 'sales', 'pnl', 'due', 'stock'];
  const analyticsReportTab = allowedReportTabs.includes(APP_STATE.analyticsReportTab) ? APP_STATE.analyticsReportTab : 'all';
  const showSalesReport = analyticsReportTab === 'all' || analyticsReportTab === 'sales';
  const showPnlReport = analyticsReportTab === 'all' || analyticsReportTab === 'pnl';
  const showDueReport = analyticsReportTab === 'all' || analyticsReportTab === 'due';
  const showStockReport = analyticsReportTab === 'all' || analyticsReportTab === 'stock';
  const customerFilter = APP_STATE.analyticsCustomerFilter || 'all';
  const customerSort = APP_STATE.analyticsCustomerSort || 'score-desc';
  const customerRows = customerAging.customers.filter(customer => {
    if (customerFilter === 'positive') return customer.ranking === 'positive';
    if (customerFilter === 'vip') return customer.isVip;
    if (customerFilter === 'risk') return customer.isRiskWatch;
    if (customerFilter === 'negative') return customer.ranking === 'negative';
    return true;
  }).slice().sort((a, b) => {
    if (customerSort === 'score-asc') return a.rankScore - b.rankScore || b.due - a.due;
    if (customerSort === 'due-desc') return b.due - a.due || b.rankScore - a.rankScore;
    if (customerSort === 'billed-desc') return b.totalBilled - a.totalBilled || b.rankScore - a.rankScore;
    return b.rankScore - a.rankScore || b.due - a.due;
  });
  const stockHealth = buildAnalyticsStockHealth(
    APP_STATE.inventory, APP_STATE.sales, from, to, APP_STATE.purchases, APP_STATE.medicines
  );
  const deadStock = stockHealth.filter(inv => inv.isDead);
  const slowMovingStock = stockHealth.filter(inv => inv.isSlow);
  const expiryRiskStock = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft <= 60);
  const expiredStock = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft <= 0);
  const expiry30Stock = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 30);
  const expiry60Stock = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 60);
  const expiry90Stock = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 90);
  const blockedCost = items => items.reduce((sum, inv) => sum + (Number(inv.costValue) || 0), 0);
  const stockFilter = APP_STATE.analyticsStockFilter || 'all';
  const stockAgeFilter = APP_STATE.analyticsStockAgeFilter || 'all';
  const stockSort = APP_STATE.analyticsStockSort || 'cost';
  const deadThresholdDays = getAnalyticsDeadThresholdDays();
  if (!APP_STATE.analyticsStockDeadThresholdDays) APP_STATE.analyticsStockDeadThresholdDays = deadThresholdDays;
  const stockActions = APP_STATE.analyticsStockActions || Object.create(null);
  const filterOptions = [
    { value: 'all', label: 'সব' },
    { value: 'dead', label: 'Dead Stock' },
    { value: 'slow', label: 'Slow-Moving' },
    { value: 'longest', label: 'সবচেয়ে বেশিদিন অবিক্রিত' },
    { value: 'expired', label: 'মেয়াদোত্তীর্ণ' },
    { value: 'expiry30', label: '৩০ দিনের মধ্যে' },
    { value: 'expiry60', label: '৬০ দিনের মধ্যে' },
    { value: 'expiry90', label: '৯০ দিনের মধ্যে' },
  ];
  const actionOptions = ['ডিসকাউন্ট/প্রমোশন', 'রিটার্ন/রিপ্লেস', 'পর্যবেক্ষণ'];
  const filteredStock = stockHealth.filter(inv => {
    const matchesStockFilter = stockFilter === 'dead' ? inv.isDead
      : stockFilter === 'slow' ? inv.isSlow
        : stockFilter === 'longest' ? inv.neverSold || inv.daysSinceLastSold !== null && inv.daysSinceLastSold >= deadThresholdDays
          : stockFilter === 'expired' ? inv.daysLeft !== null && inv.daysLeft <= 0
            : stockFilter === 'expiry30' ? inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 30
              : stockFilter === 'expiry60' ? inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 60
                : stockFilter === 'expiry90' ? inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 90
                  : true;
    if (!matchesStockFilter) return false;
    if (stockAgeFilter === 'never') return inv.neverSold;
    if (stockAgeFilter === 'custom') {
      return !inv.neverSold && inv.lastSoldDate >= from && inv.lastSoldDate <= to;
    }
    if (['30', '60', '90'].includes(stockAgeFilter)) {
      return inv.daysSinceLastSold !== null && inv.daysSinceLastSold >= Number(stockAgeFilter);
    }
    return true;
  }).slice().sort((a, b) => {
    if (stockSort === 'lastSold') {
      return compareAnalyticsLongestUnsold(a, b);
    }
    if (stockSort === 'velocity') {
      return a.velocity - b.velocity || (Number(b.costValue) || 0) - (Number(a.costValue) || 0);
    }
    if (stockSort === 'expiry') {
      return compareAnalyticsExpiryFirst(a, b);
    }
    return (Number(b.costValue) || 0) - (Number(a.costValue) || 0);
  });

  // দৈনিক ট্রেন্ড — from-to রেঞ্জের প্রতিটা দিন (এমনকি বিক্রয় না থাকলেও ০)
  const days = [];
  let d = new Date(from);
  const toD = new Date(to);
  while (d <= toD) { days.push(d.toISOString().split('T')[0]); d.setDate(d.getDate() + 1); }
  const maxDay = Math.max(...days.map(dt => dayMap[dt] || 0), 1);

  document.getElementById('ana-body').innerHTML = `
    ${renderAnalyticsReportTabs()}
    <div id="analytics-report-panel" role="tabpanel" tabindex="0" aria-labelledby="analytics-tab-${analyticsReportTab}">
    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-4" aria-label="Executive summary">
      ${[
        ['Net Revenue', periodNetPL.netRevenue, 'fa-sack-dollar', 'text-brand'],
        ['Net Profit/Loss', periodNetPL.netProfit, 'fa-chart-line', periodNetPL.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'],
        ['Customer Receivable', customerAging.totalReceivable, 'fa-user-clock', 'text-red-600'],
        ['Supplier Payable', supplierPurchaseReport.suppliers.reduce((sum, s) => sum + (Number(s.totalPayable) || 0), 0), 'fa-truck-field', 'text-amber-600'],
        ['Dead / Slow Stock', deadStock.length + slowMovingStock.length, 'fa-box-open', 'text-orange-600'],
      ].map(([label, value, icon, color]) => `
        <div class="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5">
          <div class="text-[10px] text-slate-400 truncate"><i class="fa-solid ${icon} mr-1"></i>${esc(label)}</div>
          <div class="mt-1 font-mono font-bold text-sm ${color}">${label === 'Dead / Slow Stock' ? esc(value + ' টি') : '৳' + fmtK(value)}</div>
        </div>`).join('')}
    </div>
    ${showSalesReport ? `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      ${statCard('মোট বিক্রয়', '৳' + fmtK(revenue), 'fa-sack-dollar', 'blue')}
      ${statCard('COGS', '৳' + fmtK(cogs), 'fa-boxes-stacked', 'orange')}
      ${statCard('গ্রস প্রফিট', '৳' + fmtK(grossProfit), 'fa-chart-line', 'green')}
      ${statCard('ইনভয়েস সংখ্যা', sales.length + ' টি', 'fa-receipt', 'red')}
    </div>

    ` : ''}
    ${showPnlReport ? `
    <section class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 mb-4">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"><i class="fa-solid fa-scale-balanced text-brand mr-1"></i> পিরিয়ড নেট লাভ-ক্ষতি</h5>
        <p class="text-[11px] text-slate-400 mb-3">${esc(from)} — ${esc(to)} · ওষুধ/non-service বিক্রয়ভিত্তিক; service revenue বাদ, manual income অন্তর্ভুক্ত</p>
        ${[
          ['মোট বিক্রয় (Gross Sales)', periodNetPL.grossSalesRevenue, 'text-slate-700 dark:text-slate-200'],
          ['বিয়োগ: কাস্টমার রিটার্ন', -periodNetPL.customerReturnAmount, 'text-red-600'],
          ['Net Revenue', periodNetPL.netRevenue, 'text-emerald-600'],
          ['বিয়োগ: Gross Sales COGS', -periodNetPL.grossSalesCogs, 'text-orange-600'],
          ['যোগ: রিটার্ন COGS ফেরত', periodNetPL.customerReturnedCogs, 'text-emerald-600'],
          ['Net COGS', periodNetPL.netCogs, 'text-slate-700 dark:text-slate-200'],
          ['Gross Profit', periodNetPL.grossProfit, 'text-blue-600'],
          ['যোগ: Manual Income', periodNetPL.manualIncomes, 'text-emerald-600'],
          ['বিয়োগ: Operating Expense', -periodNetPL.operatingExpenses, 'text-orange-600'],
          ['বিয়োগ: Supplier Write-off Loss', -periodNetPL.supplierWriteOffLoss, 'text-red-600'],
        ].map(([label, value, color]) => `
          <div class="flex justify-between gap-3 text-xs py-1 border-b border-slate-100 dark:border-slate-700/50">
            <span class="text-slate-500">${esc(label)}</span>
            <span class="font-mono font-bold ${color}">৳${fmt(value)}</span>
          </div>`).join('')}
        <div class="flex justify-between gap-3 text-sm pt-3">
          <span class="font-bold text-slate-700 dark:text-slate-200">Net Profit / Loss</span>
          <span class="font-mono font-extrabold ${periodNetPL.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'}">৳${fmt(periodNetPL.netProfit)}</span>
        </div>
    </section>
    ` : ''}

    ${showDueReport ? `
    <section class="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-4">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 min-w-0">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"><i class="fa-solid fa-user-clock text-brand mr-1"></i> কাস্টমার বকেয়া, এজিং ও র‍্যাঙ্কিং</h5>
        <p class="text-[11px] text-slate-400 mb-3">আজ ${esc(agingAsOfDate)}-এর current customer.due snapshot; FIFO age invoice/opening entry থেকে, contractual due date নয়। লোড করা lot-এর সাথে অমিল বকেয়া snapshot date-এ ধরা হয় এবং ০–৩০ দিনে দেখানো হয়।</p>
        <div class="text-lg font-extrabold font-mono text-red-600 mb-3">৳${fmt(customerAging.totalReceivable)}</div>
        ${[
          ['০–৩০ দিন', customerAging.buckets['0-30']],
          ['৩১–৬০ দিন', customerAging.buckets['31-60']],
          ['৬১–৯০ দিন', customerAging.buckets['61-90']],
          ['৯১+ দিন (>৯০ দিন)', customerAging.buckets['90+']],
        ].map(([label, value]) => `
          <div class="flex justify-between gap-3 text-xs py-1"><span class="text-slate-500">${label}</span><span class="font-mono font-bold">৳${fmt(value)}</span></div>`).join('')}
        <div class="flex flex-wrap gap-2 border-t border-slate-200 dark:border-slate-700 pt-3 mt-3">
          <label class="text-[11px] text-slate-500">র‍্যাঙ্ক
            <select aria-label="Customer rank filter" onchange="setAnalyticsCustomerFilter(this.value)" class="ml-1 px-2 py-1.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
              <option value="all" ${customerFilter === 'all' ? 'selected' : ''}>সব</option>
              <option value="positive" ${customerFilter === 'positive' ? 'selected' : ''}>Positive</option>
              <option value="vip" ${customerFilter === 'vip' ? 'selected' : ''}>VIP</option>
              <option value="risk" ${customerFilter === 'risk' ? 'selected' : ''}>Risk Watch (blacklist নয়)</option>
              <option value="negative" ${customerFilter === 'negative' ? 'selected' : ''}>Negative</option>
            </select>
          </label>
          <label class="text-[11px] text-slate-500">সর্ট
            <select aria-label="Customer rank sort" onchange="setAnalyticsCustomerSort(this.value)" class="ml-1 px-2 py-1.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
              <option value="score-desc" ${customerSort === 'score-desc' ? 'selected' : ''}>সেরা স্কোর আগে</option>
              <option value="score-asc" ${customerSort === 'score-asc' ? 'selected' : ''}>নিম্ন স্কোর আগে</option>
              <option value="due-desc" ${customerSort === 'due-desc' ? 'selected' : ''}>বেশি বাকি আগে</option>
              <option value="billed-desc" ${customerSort === 'billed-desc' ? 'selected' : ''}>বেশি ক্রয় আগে</option>
            </select>
          </label>
        </div>
        <p class="text-[10px] text-slate-400 mt-2">স্কোর ০–১০০: লোড করা গ্রাহকদের মধ্যে রিটার্ন-সমন্বিত বিক্রয়মূল্য ২৫, ক্রয়-নিয়মিততা ২০, সাম্প্রতিকতা ১৫, পরিশোধ অনুপাত ৪০; বাকি ও aged due-তে পয়েন্ট কমে। Positive = score ≥৫৫ ও বাকি নেই; VIP = score ≥৭০, ৩+ বিল, শেষ ক্রয় ৯০ দিনের মধ্যে, বাকি নেই। Negative-এ score &lt;৪০ বা in-memory Risk Watch ধরা হয়। ৬০+ বকেয়া মানে বয়স ≥৬০ দিন; ৯০+ bucket মানে ৯০ দিনের বেশি (৯১+ দিন)। Risk Watch শুধুই in-memory review alert—এটি persisted blacklist নয়।</p>

        <div class="md:hidden max-h-[34rem] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          ${customerRows.length ? customerRows.map(customer => {
            const badgeClass = customer.isVip ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300'
              : customer.isRiskWatch ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                : customer.ranking === 'positive' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                  : customer.ranking === 'negative' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300';
            const age = customer.oldestUnpaidAgeDays === null ? '—' : `${customer.oldestUnpaidAgeDays} দিন`;
            return `<article class="rounded-lg border border-slate-200 dark:border-slate-700 p-3 min-w-0">
              <div class="flex justify-between items-start gap-2">
                <div class="min-w-0"><div class="font-semibold text-sm text-slate-700 dark:text-slate-200 truncate">${esc(customer.name)}</div><div class="text-[10px] text-slate-400 truncate">${esc(customer.phone || customer.id || '')} · ${customer.purchaseCount} বিল · শেষ ক্রয় ${esc(customer.lastPurchaseDate || 'নেই')}${customer.daysSinceLastPurchase === null ? '' : ` (${customer.daysSinceLastPurchase} দিন আগে)`}</div></div>
                <span class="shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${badgeClass}">${esc(customer.rankLabel)} · ${customer.rankScore}</span>
              </div>
              <div class="grid grid-cols-2 gap-x-3 gap-y-1 mt-3 text-[11px]">
                <span class="text-slate-500">মোট বিল <b class="text-slate-700 dark:text-slate-200">৳${fmt(customer.totalBilled)}</b></span>
                <span class="text-slate-500">রিটার্ন <b class="text-slate-700 dark:text-slate-200">৳${fmt(customer.customerReturnAmount)}</b></span>
                <span class="text-slate-500">নিট বিল <b class="text-slate-700 dark:text-slate-200">৳${fmt(customer.netBilled)}</b></span>
                <span class="text-slate-500">মোট পরিশোধ <b class="text-slate-700 dark:text-slate-200">৳${fmt(customer.totalPaid)}</b></span>
                <span class="text-slate-500">বর্তমান বাকি <b class="text-red-600">৳${fmt(customer.due)}</b></span>
                <span class="text-slate-500">বাকি বিল <b class="text-slate-700 dark:text-slate-200">${customer.dueInvoiceCount}</b></span>
                <span class="text-slate-500">পুরনো বাকি <b class="text-slate-700 dark:text-slate-200">${age}</b></span>
                <span class="text-slate-500">শেষ আদায় <b class="text-slate-700 dark:text-slate-200">${customer.lastPaymentDate ? `${esc(customer.lastPaymentDate)} · ৳${fmt(customer.lastPaymentAmount || 0)}` : 'নেই'}</b></span>
              </div>
              <div class="grid grid-cols-4 gap-1 mt-3 text-center text-[9px]">
                ${[['0–30', '0-30'], ['31–60', '31-60'], ['61–90', '61-90'], ['91+ (>90)', '90+']].map(([label, key]) => `<div class="rounded bg-slate-50 dark:bg-slate-900/30 px-1 py-1"><div class="text-slate-400">${label}</div><b class="font-mono text-slate-600 dark:text-slate-300">৳${fmt(customer.buckets[key])}</b></div>`).join('')}
              </div>
              <div class="text-[10px] text-slate-400 mt-2">${esc(customer.rankReasons.join(' · '))}${customer.oldestInvoiceDate ? ` · ${esc(customer.oldestInvoiceDate)} থেকে` : ''}</div>
            </article>`;
          }).join('') : emptyRow('এই ফিল্টারে কোনো গ্রাহক নেই')}
        </div>
        <div class="hidden md:block max-h-[34rem] overflow-auto mt-3 border border-slate-200 dark:border-slate-700 rounded-lg">
          <table class="w-full min-w-[1580px] text-[11px]">
            <thead class="sticky top-0 bg-slate-50 dark:bg-slate-700 text-slate-500 dark:text-slate-300">
              <tr><th class="text-left px-2 py-2">গ্রাহক / র‍্যাঙ্ক</th><th class="text-right px-2 py-2">মোট বিল</th><th class="text-right px-2 py-2">রিটার্ন</th><th class="text-right px-2 py-2">নিট বিল</th><th class="text-right px-2 py-2">মোট পরিশোধ</th><th class="text-right px-2 py-2">বিল সংখ্যা</th><th class="text-left px-2 py-2">শেষ ক্রয়</th><th class="text-right px-2 py-2">বর্তমান বাকি</th><th class="text-right px-2 py-2">বাকি বিল</th><th class="text-right px-2 py-2">পুরনো বাকি</th><th class="text-right px-2 py-2">০–৩০</th><th class="text-right px-2 py-2">৩১–৬০</th><th class="text-right px-2 py-2">৬১–৯০</th><th class="text-right px-2 py-2">৯০+</th><th class="text-left px-2 py-2">শেষ আদায়</th></tr>
            </thead>
            <tbody>
              ${customerRows.length ? customerRows.map(customer => {
                const badgeClass = customer.isVip ? 'text-violet-700' : customer.isRiskWatch ? 'text-red-600'
                  : customer.ranking === 'positive' ? 'text-emerald-600' : customer.ranking === 'negative' ? 'text-amber-600' : 'text-slate-500';
                return `<tr class="border-t border-slate-100 dark:border-slate-700/70">
                  <td class="px-2 py-2"><div class="font-semibold text-slate-700 dark:text-slate-200">${esc(customer.name)}</div><div class="${badgeClass}">${esc(customer.rankLabel)} · ${customer.rankScore} <span class="text-slate-400">(${esc(customer.rankReasons.join(' · '))})</span></div></td>
                  <td class="px-2 py-2 text-right font-mono">৳${fmt(customer.totalBilled)}</td><td class="px-2 py-2 text-right font-mono">৳${fmt(customer.customerReturnAmount)}</td>
                  <td class="px-2 py-2 text-right font-mono">৳${fmt(customer.netBilled)}</td><td class="px-2 py-2 text-right font-mono">৳${fmt(customer.totalPaid)}</td>
                  <td class="px-2 py-2 text-right">${customer.purchaseCount}</td><td class="px-2 py-2">${esc(customer.lastPurchaseDate || 'নেই')}${customer.daysSinceLastPurchase === null ? '' : ` · ${customer.daysSinceLastPurchase} দিন আগে`}</td>
                  <td class="px-2 py-2 text-right font-mono font-bold text-red-600">৳${fmt(customer.due)}</td><td class="px-2 py-2 text-right">${customer.dueInvoiceCount}</td>
                  <td class="px-2 py-2 text-right">${customer.oldestUnpaidAgeDays === null ? '—' : `${customer.oldestUnpaidAgeDays} দিন`}</td>
                  <td class="px-2 py-2 text-right font-mono">৳${fmt(customer.buckets['0-30'])}</td><td class="px-2 py-2 text-right font-mono">৳${fmt(customer.buckets['31-60'])}</td>
                  <td class="px-2 py-2 text-right font-mono">৳${fmt(customer.buckets['61-90'])}</td><td class="px-2 py-2 text-right font-mono">৳${fmt(customer.buckets['90+'])}</td>
                  <td class="px-2 py-2">${customer.lastPaymentDate ? `${esc(customer.lastPaymentDate)} · ৳${fmt(customer.lastPaymentAmount || 0)}` : 'নেই'}</td>
                </tr>`;
              }).join('') : `<tr><td colspan="15" class="px-3 py-8 text-center text-slate-400">${emptyRow('এই ফিল্টারে কোনো গ্রাহক নেই')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 min-w-0">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"><i class="fa-solid fa-truck-field text-brand mr-1"></i> সাপ্লায়ার বকেয়া ও ক্রয়</h5>
        <p class="text-[11px] text-slate-400 mb-3">${supplierPurchaseReport.periodPurchaseCount} purchase · ৳${fmtK(supplierPurchaseReport.periodPurchaseValue)}</p>
        <div class="grid grid-cols-2 gap-2 mb-3">
          <div class="rounded-lg bg-slate-50 dark:bg-slate-900/30 p-2"><div class="text-[10px] text-slate-400">Cash Purchase</div><div class="font-mono font-bold text-xs">${supplierPurchaseReport.purchaseCashCount} টি · ৳${fmtK(supplierPurchaseReport.cashPurchases)}</div></div>
          <div class="rounded-lg bg-slate-50 dark:bg-slate-900/30 p-2"><div class="text-[10px] text-slate-400">Due Purchase</div><div class="font-mono font-bold text-xs">${supplierPurchaseReport.purchaseDueCount} টি · ৳${fmtK(supplierPurchaseReport.duePurchases)}</div></div>
        </div>
        <div class="text-[10px] text-slate-500 mb-2">পাওনা সমন্বয় ৳${fmtK(supplierPurchaseReport.supplierReturnPayable)} · নগদ রিটার্ন ৳${fmtK(supplierPurchaseReport.supplierReturnCash)} · Write-off ৳${fmtK(supplierPurchaseReport.supplierWriteOff)}</div>
        <div class="max-h-44 overflow-y-auto border-t border-slate-200 dark:border-slate-700">
          ${supplierPurchaseReport.suppliers.length ? supplierPurchaseReport.suppliers.map(supplier => `
            <div class="py-2 border-b border-slate-100 dark:border-slate-700/50">
              <div class="flex justify-between gap-2 text-xs"><span class="font-semibold text-slate-700 dark:text-slate-200 truncate">${esc(supplier.name)}</span><span class="font-mono font-bold text-amber-600">৳${fmt(supplier.totalPayable)}</span></div>
              <div class="text-[10px] text-slate-400">Paid ৳${fmt(supplier.totalPaid)} · ${supplier.periodPurchaseCount} purchase · ৳${fmt(supplier.periodPurchaseValue)}${supplier.lastPaymentDate ? ` · শেষ পেমেন্ট ${esc(supplier.lastPaymentDate)}` : ''}</div>
            </div>`).join('') : emptyRow('কোনো সরবরাহকারী নেই')}
        </div>
        ${supplierPurchaseReport.topItems.length ? `<div class="mt-3 pt-2 border-t border-slate-200 dark:border-slate-700">
          <div class="text-[10px] font-semibold text-slate-500 mb-1">টপ Purchased Items</div>
          ${supplierPurchaseReport.topItems.slice(0, 5).map(item => `<div class="flex justify-between gap-2 text-[10px] py-0.5"><span class="truncate">${esc(item.name)}</span><span class="font-mono">${fmt(item.qty)} pcs · ৳${fmtK(item.value)}</span></div>`).join('')}
        </div>` : ''}
      </div>
    </section>
    ` : ''}

    ${showSalesReport ? `
    <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 mb-4">
      <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-4"><i class="fa-solid fa-chart-column text-brand mr-1"></i> দৈনিক বিক্রয় প্রবণতা</h5>
      <div class="flex items-end gap-1 overflow-x-auto pb-2" style="min-height:140px">
        ${days.map(dt => {
          const val = dayMap[dt] || 0;
          const h = Math.max(4, Math.round((val / maxDay) * 120));
          return `<div class="flex flex-col items-center flex-shrink-0" style="width:${days.length > 40 ? '8px' : '22px'}" title="${dt}: ৳${fmt(val)}">
            <div class="w-full bg-brand rounded-t" style="height:${h}px"></div>
          </div>`;
        }).join('')}
      </div>
      <div class="flex justify-between text-[10px] text-slate-400 mt-1"><span>${esc(from)}</span><span>${esc(to)}</span></div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-700"><h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-trophy text-amber-500 mr-1"></i> টপ-সেলিং ওষুধ (Qty)</h5></div>
        <div class="max-h-72 overflow-y-auto">
          ${topMeds.length ? topMeds.map((m, i) => `
            <div class="px-5 py-2.5 border-b border-slate-100 dark:border-slate-700/50 flex justify-between items-center text-sm">
              <span class="text-slate-700 dark:text-slate-200"><span class="text-slate-400 mr-2">${i + 1}.</span>${esc(m.name)}</span>
              <span class="font-mono font-bold text-brand">${m.qty} ইউনিট</span>
            </div>`).join('') : emptyRow('কোনো বিক্রয় নেই')}
        </div>
      </div>
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-700"><h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-money-bill-trend-up text-emerald-500 mr-1"></i> টপ রেভিনিউ (ওষুধ)</h5></div>
        <div class="max-h-72 overflow-y-auto">
          ${topMedsByRevenue.length ? topMedsByRevenue.map((m, i) => `
            <div class="px-5 py-2.5 border-b border-slate-100 dark:border-slate-700/50 flex justify-between items-center text-sm">
              <span class="text-slate-700 dark:text-slate-200"><span class="text-slate-400 mr-2">${i + 1}.</span>${esc(m.name)}</span>
              <span class="font-mono font-bold text-emerald-600">৳${fmt(m.revenue)}</span>
            </div>`).join('') : emptyRow('কোনো বিক্রয় নেই')}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3"><i class="fa-solid fa-tags text-brand mr-1"></i> ক্যাটাগরি-ভিত্তিক বিক্রয়</h5>
        ${catList.length ? catList.map(([cat, val]) => `
          <div class="flex items-center gap-2 mb-2">
            <span class="text-xs text-slate-500 w-24 truncate">${esc(cat)}</span>
            <div class="flex-1 h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-brand" style="width:${(val / maxCat * 100).toFixed(0)}%"></div></div>
            <span class="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 w-20 text-right">৳${fmtK(val)}</span>
          </div>`).join('') : emptyRow('কোনো ডেটা নেই')}
      </div>
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-700"><h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-users text-brand mr-1"></i> শীর্ষ গ্রাহক (রেভিনিউ)</h5></div>
        <div class="max-h-64 overflow-y-auto">
          ${topCustomers.length ? topCustomers.map((c, i) => `
            <div class="px-5 py-2.5 border-b border-slate-100 dark:border-slate-700/50 flex justify-between items-center text-sm">
              <span class="text-slate-700 dark:text-slate-200"><span class="text-slate-400 mr-2">${i + 1}.</span>${esc(c.name)} <span class="text-[11px] text-slate-400">(${c.count} বিল)</span></span>
              <span class="font-mono font-bold text-brand">৳${fmt(c.revenue)}</span>
            </div>`).join('') : emptyRow('কোনো গ্রাহক নেই')}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3"><i class="fa-solid fa-code-branch text-brand mr-1"></i> ওষুধ বনাম সার্ভিস রেভিনিউ</h5>
        ${medicineServiceTotal > 0 ? `
          <div class="space-y-3">
            <div>
              <div class="flex justify-between text-xs mb-1"><span class="text-slate-500">ওষুধ/নন-সার্ভিস</span><span class="font-mono font-bold">৳${fmtK(medicineRevenue)} (${Math.round(medicineShare)}%)</span></div>
              <div class="h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-brand" style="width:${Math.round(medicineShare)}%"></div></div>
            </div>
            <div>
              <div class="flex justify-between text-xs mb-1"><span class="text-slate-500">সার্ভিস/নন-মেডিসিন</span><span class="font-mono font-bold">৳${fmtK(serviceRevenue)} (${Math.round(serviceShare)}%)</span></div>
              <div class="h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-emerald-500" style="width:${Math.round(serviceShare)}%"></div></div>
            </div>
            ${serviceDomainList.length ? `<div class="border-t border-slate-200 dark:border-slate-700 pt-3 space-y-1">${serviceDomainList.map(([domain, amount]) => `<div class="flex justify-between gap-2 text-xs"><span class="text-slate-500">${esc(domain)}</span><span class="font-mono font-bold text-emerald-600">৳${fmtK(amount)}</span></div>`).join('')}${serviceCategoryList.length ? serviceCategoryList.map(([category, amount]) => `<div class="flex justify-between gap-2 text-xs"><span class="text-slate-400 pl-2">${esc(category)}</span><span class="font-mono text-slate-600 dark:text-slate-300">৳${fmtK(amount)}</span></div>`).join('') : ''}</div>` : ''}
          </div>` : emptyRow('নির্বাচিত মেয়াদে বিক্রয় নেই')}
      </div>
    </div>
    ` : ''}

    ${showPnlReport ? `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
        <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
          <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2"><i class="fa-solid fa-circle-plus text-emerald-500 mr-1"></i> Manual আয়</h5>
          <div class="text-lg font-extrabold font-mono text-emerald-600 mb-3">৳${fmtK(manualIncomeTotal)}</div>
          ${manualIncomeList.length ? manualIncomeList.map(([category, amount]) => `
            <div class="flex justify-between gap-2 text-xs py-1"><span class="text-slate-500 truncate">${esc(category)}</span><span class="font-mono font-bold">৳${fmtK(amount)}</span></div>`).join('') : '<div class="text-xs text-slate-400 py-2">কোনো manual আয় নেই</div>'}
        </div>
        <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
          <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2"><i class="fa-solid fa-minus-circle text-orange-500 mr-1"></i> Manual খরচ</h5>
          <div class="text-lg font-extrabold font-mono text-red-600 mb-3">৳${fmtK(expenseCategoryTotal)}</div>
          ${expenseCategoryList.length ? expenseCategoryList.map(([category, amount]) => `
            <div class="flex justify-between gap-2 text-xs py-1"><span class="text-slate-500 truncate">${esc(category)}</span><span class="font-mono font-bold">৳${fmtK(amount)}</span></div>`).join('') : '<div class="text-xs text-slate-400 py-2">কোনো manual খরচ নেই</div>'}
        </div>
    </div>
    ` : ''}

    ${showDueReport ? `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
          <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-truck-field text-brand mr-1"></i> সরবরাহকারী ক্রয় সারাংশ</h5>
          <span class="text-xs font-mono font-bold">৳${fmtK(purchaseSupplierTotal)}</span>
        </div>
        <div class="max-h-64 overflow-y-auto">
          ${purchaseSupplierList.length ? purchaseSupplierList.map(([supplier, value]) => `
            <div class="px-5 py-2.5 border-b border-slate-100 dark:border-slate-700/50 flex justify-between gap-3 text-sm">
              <span class="text-slate-700 dark:text-slate-200 truncate">${esc(supplier)} <span class="text-[11px] text-slate-400">${value.count} টি ক্রয়</span></span>
              <span class="font-mono font-bold text-brand whitespace-nowrap">৳${fmt(value.total)}</span>
            </div>`).join('') : emptyRow('নির্বাচিত মেয়াদে ক্রয় নেই')}
        </div>
      </div>
    </div>

    ` : ''}

    ${showStockReport ? `
    <section class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 mt-4">
      <div class="flex flex-wrap justify-between items-start gap-2 mb-4">
        <div>
          <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-hourglass-half text-amber-500 mr-1"></i> Dead Stock ও Slow-Moving ব্যবস্থাপনা</h5>
          <p class="text-[11px] text-slate-400 mt-1">বর্তমান inventory snapshot; velocity নির্বাচিত ${esc(from)}–${esc(to)} সময়কালের, last-sold age আজ পর্যন্ত। “Never sold” মানে লোড করা ইতিহাসে বিক্রি নেই। Dead Stock = loaded history-তে কখনো বিক্রি হয়নি, Dead সীমা ≥দিন, বা মেয়াদোত্তীর্ণ; Slow-Moving = সর্বশেষ বিক্রির ≥৩০ দিন, অথবা stock coverage ৬০ দিনের বেশি।</p>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div class="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50/60 dark:bg-red-900/10 px-4 py-3">
          <div class="text-xs text-red-600 dark:text-red-400">Dead Stock</div>
          <div class="text-lg font-bold text-slate-800 dark:text-white">${deadStock.length} টি</div>
          <div class="text-xs text-slate-500">আটকে থাকা Cost ৳${fmtK(blockedCost(deadStock))}</div>
        </div>
        <div class="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-900/10 px-4 py-3">
          <div class="text-xs text-amber-700 dark:text-amber-400">Slow-Moving</div>
          <div class="text-lg font-bold text-slate-800 dark:text-white">${slowMovingStock.length} টি</div>
          <div class="text-xs text-slate-500">আটকে থাকা Cost ৳${fmtK(blockedCost(slowMovingStock))}</div>
        </div>
        <div class="rounded-lg border border-orange-200 dark:border-orange-900/50 bg-orange-50/60 dark:bg-orange-900/10 px-4 py-3">
          <div class="text-xs text-orange-700 dark:text-orange-400">Expiry ঝুঁকি</div>
          <div class="text-lg font-bold text-slate-800 dark:text-white">${expiryRiskStock.length} টি ≤৬০ দিন</div>
          <div class="text-xs text-slate-500">মেয়াদোত্তীর্ণ ${expiredStock.length} · ৩০ দিন ${expiry30Stock.length} · ৬০ দিন ${expiry60Stock.length} · ৯০ দিন ${expiry90Stock.length}</div>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div class="flex flex-wrap gap-2" role="group" aria-label="স্টক ফিল্টার">
          ${filterOptions.map(option => `
            <button type="button" onclick="setAnalyticsStockFilter('${option.value}')"
              class="px-3 py-1.5 text-xs rounded-full border ${stockFilter === option.value ? 'bg-brand border-brand text-white' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'}">${option.label}</button>`).join('')}
        </div>
        <label class="flex items-center gap-2 text-xs text-slate-500">
          সর্ট
          <select onchange="setAnalyticsStockSort(this.value)" class="px-2 py-1.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
            <option value="cost" ${stockSort === 'cost' ? 'selected' : ''}>আটকে থাকা Cost Value</option>
            <option value="lastSold" ${stockSort === 'lastSold' ? 'selected' : ''}>সবচেয়ে বেশিদিন অবিক্রিত</option>
            <option value="velocity" ${stockSort === 'velocity' ? 'selected' : ''}>কম Velocity</option>
            <option value="expiry" ${stockSort === 'expiry' ? 'selected' : ''}>নিকটতম Expiry আগে</option>
          </select>
        </label>
      </div>
      <div class="flex flex-wrap items-center gap-2 mb-3">
        <label for="analytics-stock-dead-threshold" class="text-xs text-slate-500">Dead Stock সীমা</label>
        <select id="analytics-stock-dead-threshold" onchange="setAnalyticsStockDeadThreshold(this.value)"
          class="px-2 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
          <option value="60" ${deadThresholdDays === 60 ? 'selected' : ''}>৬০ দিন</option>
          <option value="90" ${deadThresholdDays === 90 ? 'selected' : ''}>৯০ দিন</option>
          <option value="180" ${deadThresholdDays === 180 ? 'selected' : ''}>১৮০ দিন</option>
        </select>
        <label for="analytics-stock-age-filter" class="text-xs text-slate-500">শেষ বিক্রির বয়স</label>
        <select id="analytics-stock-age-filter" onchange="setAnalyticsStockAgeFilter(this.value)"
          class="px-2 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
          <option value="all" ${stockAgeFilter === 'all' ? 'selected' : ''}>সব</option>
          <option value="never" ${stockAgeFilter === 'never' ? 'selected' : ''}>কখনো বিক্রি হয়নি</option>
          <option value="30" ${stockAgeFilter === '30' ? 'selected' : ''}>৩০+ দিন / ~১+ মাস</option>
          <option value="60" ${stockAgeFilter === '60' ? 'selected' : ''}>৬০+ দিন / ~২+ মাস</option>
          <option value="90" ${stockAgeFilter === '90' ? 'selected' : ''}>৯০+ দিন / ~৩+ মাস</option>
          <option value="custom" ${stockAgeFilter === 'custom' ? 'selected' : ''}>কাস্টম: সর্বশেষ বিক্রি তারিখ রেঞ্জে</option>
        </select>
        ${stockAgeFilter === 'custom' ? `<span class="text-[11px] text-slate-400">${esc(from)} — ${esc(to)}</span>` : ''}
      </div>

      <div class="md:hidden grid grid-cols-1 gap-2">
        ${filteredStock.length ? filteredStock.map(inv => {
          const action = stockActions[inv.medId] || (inv.isDead ? 'ডিসকাউন্ট/প্রমোশন' : inv.daysLeft !== null && inv.daysLeft <= 60 ? 'রিটার্ন/রিপ্লেস' : 'পর্যবেক্ষণ');
          const expiryText = inv.daysLeft === null ? 'মেয়াদ নেই' : inv.daysLeft <= 0 ? 'মেয়াদোত্তীর্ণ' : inv.daysLeft <= 30 ? '৩০ দিনের মধ্যে' : inv.daysLeft <= 60 ? '৬০ দিনের মধ্যে' : inv.daysLeft <= 90 ? '৯০ দিনের মধ্যে' : `${inv.daysLeft} দিন`;
          const ageText = inv.neverSold ? 'কখনো বিক্রি হয়নি' : `${inv.daysSinceLastSold} দিন আগে`;
          const reorderText = inv.suggestedReorderQty === null ? 'পর্যালোচনা করুন' : inv.suggestedReorderQty > 0 ? `${inv.suggestedReorderQty} pcs প্রস্তাব` : 'প্রয়োজন নেই';
          return `<article class="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <div class="flex items-start justify-between gap-2"><div><div class="font-semibold text-sm text-slate-700 dark:text-slate-200">${esc(inv.brand || inv.medId)}</div><div class="text-[10px] ${inv.isDead ? 'text-red-600' : inv.isSlow ? 'text-amber-600' : 'text-emerald-600'}">${inv.isDead ? 'Dead Stock' : inv.isSlow ? 'Slow-Moving' : 'চলমান'}</div></div><span class="text-xs font-mono font-bold">৳${fmt(inv.costValue || 0)}</span></div>
            <div class="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-500"><span>স্টক <b class="font-mono text-slate-700 dark:text-slate-200">${fmt(inv.stock)} pcs</b></span><span>Velocity <b class="font-mono text-slate-700 dark:text-slate-200">${fmt(inv.velocity)}</b></span><span>সর্বশেষ বিক্রি <b>${esc(ageText)}</b></span><span>Expiry <b>${esc(expiryText)}</b></span></div>
            <div class="mt-2 text-[11px] text-slate-500">রি-অর্ডার: <b class="text-slate-700 dark:text-slate-200">${esc(reorderText)}</b></div>
            <select data-stock-action-med="${esc(inv.medId)}" onchange="setAnalyticsStockAction(this.dataset.stockActionMed, this.value)" class="mt-2 w-full px-2 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
              ${actionOptions.map(option => `<option value="${esc(option)}" ${action === option ? 'selected' : ''}>${esc(option)}</option>`).join('')}
            </select>
          </article>`;
        }).join('') : emptyRow('এই ফিল্টারে কোনো stocked item নেই')}
      </div>
      <div class="hidden md:block max-h-[34rem] overflow-auto border border-slate-100 dark:border-slate-700 rounded-lg">
        <table class="w-full min-w-[1160px] text-xs">
          <thead class="sticky top-0 bg-slate-50 dark:bg-slate-700 text-slate-500 dark:text-slate-300">
            <tr>
              <th class="text-left px-3 py-2">ওষুধ</th>
              <th class="text-right px-3 py-2">স্টক</th>
              <th class="text-right px-3 py-2">Cost Value</th>
              <th class="text-right px-3 py-2">বিক্রি / units/day</th>
              <th class="text-left px-3 py-2">সর্বশেষ বিক্রি / বয়স</th>
              <th class="text-left px-3 py-2">Expiry</th>
              <th class="text-left px-3 py-2">রি-অর্ডার গাইড</th>
              <th class="text-left px-3 py-2">অ্যাকশন</th>
            </tr>
          </thead>
          <tbody>
            ${filteredStock.length ? filteredStock.map(inv => {
              const suggestedAction = inv.isDead ? 'ডিসকাউন্ট/প্রমোশন' : inv.daysLeft !== null && inv.daysLeft <= 60 ? 'রিটার্ন/রিপ্লেস' : 'পর্যবেক্ষণ';
              const action = stockActions[inv.medId] || suggestedAction;
              const lastSoldLabel = inv.neverSold
                ? 'লোড থাকা রেকর্ডে কখনো বিক্রি হয়নি'
                : `সর্বশেষ বিক্রি: ${inv.lastSoldDate}`;
              const neverSoldBadge = inv.neverSold
                ? '<span class="inline-flex rounded-full px-2 py-0.5 mt-1 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300">কখনো বিক্রি হয়নি</span>'
                : '';
              const elapsedLabel = inv.neverSold ? 'কখনো বিক্রি হয়নি' :
                `${inv.daysSinceLastSold} দিন · ${inv.weeksSinceLastSold} সপ্তাহ · ${inv.monthsSinceLastSold} মাস`;
              const purchaseCadence = inv.averagePurchaseIntervalDays === null
                ? (inv.purchaseCount ? `${inv.purchaseCount}টি ক্রয় · cadence অপর্যাপ্ত` : 'লোড করা ক্রয় নেই')
                : `${fmt(round2(inv.averagePurchaseIntervalDays))} দিন অন্তর · ${inv.purchaseCount}টি ক্রয়`;
              const reorderLabel = inv.suggestedReorderQty === null
                ? 'বিক্রি নেই · পর্যালোচনা করুন'
                : inv.suggestedReorderQty > 0 ? `${inv.suggestedReorderQty} pcs প্রস্তাব` : 'এখনই প্রয়োজন নেই';
              const expiryLabel = inv.daysLeft === null
                ? (inv.nearestExpiry ? inv.nearestExpiry : 'মেয়াদ নেই')
                : inv.daysLeft <= 0 ? `মেয়াদোত্তীর্ণ ${Math.abs(inv.daysLeft)} দিন`
                  : inv.daysLeft <= 30 ? `${inv.nearestExpiry} · ৩০ দিনের মধ্যে`
                    : inv.daysLeft <= 60 ? `${inv.nearestExpiry} · ৬০ দিনের মধ্যে`
                      : inv.daysLeft <= 90 ? `${inv.nearestExpiry} · ৯০ দিনের মধ্যে`
                        : `${inv.nearestExpiry} · ${inv.daysLeft} দিন`;
              const expiryBucket = getAnalyticsExpiryBucket(inv.daysLeft);
              const expiryClass = expiryBucket === 'expired'
                ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                : expiryBucket === '30'
                  ? 'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400'
                  : expiryBucket === '60'
                    ? 'bg-orange-50 text-orange-700 dark:bg-orange-900/20 dark:text-orange-400'
                    : expiryBucket === '90'
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300';
              const statusLabel = inv.isDead ? 'Dead Stock' : inv.isSlow ? 'Slow-Moving' : 'চলমান';
              return `<tr class="border-t border-slate-100 dark:border-slate-700/70">
                <td class="px-3 py-2">
                  <div class="font-semibold text-slate-700 dark:text-slate-200">${esc(inv.brand || inv.medId)}</div>
                  <div class="text-[10px] text-slate-400">${statusLabel}</div>
                </td>
                <td class="px-3 py-2 text-right font-mono">${fmt(inv.stock)} pcs</td>
                <td class="px-3 py-2 text-right font-mono font-semibold">৳${fmt(inv.costValue || 0)}</td>
                <td class="px-3 py-2 text-right font-mono">${fmt(inv.soldQty)} / ${fmt(inv.velocity)}</td>
                <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                  <div>${esc(lastSoldLabel)}</div>
                  ${neverSoldBadge}
                  <div class="text-[10px] text-slate-400">${esc(elapsedLabel)}</div>
                </td>
                <td class="px-3 py-2"><span class="inline-flex rounded-full px-2 py-1 ${expiryClass}">${esc(expiryLabel)}</span></td>
                <td class="px-3 py-2">
                  <div class="font-semibold text-slate-700 dark:text-slate-200">${esc(reorderLabel)}</div>
                  <div class="text-[10px] text-slate-400">${esc(purchaseCadence)}${inv.purchaseHistoryLimited ? ' · সীমিত ইতিহাস' : ''}</div>
                </td>
                <td class="px-3 py-2">
                  <select data-stock-action-med="${esc(inv.medId)}" onchange="setAnalyticsStockAction(this.dataset.stockActionMed, this.value)"
                    class="max-w-40 px-2 py-1.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                    ${actionOptions.map(option => `<option value="${esc(option)}" ${action === option ? 'selected' : ''}>${esc(option)}</option>`).join('')}
                  </select>
                </td>
              </tr>`;
            }).join('') : `<tr><td colspan="8" class="px-3 py-8 text-center text-slate-400">${emptyRow('এই ফিল্টারে কোনো stocked item নেই')}</td></tr>`}
          </tbody>
        </table>
      </div>
      <p class="text-[10px] text-slate-400 mt-2">Dead/Slow সীমা ও Expiry রেজাল্টে কোনো অতিরিক্ত Firestore read হয় না। “সবচেয়ে বেশিদিন অবিক্রিত” কখনো-না-বিক্রি আগে, তারপর পুরনো সর্বশেষ বিক্রি সর্বোচ্চ বয়স, শেষে Cost Value অনুযায়ী সাজায়। রি-অর্ডার প্রস্তাব = ৩৩ দিনের (৩০ দিন + ৩ দিনের buffer) বিক্রয়-চাহিদা বা reorder level—যেটি বেশি—থেকে বর্তমান stock বাদ; বিক্রয় শূন্য হলে পর্যালোচনা ছাড়া পরিমাণ প্রস্তাব করা হয় না। ক্রয়-interval কেবল লোড করা purchase history-র ক্রয়-তারিখ থেকে। অ্যাকশন নির্বাচন শুধু এই সেশনের UI state-এ রাখা হয়; POS, FEFO স্টক বা Firestore-এ কোনো পরিবর্তন হয় না।</p>
    </section>
    ` : ''}
    </div>
  `;
}

// ────────────────────────────────────────────────────────────
// LOAD OLDER HISTORY — cutoff-এর আগের ডেটা on-demand
// ────────────────────────────────────────────────────────────
async function loadOlderHistory() {
  const btn = document.getElementById('load-older-history-btn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> লোড হচ্ছে...'; }

  try {
    const res = await apiGetOlderHistory();
    if (!res.success) {
      toast('পুরনো হিস্টোরি লোড ব্যর্থ: ' + res.message, 'w');
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-clock-rotate-left mr-1"></i> ১২ মাসের আগের হিস্টোরি লোড করুন'; }
      return;
    }
    mergeOlderHistoryIntoState(res);
    APP_STATE.olderHistoryLoaded = true;
    toast('পুরনো হিস্টোরি লোড হয়েছে।', 's');
    renderAnalyticsModule();
  } catch (err) {
    showFatalError('পুরনো হিস্টোরি লোডে সমস্যা:\n' + humanizeError(err), err);
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-clock-rotate-left mr-1"></i> ১২ মাসের আগের হিস্টোরি লোড করুন'; }
  }
}

// ────────────────────────────────────────────────────────────
// ✅ ধাপ ২৮: নির্বাচিত ফিসক্যাল ইয়ার/মাসের ডেটা টার্গেটেডভাবে লোড
// ────────────────────────────────────────────────────────────
async function loadFiscalPeriodData() {
  const fyStartYear = parseInt(document.getElementById('fy-select').value, 10);
  const monthVal = document.getElementById('fy-month-select').value;
  const month = monthVal ? parseInt(monthVal, 10) : null;
  const range = getFiscalPeriodRange(fyStartYear, month);

  const btn = document.getElementById('fy-load-btn');
  const statusEl = document.getElementById('fy-load-status');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> লোড হচ্ছে...';
  statusEl.textContent = '';

  try {
    APP_STATE._loadedPeriodKeys=APP_STATE._loadedPeriodKeys||new Set(); const _fk=`${range.fromDate}__${range.toDate}`; if(APP_STATE._loadedPeriodKeys.has(_fk)){statusEl.textContent=`ক্যাশ থেকে লোড: ${range.fromDate} — ${range.toDate}`;renderAnaBody();return;} const res = await apiGetHistoryByPeriod(range.fromDate, range.toDate);
    if (!res.success) {
      toast('মেয়াদের ডেটা লোড ব্যর্থ: ' + res.message, 'w');
      statusEl.textContent = 'লোড ব্যর্থ হয়েছে।';
      return;
    }
    // ✅ existing dedup-safe merge প্যাটার্ন পুনর্ব্যবহার — ডুপ্লিকেট হবে না
    mergeOlderHistoryIntoState(res);
    toast(`${range.fromDate} থেকে ${range.toDate} পর্যন্ত ডেটা লোড হয়েছে।`, 's');
    statusEl.textContent = `সর্বশেষ লোড: ${range.fromDate} — ${range.toDate}`;
    renderAnaBody();
  } catch (err) {
    showFatalError('মেয়াদের ডেটা লোডে সমস্যা:\n' + humanizeError(err), err);
    statusEl.textContent = 'লোড ব্যর্থ হয়েছে।';
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-download mr-1"></i> এই মেয়াদের ডেটা লোড করুন';
  }
}

// ✅ Duplicate-safe merge — ID-ভিত্তিক Set ফিল্টারিং
function mergeOlderHistoryIntoState(data) {
  const mergeArr = (existing, incoming, idField) => {
    const existingIds = new Set(existing.map(x => x[idField]));
    const newItems = incoming.filter(x => !existingIds.has(x[idField]));
    return existing.concat(newItems);
  };
  APP_STATE.sales = mergeArr(APP_STATE.sales, data.sales, 'invoiceNo');
  APP_STATE.purchases = mergeArr(APP_STATE.purchases, data.purchases, 'purchaseId');
  APP_STATE.returns = mergeArr(APP_STATE.returns, data.returns, 'returnId');
  APP_STATE.expenses = mergeArr(APP_STATE.expenses, data.expenses, 'id');
  APP_STATE.incomes = mergeArr(APP_STATE.incomes || [], data.incomes || [], 'id');
  APP_STATE.payments = mergeArr(APP_STATE.payments, data.payments, 'paymentId');
  APP_STATE.supplierPayments = mergeArr(APP_STATE.supplierPayments, data.supplierPayments, 'paymentId');
}

// ────────────────────────────────────────────────────────────
// ✅ ধাপ ২৯: নির্দিষ্ট date-range-এর ডেটা APP_STATE-এ সম্পূর্ণ আছে কিনা
// যাচাই করে — bootload cap (ধাপ ২৭) বা ১২-মাস cutoff-এর কারণে অসম্পূর্ণ
// হলে ব্যাকগ্রাউন্ডে apiGetHistoryByPeriod() কল করে auto-fetch করে।
// dashboard.js-এর "এই মাসের/এই বছরের রিপোর্ট" বাটন এটা কল করে।
// ────────────────────────────────────────────────────────────
async function ensurePeriodDataLoaded(fromDate, toDate) {
  if (APP_STATE.olderHistoryLoaded) return false; // ইতিমধ্যে সব ডেটা লোড হয়ে গেছে

  const outsideBootWindow = fromDate < (APP_STATE.historyCutoff || '');
  const capMayHideData = APP_STATE.capReached && (
    APP_STATE.capReached.sales || APP_STATE.capReached.purchases || APP_STATE.capReached.returns
  );

  if (!outsideBootWindow && !capMayHideData) return false; // নিশ্চিতভাবে সম্পূর্ণ ডেটা ইতিমধ্যে আছে

  try {
    APP_STATE._loadedPeriodKeys=APP_STATE._loadedPeriodKeys||new Set(); const _pk=`${fromDate}__${toDate}`; if(APP_STATE._loadedPeriodKeys.has(_pk))return false; const res = await apiGetHistoryByPeriod(fromDate, toDate);
    if (!res.success) {
      toast('এই মেয়াদের সম্পূর্ণ ডেটা ব্যাকগ্রাউন্ডে লোড করতে সমস্যা হয়েছে: ' + res.message, 'w');
      return false;
    }
    mergeOlderHistoryIntoState(res);
    toast('এই মেয়াদের সম্পূর্ণ ডেটা লোড হয়েছে।', 's');
    if (APP_STATE.currentTab === 'analytics') renderAnaBody();
    return true;
  } catch (err) {
    showFatalError('মেয়াদের ডেটা অটো-লোডে সমস্যা:\n' + humanizeError(err), err);
    return false;
  }
}
