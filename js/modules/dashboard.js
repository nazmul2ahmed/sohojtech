'use strict';

// ════════════════════════════════════════════════════════════
// DASHBOARD MODULE — P&L (Accrual) + Cash Flow + Receivables + Returns Effect
// ✅ Step 10 আপডেট: supplierPayments এখন Cash Flow-এ যুক্ত (cash-out)
// ✅ Step 29 আপডেট: Dashboard → Analytics রিপোর্ট নেভিগেশন কার্ড যুক্ত
// ════════════════════════════════════════════════════════════

function computeInMemoryDashboardSummary(state, fromDate, toDate) {
  const safeArray = value => Array.isArray(value) ? value : [];
  const start = fromDate || todayStr();
  const end = toDate || todayStr();
  const incomes = safeArray(state.incomes).filter(i => i && i.date >= start && i.date <= end);
  const expenses = safeArray(state.expenses).filter(e => e && e.date >= start && e.date <= end);

  const incomeCategoryMap = {};
  incomes.forEach(i => {
    const category = String(i.category || 'অনির্দিষ্ট').trim() || 'অনির্দিষ্ট';
    incomeCategoryMap[category] = round2((incomeCategoryMap[category] || 0) + (Number(i.amount) || 0));
  });
  const expenseCategoryMap = {};
  expenses.forEach(e => {
    const category = String(e.category || 'অনির্দিষ্ট').trim() || 'অনির্দিষ্ট';
    expenseCategoryMap[category] = round2((expenseCategoryMap[category] || 0) + (Number(e.amount) || 0));
  });

  const incomeTotal = round2(incomes.reduce((sum, i) => sum + (Number(i.amount) || 0), 0));
  const expenseTotal = round2(expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
  const incomeCategories = Object.entries(incomeCategoryMap).sort((a, b) => b[1] - a[1]);
  const expenseCategories = Object.entries(expenseCategoryMap).sort((a, b) => b[1] - a[1]);

  const movement = {};
  safeArray(state.sales).forEach(sale => {
    if (!sale || !sale.date || sale.date < start || sale.date > end) return;
    safeArray(sale.items).forEach(item => {
      if (!item || item.isService || !item.medId) return;
      movement[item.medId] = (movement[item.medId] || 0) + (Number(item.qty) || 0);
    });
  });

  const inventory = safeArray(state.inventory);
  const zeroMovement = inventory
    .filter(inv => inv && inv.medId && !(movement[inv.medId] > 0))
    .sort((a, b) => (Number(b.costValue) || 0) - (Number(a.costValue) || 0))
    .slice(0, 8);
  const highValueStock = inventory
    .filter(inv => inv)
    .sort((a, b) => (Number(b.costValue) || 0) - (Number(a.costValue) || 0))
    .slice(0, 8);

  return {
    incomeTotal,
    expenseTotal,
    incomeCategories,
    expenseCategories,
    zeroMovement,
    highValueStock,
  };
}

function computeDashboardMetrics(state) {
  const today = todayStr();
  const todaySales = state.sales.filter(s => s.date === today);
  const todayPayments = (state.payments || []).filter(p => p.date === today);
  const todaySupplierPayments = (state.supplierPayments || []).filter(p => p.date === today);
  const todayExpenses = state.expenses.filter(e => e.date === today);
  const todayPurchases = state.purchases.filter(p => p.date === today);
  const todayReturns = (state.returns || []).filter(r => r.date === today);

  // ── P&L (Accrual — বাকি আদায় এখানে নেই) ──
  let revenue = 0, cogs = 0, discountTotal = 0, newDueToday = 0, cashFromSalesToday = 0;
  let chamberRevenue = 0, homeCareRevenue = 0;
  todaySales.forEach(sale => {
    (sale.items || []).forEach(item => {
      const gross = item.qty * item.price;
      const disc = gross * (item.discountPct / 100);
      const net = gross - disc;
      if (item.isService === true) {
        discountTotal += disc;
        if (item.serviceDomain === 'home_service') homeCareRevenue += net;
        else chamberRevenue += net;
      } else {
        revenue += net;
        discountTotal += disc;
        cogs += item.qty * (item.costPrice || 0);
      }
    });
    newDueToday += (sale.due || 0);
    cashFromSalesToday += (sale.cashPaid || 0);
  });

  // ── Returns Effect ──
  const custReturns = todayReturns.filter(r => r.returnType === 'customer');
  const supReturns = todayReturns.filter(r => r.returnType === 'supplier');
  const revenueReturnToday = custReturns.reduce((a, b) => a + b.amount, 0);
  const cogsReturnToday = custReturns.reduce((a, b) => a + b.cost, 0);
  const cashRefundToday = custReturns.filter(r => r.refundMethod === 'নগদ ফেরত').reduce((a, b) => a + b.amount, 0);
  const dueAdjustToday = custReturns.filter(r => r.refundMethod === 'বাকি সমন্বয়').reduce((a, b) => a + b.amount, 0);
  const writeOffLossToday = supReturns.filter(r => r.reason === 'ধ্বংস').reduce((a, b) => a + b.amount, 0);
  const supReturnCashInToday = supReturns.filter(r => r.reason === 'ফেরত' && r.refundMethod === 'নগদ ফেরত').reduce((a, b) => a + b.amount, 0);

  const netRevenue = round2(revenue - revenueReturnToday);
  const netCogs = round2(cogs - cogsReturnToday);
  const grossProfit = round2(netRevenue - netCogs);
  const pharmacyRevenue = round2(revenue);
  chamberRevenue = round2(chamberRevenue);
  homeCareRevenue = round2(homeCareRevenue);
  const todayExpenseTotal = todayExpenses.reduce((a, b) => a + b.amount, 0);
  const netProfit = round2(grossProfit - todayExpenseTotal - writeOffLossToday);

  // ── Cash Flow (✅ supplierPaymentTotal এখন cashOut-এ যুক্ত) ──
  const dueCollectedToday = todayPayments.reduce((a, b) => a + b.amount, 0);
  const supplierPaymentTotal = todaySupplierPayments.reduce((a, b) => a + b.amount, 0);
  const cashPurchaseToday = todayPurchases.filter(p => p.paymentType === 'নগদ').reduce((a, b) => a + b.totalCost, 0);
  const cashIn = round2(cashFromSalesToday + dueCollectedToday + supReturnCashInToday);
  const cashOut = round2(todayExpenseTotal + cashPurchaseToday + cashRefundToday + supplierPaymentTotal);
  const netCashFlow = round2(cashIn - cashOut);

  // ── Receivables ──
  const totalCustDue = state.customers.reduce((a, b) => a + (b.due || 0), 0);
  const totalSupPayable = state.suppliers.reduce((a, b) => a + (b.totalPayable || 0), 0);
  const dueCustomers = state.customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due);
  const netReceivableChange = round2(newDueToday - dueCollectedToday - dueAdjustToday);

  // ── স্টক ──
  const stockCostValue = state.inventory.reduce((a, b) => a + (b.costValue || 0), 0);
  const stockMrpValue = state.inventory.reduce((a, b) => a + (b.mrpValue || 0), 0);
  const lowStock = state.inventory.filter(m => m.status === 'low');
  const outStock = state.inventory.filter(m => m.status === 'out');

  // ✅ ধাপ ৩৫.১ — hardcoded ৯০ বাদ, এখন APP_STATE.expiryAlertDays (Settings-এ কনফিগারযোগ্য)
  const expiryAlertDays = state.expiryAlertDays || 90;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const expiryAlerts = state.inventory
    .filter(m => m.nearestExpiry)
    .map(m => {
      const ed = parseExpiryDate(m.nearestExpiry);
      return ed ? { ...m, daysLeft: Math.ceil((ed - now) / 86400000) } : null;
    })
    .filter(m => m && m.daysLeft <= expiryAlertDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  // ✅ নতুন — ইতিমধ্যে মেয়াদোত্তীর্ণ (patient-safety/compliance — সবচেয়ে জরুরি,
  // আগে suggestion-এর daysLeft>=0 ফিল্টারে বাদ পড়ে যেত)
  const expiredItems = expiryAlerts.filter(m => m.daysLeft <= 0);

  return {
    netRevenue, netCogs, discountTotal, grossProfit, todayExpenseTotal, netProfit,
    pharmacyRevenue, chamberRevenue, homeCareRevenue,
    newDueToday, cashFromSalesToday, dueCollectedToday, cashPurchaseToday, supplierPaymentTotal,
    cashIn, cashOut, netCashFlow,
    totalCustDue, totalSupPayable, dueCustomers, netReceivableChange,
    stockCostValue, stockMrpValue, lowStock, outStock, expiryAlerts, expiredItems,
    invoiceCount: todaySales.length, paymentCount: todayPayments.length,
    todayPayments, revenueReturnToday, writeOffLossToday, todayReturns,
  };
}

// ════════════════════════════════════════════════════════════
// ✅ আইটেম ১০: SMART SUGGESTION CARD — সম্পূর্ণ rule-based, কোনো AI/API
// লাগে না। computeDashboardMetrics()-এর existing ডেটা থেকেই actionable
// insight বের করে। ফ্রি-টিয়ারের সবার জন্য ডিফল্ট।
// ════════════════════════════════════════════════════════════

function getMonthRangeOffset(monthsOffset) {
  const today = new Date();
  const target = new Date(today.getFullYear(), today.getMonth() + monthsOffset, 1);
  const year = target.getFullYear();
  const month = target.getMonth();
  const mm = String(month + 1).padStart(2, '0');
  const lastDay = new Date(year, month + 1, 0).getDate();
  return {
    fromDate: `${year}-${mm}-01`,
    toDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function computeMonthlyGrossProfit(fromDate, toDate) {
  const sales = APP_STATE.sales.filter(s => s.date >= fromDate && s.date <= toDate);
  let revenue = 0, cogs = 0;
  sales.forEach(sale => {
    (sale.items || []).forEach(item => {
      if (item.isService === true) return;
      const gross = item.qty * item.price;
      const disc = gross * (item.discountPct || 0) / 100;
      revenue += (gross - disc);
      cogs += item.qty * (item.costPrice || 0);
    });
  });
  return round2(revenue - cogs);
}

function computeSmartSuggestions(state) {
  const suggestions = [];
  const today = todayStr();
  const stockHealth = buildAnalyticsStockHealth(
    state.inventory,
    state.sales,
    addDaysStr(today, -29),
    today,
    state.purchases,
    state.medicines,
    { includeZeroStock: true }
  );
  const healthByMedId = new Map(stockHealth.map(row => [row.medId, row]));
  const reorderCandidates = state.inventory
    .filter(inv => inv.status === 'out' || inv.status === 'low')
    .map(inv => ({ ...inv, ...healthByMedId.get(inv.medId) }));

  const activeReorder = reorderCandidates.filter(inv =>
    inv.isDead !== true
    && inv.isSlow !== true
    && (Number(inv.velocity) > 0 || (inv.daysSinceLastSold !== null && inv.daysSinceLastSold < 30))
  ).sort((a, b) => (a.status === 'out' ? 0 : 1) - (b.status === 'out' ? 0 : 1)
    || b.velocity - a.velocity);
  if (activeReorder.length > 0) {
    const outCount = activeReorder.filter(inv => inv.status === 'out').length;
    suggestions.push({
      icon: outCount ? 'fa-ban' : 'fa-box-open',
      color: outCount ? 'red' : 'amber',
      text: `${activeReorder.length} টি Active Priority রি-অর্ডার (${outCount} টি স্টকশূন্য) — বিক্রয় গতিতে পরিমাণ নির্ধারণ করুন।`,
      action: 'reorderList',
      priorityFilter: 'active',
    });
  }

  const slowMoving = reorderCandidates.filter(inv => inv.isSlow === true);
  if (slowMoving.length > 0) {
    suggestions.push({
      icon: 'fa-hourglass-half',
      color: 'amber',
      text: `${slowMoving.length} টি Slow-Moving ওষুধ — অন্ধভাবে অর্ডার না করে stock coverage ও মেয়াদ যাচাই করুন।`,
      action: 'reorderList',
      priorityFilter: 'slow',
    });
  }

  const deadOrExpired = reorderCandidates.filter(inv =>
    inv.isDead === true || (inv.daysLeft !== null && inv.daysLeft <= 0)
  );
  if (deadOrExpired.length > 0) {
    suggestions.push({
      icon: 'fa-triangle-exclamation',
      color: 'red',
      text: `${deadOrExpired.length} টি Dead/Never-Sold/Expired Hold-Review — অর্ডার না করে ডিসকাউন্ট, রিটার্ন বা রিপ্লেসমেন্ট বিবেচনা করুন।`,
      action: 'reorderList',
      priorityFilter: 'hold',
    });
  }

  const expiredCount = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft <= 0).length;
  const expiry30Count = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 30).length;
  const expiry60Count = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 60).length;
  const expiry90Count = stockHealth.filter(inv => inv.daysLeft !== null && inv.daysLeft > 0 && inv.daysLeft <= 90).length;
  if (expiredCount + expiry30Count + expiry60Count + expiry90Count > 0) {
    suggestions.push({
      icon: 'fa-calendar-xmark',
      color: 'red',
      text: `Expiry ঝুঁকি — মেয়াদোত্তীর্ণ ${expiredCount}, ১–৩০ দিন ${expiry30Count}, ১–৬০ দিন ${expiry60Count}, ১–৯০ দিন ${expiry90Count} টি।`,
    });
  }

  const dueCustomers = state.customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due);
  if (dueCustomers.length > 0) {
    const top = dueCustomers[0];
    suggestions.push({ icon: 'fa-hand-holding-dollar', color: 'amber', text: `${dueCustomers.length} জন গ্রাহকের বাকি আছে — সবচেয়ে বেশি ${esc(top.name)}-এর কাছে ৳${fmt(top.due)}।` });
  }

  const thisMonth = getMonthRangeOffset(0);
  const lastMonth = getMonthRangeOffset(-1);
  const thisMonthProfit = computeMonthlyGrossProfit(thisMonth.fromDate, thisMonth.toDate);
  const lastMonthProfit = computeMonthlyGrossProfit(lastMonth.fromDate, lastMonth.toDate);
  if (lastMonthProfit > 0) {
    const pctChange = Math.round(((thisMonthProfit - lastMonthProfit) / lastMonthProfit) * 100);
    if (Math.abs(pctChange) >= 5) {
      suggestions.push({
        icon: pctChange >= 0 ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down',
        color: pctChange >= 0 ? 'green' : 'red',
        text: pctChange >= 0
          ? `এই মাসে গত মাসের চেয়ে ${pctChange}% বেশি গ্রস প্রফিট — ভালো চলছে!`
          : `এই মাসে গত মাসের চেয়ে ${Math.abs(pctChange)}% কম গ্রস প্রফিট — কারণ যাচাই করুন।`,
      });
    }
  }

  return suggestions.slice(0, 4);
}

function renderSmartSuggestionsCard(suggestions) {
  if (!suggestions.length) return '';
  const colorMap = {
    red: 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400',
    amber: 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400',
    green: 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400',
  };
  return `
    <div class="h-full">
      <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3 flex items-center gap-2">
        <i class="fa-solid fa-lightbulb text-brand"></i> আজকের পরামর্শ
      </h5>
      <div class="space-y-2">
        ${suggestions.map(s => `
          <div class="flex items-start gap-3 px-3 py-2.5 rounded-lg border ${colorMap[s.color]}">
            <i class="fa-solid ${s.icon} mt-0.5"></i>
            <span class="text-sm flex-1">${s.text}</span>
            ${s.action === 'reorderList' ? `<button onclick="openReorderQuickListModal('${esc(s.priorityFilter || 'all')}')" class="text-xs font-semibold underline whitespace-nowrap flex-shrink-0">তালিকা দেখুন</button>` : ''}
          </div>`).join('')}
      </div>
    </div>`;
}

// ════════════════════════════════════════════════════════════
// ✅ ধাপ ০.৩ — ডেটা ব্যাকআপ রিমাইন্ডার। Dashboard নিজেই owner-only
// (staff redirect হয়ে POS-এ চলে যায়), তাই এখানে আলাদা role-চেক লাগে না।
// বেসলাইন: APP_STATE.lastExportAt — কখনো এক্সপোর্ট না করা থাকলে
// অ্যাকাউন্ট তৈরির তারিখ (profile.createdAt) থেকে গণনা, যাতে নতুন
// ইউজার প্রথম দিনেই বিরক্তিকর রিমাইন্ডার না দেখে।
// ════════════════════════════════════════════════════════════
function daysSinceExcelExport() {
  const ts = APP_STATE.lastExportAt || APP_STATE.currentUser?.createdAt;
  if (!ts) return null;
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  if (isNaN(date.getTime())) return null;
  // ✅ ফিক্স: serverTimestamp round-trip বা ঘড়ি-skew-এর কারণে সাময়িকভাবে
  // negative হয়ে যেতে পারে ("−১ দিন পার হয়ে গেছে" দেখানো এড়াতে) — 0-এ ক্ল্যাম্প
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
}

function renderBackupReminderBanner() {
  const days = daysSinceExcelExport();
  if (days === null || days < 30) return '';
  const neverExported = !APP_STATE.lastExportAt;
  return `
    <div class="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 text-sm rounded-xl px-4 py-3 mb-5 flex items-center justify-between gap-3 flex-wrap">
      <span><i class="fa-solid fa-cloud-arrow-down mr-1.5"></i> ${neverExported ? 'আপনি এখনো একবারও Excel ব্যাকআপ নেননি' : `শেষ Excel ব্যাকআপ নেওয়ার পর ${days} দিন পার হয়ে গেছে`} — ডেটা-হারানোর ঝুঁকি এড়াতে নিয়মিত ব্যাকআপ রাখুন।</span>
      <button onclick="goTab('settings')" class="text-xs font-semibold underline whitespace-nowrap flex-shrink-0">এখনই এক্সপোর্ট করুন</button>
    </div>`;
}

// ════════════════════════════════════════════════════════════
// ✅ ধাপ ৩৫.১ — ইতিমধ্যে মেয়াদোত্তীর্ণ ওষুধের জন্য আলাদা, জোরালো ব্যানার
// (Smart Suggestion-এর সাধারণ "reorder করুন" টাইপ পরামর্শ থেকে গুণগতভাবে
// ভিন্ন — এটা patient-safety/compliance issue, কাউন্টার-স্টাফ যেন ভুলে
// বিক্রি না করে ফেলে)
// ════════════════════════════════════════════════════════════
function renderExpiredMedicineBanner(expiredItems) {
  if (!expiredItems.length) return '';
  return `
    <div class="bg-red-50 dark:bg-red-900/20 border-2 border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 rounded-xl px-4 py-3 mb-5">
      <div class="flex items-start gap-3">
        <i class="fa-solid fa-skull-crossbones text-lg mt-0.5"></i>
        <div class="flex-1 min-w-0">
          <div class="font-bold text-sm mb-1">${expiredItems.length} টি ওষুধের মেয়াদ ইতিমধ্যে শেষ হয়ে গেছে</div>
          <p class="text-xs mb-3">এই ওষুধগুলো বিক্রি করা যাবে না — এখনই রিটার্ন বা রাইট-অফ (ধ্বংস) করুন। ভুলে বিক্রি হয়ে গেলে রোগীর ক্ষতি ও আইনি ঝুঁকি দুটোই আছে।</p>
          <div class="space-y-1.5">
            ${expiredItems.map(x => `
              <div class="flex items-center justify-between gap-2 bg-white dark:bg-slate-800 rounded-lg px-3 py-2">
                <div class="min-w-0">
                  <span class="font-semibold text-slate-800 dark:text-white text-sm">${esc(x.brand)}</span>
                  <span class="text-[11px] text-red-500 ml-2">মেয়াদ শেষ হয়েছে ${Math.abs(x.daysLeft)} দিন আগে</span>
                </div>
                <button onclick="goToReturnForExpiredMedicine('${esc(x.medId)}','${esc((x.batches && x.batches[0] && x.batches[0].batchId) || '')}')" class="text-xs font-semibold text-brand hover:underline whitespace-nowrap flex-shrink-0">
                  <i class="fa-solid fa-rotate-left mr-1"></i>রিটার্ন/রাইট-অফ
                </button>
              </div>`).join('')}
          </div>
        </div>
      </div>
    </div>`;
}

// ✅ ধাপ (batchId→purchase reverse-lookup) — এই batchId ঠিক কোন purchase-এর
// কোন item-এ যোগ হয়েছিল সেটা খুঁজে বের করে (purchase.js-এর apiSubmitPurchase()-এ
// item.batchId = newBatch.batchId হিসেবে সংরক্ষিত থাকে বলে সম্ভব)।
function findPurchaseForBatch(medId, batchId) {
  if (!batchId) return null;
  for (const pur of APP_STATE.purchases) {
    const item = (pur.items || []).find(i => i.medId === medId && i.batchId === batchId);
    if (item) return { purchase: pur, item };
  }
  return null;
}

function goToReturnForExpiredMedicine(medId, batchId) {
  const found = findPurchaseForBatch(medId, batchId);
  goTab('returns');
  if (typeof setRetMode === 'function') setRetMode('supplier');

  if (!found) {
    // ⚠️ fallback — পুরনো/Opening Balance থেকে আসা ব্যাচ যার কোনো purchase-রেকর্ড
    // নেই। এখানে silent guess করা হচ্ছে না — ইউজারকে স্পষ্টভাবে জানিয়ে ম্যানুয়াল
    // পথে পাঠানো হচ্ছে, patient-safety ডেটার ক্ষেত্রে ভুল auto-selection বিপজ্জনক।
    toast('এই ব্যাচের সাথে মিলে এমন কোনো ক্রয়-রেকর্ড পাওয়া যায়নি (সম্ভবত Opening Balance থেকে যোগ হয়েছিল) — উপর থেকে ম্যানুয়ালি ক্রয় বেছে রিটার্ন/রাইট-অফ করুন।', 'w');
    return;
  }

  prefillSupplierReturnForExpiredBatch(found.purchase.purchaseId, medId, batchId);
}

function prefillSupplierReturnForExpiredBatch(purId, medId, batchId) {
  const pur = APP_STATE.purchases.find(p => p.purchaseId === purId);
  if (!pur) return;

  // sd-ret-purchase dropdown সিলেক্ট করা — এটা onRetPurchaseSelect(purId) ট্রিগার
  // করে (returns.js-এর createSD onChange), যেটা সিঙ্ক্রোনাসভাবে item-row গুলো রেন্ডার করে
  sdSelect('sd-ret-purchase', purId, purId + ' — ' + pur.supplierName);

  const idx = (pur.items || []).findIndex(i => i.medId === medId && i.batchId === batchId);
  if (idx === -1) {
    toast('ক্রয়টি খুঁজে পাওয়া গেছে কিন্তু নির্দিষ্ট আইটেম-লাইন মেলাতে সমস্যা হয়েছে — ম্যানুয়ালি পরিমাণ দিন।', 'w');
    return;
  }
  const item = pur.items[idx];

  // ✅ qty ইনপুটের max attribute (onRetPurchaseSelect() ইতিমধ্যে সঠিক
  // batch-specific সীমা হিসাব করে বসিয়েছে — সেটাই পুনর্ব্যবহার করা হচ্ছে,
  // নিজে থেকে আলাদা করে recompute করে ড্রিফট এড়ানো হলো) দিয়ে পুরো available qty বসানো
  const qtyInput = document.getElementById(`ret-s-qty-${idx}`);
  if (qtyInput) {
    const maxAttr = qtyInput.getAttribute('max');
    qtyInput.value = (maxAttr && parseInt(maxAttr, 10) > 0) ? maxAttr : item.qty;
  }

  // মেয়াদোত্তীর্ণ আইটেম বলে ডিফল্ট কারণ "ধ্বংস" (write-off) — সাপ্লায়ার ফেরত
  // নিলে ইউজার নিজে বদলে নিতে পারবেন
  const writeOffRadio = document.querySelector('input[name="ret-s-reason"][value="ধ্বংস"]');
  if (writeOffRadio) {
    writeOffRadio.checked = true;
    if (typeof toggleRetSupReasonUI === 'function') toggleRetSupReasonUI();
  }

  if (typeof calcRetSupTotal === 'function') calcRetSupTotal();
  toast(`"${item.brand}" প্রি-ফিল করা হয়েছে — পরিমাণ/কারণ যাচাই করে "রিটার্ন/রাইট-অফ নিশ্চিত করুন" চাপুন।`, 's');
}

function renderInMemoryDashboardBreakdowns(summary) {
  const maxExpense = Math.max(...summary.expenseCategories.map(([ , amount]) => amount), 1);
  const maxIncome = Math.max(...summary.incomeCategories.map(([ , amount]) => amount), 1);
  return `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"><i class="fa-solid fa-circle-plus text-emerald-500 mr-1"></i> আজকের অন্যান্য আয়</h5>
        <p class="text-[11px] text-slate-400 mb-3">শুধু Manual/non-POS আয় — POS বিক্রয় আলাদা গণনা</p>
        <div class="text-xl font-extrabold font-mono text-emerald-600 mb-3">৳${fmt(summary.incomeTotal)}</div>
        ${summary.incomeCategories.length ? summary.incomeCategories.map(([category, amount]) => `
          <div class="flex items-center gap-2 mb-2">
            <span class="text-xs text-slate-500 w-24 truncate">${esc(category)}</span>
            <div class="flex-1 h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-emerald-500" style="width:${Math.round((amount / maxIncome) * 100)}%"></div></div>
            <span class="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 w-20 text-right">৳${fmtK(amount)}</span>
          </div>`).join('') : emptyRow('আজ কোনো manual আয় নেই')}
      </div>
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"><i class="fa-solid fa-chart-pie text-orange-500 mr-1"></i> আজকের খরচ বিভাগ</h5>
        <p class="text-[11px] text-slate-400 mb-3">Manual expense category breakdown</p>
        <div class="text-xl font-extrabold font-mono text-red-600 mb-3">৳${fmt(summary.expenseTotal)}</div>
        ${summary.expenseCategories.length ? summary.expenseCategories.map(([category, amount]) => `
          <div class="flex items-center gap-2 mb-2">
            <span class="text-xs text-slate-500 w-24 truncate">${esc(category)}</span>
            <div class="flex-1 h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-orange-500" style="width:${Math.round((amount / maxExpense) * 100)}%"></div></div>
            <span class="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 w-20 text-right">৳${fmtK(amount)}</span>
          </div>`).join('') : emptyRow('আজ কোনো manual খরচ নেই')}
      </div>
    </div>`;
}

function renderDashboardStockMovementCard(summary) {
  return `
    <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
      <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"><i class="fa-solid fa-box-open text-brand mr-1"></i> স্টক মুভমেন্ট ও মূল্য</h5>
      <p class="text-[11px] text-slate-400 mb-3">আজ বিক্রিত না হওয়া ও উচ্চ Cost-মূল্যের stock</p>
      ${summary.highValueStock.length ? `
        <div class="text-[11px] text-slate-500 mb-1">উচ্চ Cost মূল্য</div>
        ${summary.highValueStock.slice(0, 4).map(inv => `<div class="flex justify-between gap-2 text-xs py-1"><span class="truncate">${esc(inv.brand || inv.medId || 'অজানা')}</span><span class="font-mono font-bold text-brand whitespace-nowrap">৳${fmt(inv.costValue || 0)}</span></div>`).join('')}
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        <div class="text-[11px] text-slate-500 mb-1">আজ কোনো বিক্রয় না থাকা</div>
        ${summary.zeroMovement.length ? summary.zeroMovement.slice(0, 4).map(inv => `<div class="flex justify-between gap-2 text-xs py-1"><span class="truncate">${esc(inv.brand || inv.medId || 'অজানা')}</span><span class="font-mono text-slate-500 whitespace-nowrap">${Number(inv.totalStock) || 0} pcs</span></div>`).join('') : '<div class="text-xs text-slate-400 py-2">শূন্য movement item নেই</div>'}
      ` : emptyRow('Inventory ডেটা নেই')}
    </div>`;
}

function setDashboardSectionView(view) {
  const allowed = ['all', 'accounting', 'stock'];
  if (!allowed.includes(view)) return;
  APP_STATE.dashboardSectionView = view;
  document.querySelectorAll('[data-dashboard-view]').forEach(section => {
    section.classList.toggle('hidden', view !== 'all' && section.dataset.dashboardView !== view);
  });
  const switcher = document.getElementById('dashboard-section-switcher');
  if (switcher) switcher.outerHTML = renderDashboardSectionSwitcher();
}

function renderDashboardSectionSwitcher() {
  const view = APP_STATE.dashboardSectionView || 'all';
  const options = [
    { value: 'all', label: 'সব' },
    { value: 'accounting', label: 'হিসাব ও লাভ-ক্ষতি' },
    { value: 'stock', label: 'স্টক ও বকেয়া' },
  ];
  return `
    <div id="dashboard-section-switcher" class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap gap-2" role="group" aria-label="Dashboard section view">
        ${options.map(option => `
          <button type="button" onclick="setDashboardSectionView('${option.value}')"
            aria-pressed="${view === option.value}"
            class="px-3 py-1.5 text-xs rounded-full border ${view === option.value ? 'bg-brand border-brand text-white' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'}">${option.label}</button>`).join('')}
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" onclick="jumpToDashboardSection('dashboard-accounting-details', 'accounting')" class="text-xs text-brand hover:underline">হিসাব</button>
        <button type="button" onclick="jumpToDashboardSection('dashboard-balance', 'accounting')" class="text-xs text-brand hover:underline">ব্যালান্স</button>
        <button type="button" onclick="jumpToDashboardSection('dashboard-stock', 'stock')" class="text-xs text-brand hover:underline">স্টক</button>
        <button type="button" onclick="jumpToDashboardSection('dashboard-priority')" class="text-xs text-brand hover:underline">পরামর্শ</button>
      </div>
    </div>`;
}

function jumpToDashboardSection(sectionId, requiredView) {
  if (requiredView && APP_STATE.dashboardSectionView !== requiredView) {
    setDashboardSectionView(requiredView);
  }
  if (!document.getElementById(sectionId) && requiredView) {
    renderDashboardModule();
  }
  requestAnimationFrame(() => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function renderPriorityInsightsPanel(suggestions) {
  return `
    <section id="dashboard-priority" class="mb-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-bolt text-amber-500 mr-1"></i> Priority & Insights</h5>
        <span class="text-[10px] text-slate-400">আজকের কার্যক্রম</span>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-700 pb-3 lg:pb-0 lg:pr-3">
          ${renderSmartSuggestionsCard(suggestions)}
        </div>
        <div class="pt-1 lg:pl-1">${renderAiInsightCardShell()}</div>
      </div>
    </section>`;
}

function renderDashboardModule() {
  const container = document.getElementById('dashboard-content');
  if (!container) return;
  const m = computeDashboardMetrics(APP_STATE);
  const netColor = m.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
  const cashColor = m.netCashFlow >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
  const suggestions = computeSmartSuggestions(APP_STATE);
  const inMemorySummary = computeInMemoryDashboardSummary(APP_STATE, todayStr(), todayStr());
  const dashboardView = APP_STATE.dashboardSectionView || 'all';
  const showAccounting = dashboardView === 'all' || dashboardView === 'accounting';
  const showStock = dashboardView === 'all' || dashboardView === 'stock';

  container.innerHTML = `
  ${renderBackupReminderBanner()}
  ${renderExpiredMedicineBanner(m.expiredItems)}
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
      ${kpiCard('আজকের বিক্রয় (নিট)', '৳' + fmtK(m.netRevenue), m.invoiceCount + ' টি ইনভয়েস', 'fa-sack-dollar', 'blue')}
      ${kpiCard('নিট মুনাফা (Net Profit)', (m.netProfit >= 0 ? '৳' : '−৳') + fmtK(Math.abs(m.netProfit)), 'ওষুধের GP − খরচ − write-off; service fee ও manual income বাদ', 'fa-chart-line', m.netProfit >= 0 ? 'green' : 'red')}
      ${kpiCard('আজ নগদ আদায় (Cash In)', '৳' + fmtK(m.cashIn), 'বিক্রয় নগদ + বাকি আদায়', 'fa-hand-holding-dollar', 'green')}
      ${kpiCard('আজ বাকি আদায়', '৳' + fmtK(m.dueCollectedToday), m.paymentCount + ' টি পেমেন্ট', 'fa-money-bill-transfer', 'orange')}
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
      ${kpiCard('ফার্মেসি বিক্রয়', '৳' + fmtK(m.pharmacyRevenue), 'শুধু ওষুধ/নন-সার্ভিস আইটেম', 'fa-capsules', 'blue')}
      ${kpiCard('চেম্বার ফি', '৳' + fmtK(m.chamberRevenue), 'চেম্বার/Ortho/Procedure ফি', 'fa-user-doctor', 'green')}
      ${kpiCard('হোম কেয়ার ফি', '৳' + fmtK(m.homeCareRevenue), 'হোম-সার্ভিস ফি', 'fa-house-medical', 'orange')}
    </div>

    ${renderPriorityInsightsPanel(suggestions)}
    ${renderDashboardSectionSwitcher()}

    <section id="dashboard-accounting" data-dashboard-view="accounting" class="mb-5 ${showAccounting ? '' : 'hidden'}">
    ${renderInMemoryDashboardBreakdowns(inMemorySummary)}
    <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 mb-5">
      <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-2">
        <i class="fa-solid fa-chart-pie text-brand"></i> রিপোর্ট
      </h5>
      <p class="text-[11px] text-slate-400 mb-3">নির্দিষ্ট মেয়াদের P&L সারসংক্ষেপ দেখতে Analytics-এ যান — cap-এর বাইরের পুরনো ডেটা থাকলে স্বয়ংক্রিয়ভাবে লোড হবে</p>
      <div class="flex flex-wrap gap-2">
        <button onclick="goToReportPeriod('month')" class="px-4 py-2 text-sm font-semibold bg-brand hover:bg-blue-700 text-white rounded-lg">
          <i class="fa-solid fa-calendar-day mr-1"></i> এই মাসের রিপোর্ট
        </button>
        <button onclick="goToReportPeriod('year')" class="px-4 py-2 text-sm font-semibold bg-brand hover:bg-blue-700 text-white rounded-lg">
          <i class="fa-solid fa-calendar-days mr-1"></i> এই বছরের রিপোর্ট
        </button>
        <button onclick="goToReportPeriod('custom')" class="px-4 py-2 text-sm font-semibold border border-brand text-brand rounded-lg">
          <i class="fa-solid fa-sliders mr-1"></i> কাস্টম মেয়াদ নির্বাচন
        </button>
      </div>
    </div>
    </section>

    <section id="dashboard-balance" data-dashboard-view="accounting" class="mb-5 ${showAccounting ? '' : 'hidden'}">
    <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 mb-5">
      <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-2">
        <i class="fa-solid fa-scale-unbalanced text-brand"></i> ব্যালান্স শিট (স্ন্যাপশট)
      </h5>
      <p class="text-[11px] text-slate-400 mb-4">নগদ ব্যালান্স (ধাপ ৩২ থেকে প্রতিটা লেনদেনে ট্র্যাক করা) + স্টক/বাকি/পাওনার বর্তমান অবস্থা — সম্পূর্ণ ইতিহাস sum করা হয় না, তাই বড় অ্যাকাউন্টেও দ্রুত ও নির্ভুল থাকে</p>
      <div id="balance-sheet-body" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        ${Array(5).fill(0).map(() => `
          <div class="text-center p-3 rounded-lg border border-slate-100 dark:border-slate-700">
            <div class="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 animate-pulse mx-auto mb-1.5"></div>
            <div class="h-4 w-16 bg-slate-100 dark:bg-slate-700 animate-pulse rounded mx-auto mb-1"></div>
            <div class="h-3 w-14 bg-slate-100 dark:bg-slate-700 animate-pulse rounded mx-auto"></div>
          </div>`).join('')}
      </div>
    </div>
    </section>

    <section id="dashboard-accounting-details" data-dashboard-view="accounting" class="mb-5 ${showAccounting ? '' : 'hidden'}">
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-5">
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-2"><i class="fa-solid fa-scale-balanced text-brand"></i> মুনাফা-ক্ষতি (P&L)</h5>
        <p class="text-[11px] text-slate-400 mb-3">Accrual ভিত্তিক, রিটার্ন সমন্বিত</p>
        ${plRow('বিক্রয় (নিট)', m.netRevenue, 'text-emerald-600')}
        ${plRow('বিয়োগ: COGS', -m.netCogs, 'text-orange-600')}
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        ${plRow('গ্রস প্রফিট', m.grossProfit, 'text-blue-600', true)}
        ${plRow('বিয়োগ: পরিচালন খরচ', -m.todayExpenseTotal, 'text-orange-600')}
        ${m.writeOffLossToday > 0 ? plRow('বিয়োগ: এক্সপায়ারি রাইট-অফ ক্ষতি', -m.writeOffLossToday, 'text-red-600') : ''}
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        <div class="flex justify-between items-center pt-1">
          <span class="text-sm font-bold text-slate-700 dark:text-slate-200">নিট মুনাফা</span>
          <span class="font-mono font-extrabold text-lg ${netColor}">৳${fmt(Math.abs(m.netProfit))}</span>
        </div>
      </div>

      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-2"><i class="fa-solid fa-money-bill-wave text-brand"></i> নগদ প্রবাহ (Cash Flow)</h5>
        <p class="text-[11px] text-slate-400 mb-3">আজ হাতে/ব্যাংকে আসলে যা এলো-গেল</p>
        ${plRow('বিক্রয় থেকে নগদ', m.cashFromSalesToday, 'text-emerald-600')}
        ${plRow('বাকি আদায় (পুরনো)', m.dueCollectedToday, 'text-emerald-600')}
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        ${plRow('মোট নগদ আয়', m.cashIn, 'text-blue-600', true)}
        ${plRow('বিয়োগ: খরচ', -m.todayExpenseTotal, 'text-orange-600')}
        ${plRow('বিয়োগ: নগদ ক্রয়', -m.cashPurchaseToday, 'text-orange-600')}
        ${m.supplierPaymentTotal > 0 ? plRow('বিয়োগ: সরবরাহকারী পরিশোধ', -m.supplierPaymentTotal, 'text-orange-600') : ''}
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        <div class="flex justify-between items-center pt-1">
          <span class="text-sm font-bold text-slate-700 dark:text-slate-200">নিট নগদ প্রবাহ</span>
          <span class="font-mono font-extrabold text-lg ${cashColor}">${m.netCashFlow < 0 ? '−' : ''}৳${fmt(Math.abs(m.netCashFlow))}</span>
        </div>
      </div>

      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1 flex items-center gap-2"><i class="fa-solid fa-file-invoice-dollar text-brand"></i> বকেয়া ট্র্যাকিং</h5>
        <p class="text-[11px] text-slate-400 mb-3">গ্রাহক বাকির ব্যালেন্স পরিবর্তন</p>
        ${plRow('আজ নতুন বাকি তৈরি', m.newDueToday, 'text-red-600')}
        ${plRow('আজ বাকি আদায়', -m.dueCollectedToday, 'text-emerald-600')}
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        <div class="flex justify-between items-center pt-1 mb-3">
          <span class="text-sm font-bold text-slate-700 dark:text-slate-200">নেট বকেয়া পরিবর্তন</span>
          <span class="font-mono font-extrabold ${m.netReceivableChange > 0 ? 'text-red-600' : 'text-emerald-600'}">${m.netReceivableChange > 0 ? '+' : ''}৳${fmt(m.netReceivableChange)}</span>
        </div>
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        <div class="flex justify-between text-sm py-1"><span class="text-slate-500">মোট গ্রাহক বাকি</span><span class="font-mono font-bold text-red-600">৳${fmt(m.totalCustDue)}</span></div>
        <div class="flex justify-between text-sm py-1"><span class="text-slate-500">মোট সরবরাহকারী বাকি</span><span class="font-mono font-bold text-amber-600">৳${fmt(m.totalSupPayable)}</span></div>
      </div>
    </div>
    </section>

    <section id="dashboard-stock" data-dashboard-view="stock" class="mb-5 ${showStock ? '' : 'hidden'}">
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
      ${renderDashboardStockMovementCard(inMemorySummary)}
      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-4 flex items-center gap-2"><i class="fa-solid fa-boxes-stacked text-brand"></i> স্টক অবস্থা</h5>
        <div class="flex justify-between text-sm py-1.5"><span class="text-slate-500">মোট ওষুধ</span><span class="font-mono font-bold">${APP_STATE.inventory.length} টি</span></div>
        <div class="flex justify-between text-sm py-1.5"><span class="text-slate-500">স্বল্প স্টক</span><span class="font-mono font-bold text-amber-600">${m.lowStock.length} টি</span></div>
        <div class="flex justify-between text-sm py-1.5"><span class="text-slate-500">স্টকশূন্য</span><span class="font-mono font-bold text-red-600">${m.outStock.length} টি</span></div>
        <div class="border-t border-slate-200 dark:border-slate-700 my-2"></div>
        <div class="flex justify-between text-sm py-1.5"><span class="text-slate-500">Cost মূল্য</span><span class="font-mono font-bold text-brand">৳${fmt(m.stockCostValue)}</span></div>
        <div class="flex justify-between text-sm py-1.5"><span class="text-slate-500">MRP মূল্য</span><span class="font-mono font-bold text-emerald-600">৳${fmt(m.stockMrpValue)}</span></div>
      </div>

      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
          <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-triangle-exclamation text-amber-500 mr-1"></i> মেয়াদ সতর্কতা</h5>
          <span class="text-xs bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-semibold">${m.expiryAlerts.length} টি</span>
        </div>
        <div class="max-h-52 overflow-y-auto">
          ${m.expiryAlerts.length ? m.expiryAlerts.map(x => `
            <div class="px-5 py-2.5 border-b border-slate-100 dark:border-slate-700/50 flex justify-between items-center text-sm">
              <div><span class="font-semibold">${esc(x.brand)}</span></div>
              <span class="text-xs font-semibold ${x.daysLeft <= 30 ? 'text-red-600' : 'text-amber-600'}">${x.daysLeft < 0 ? 'মেয়াদ শেষ' : x.daysLeft + ' দিন বাকি'}</span>
            </div>`).join('') : emptyRow('কোনো সতর্কতা নেই')}
        </div>
      </div>

      <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
          <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-rotate-left text-red-500 mr-1"></i> আজকের রিটার্ন</h5>
          <span class="text-xs bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-2 py-0.5 rounded-full font-semibold">${m.todayReturns.length} টি</span>
        </div>
        <div class="max-h-52 overflow-y-auto">
          ${m.todayReturns.length ? m.todayReturns.map(r => `
            <div class="px-5 py-2.5 border-b border-slate-100 dark:border-slate-700/50 flex justify-between items-center text-sm">
              <div><span class="font-semibold">${esc(r.refName)}</span></div>
              <span class="font-mono font-bold text-red-600">৳${fmt(r.amount)}</span>
            </div>`).join('') : emptyRow('আজ কোনো রিটার্ন নেই')}
        </div>
      </div>
    </div>

    <div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
      <div class="px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
        <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-users text-brand mr-1"></i> শীর্ষ বাকি গ্রাহক</h5>
        <span class="text-xs bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-2 py-0.5 rounded-full font-semibold">${m.dueCustomers.length} জন</span>
      </div>
      <div class="max-h-64 overflow-y-auto">
        ${m.dueCustomers.length ? m.dueCustomers.map(c => `
          <div class="px-5 py-2.5 border-b border-slate-100 dark:border-slate-700/50 flex justify-between items-center text-sm">
            <div><span class="font-semibold">${esc(c.name)}</span> <span class="text-slate-400 text-xs">${esc(c.phone || '')}</span></div>
            <span class="font-mono font-bold text-red-600">৳${fmt(c.due)}</span>
          </div>`).join('') : emptyRow('কোনো বকেয়া নেই')}
      </div>
    </div>
    </section>
  `;

  refreshBalanceSheetCard(); // ✅ ধাপ ৩২.৫ — progressive load, DOM বসে যাওয়ার পর কল
  initAiInsightCard();
}

// ────────────────────────────────────────────────────────────
// ✅ ধাপ ৩২.৫: BALANCE SHEET CARD — async progressive load
// ────────────────────────────────────────────────────────────
async function refreshBalanceSheetCard() {
  const box = document.getElementById('balance-sheet-body');
  if (!box) return;
  try {
    const res = await apiGetBalanceSheet();
    if (!document.getElementById('balance-sheet-body')) return; // ততক্ষণে ট্যাব বদলে গেলে safe no-op

    if (!res.success) {
      box.innerHTML = `<div class="col-span-2 sm:col-span-3 lg:col-span-5 text-center text-xs text-slate-400 py-4">
        <i class="fa-solid fa-triangle-exclamation mr-1"></i> লোড করা যায়নি: ${esc(res.message || 'অজানা সমস্যা')}
      </div>`;
      return;
    }

    box.innerHTML = `
      ${balanceItem('নগদ ব্যালান্স', res.cashBalance, 'fa-sack-dollar', res.cashBalance >= 0 ? 'text-emerald-600' : 'text-red-600')}
      ${balanceItem('স্টক মূল্য (Cost)', res.stockValue, 'fa-boxes-stacked', 'text-brand')}
      ${balanceItem('গ্রাহক বাকি (+)', res.customerDue, 'fa-hand-holding-dollar', 'text-amber-600')}
      ${balanceItem('সরবরাহকারী পাওনা (−)', res.supplierPayable, 'fa-truck-field', 'text-red-500')}
      ${balanceItem('নিট পজিশন', res.netPosition, 'fa-scale-balanced', res.netPosition >= 0 ? 'text-emerald-600' : 'text-red-600', true)}
    `;
  } catch (err) {
    box.innerHTML = `<div class="col-span-2 sm:col-span-3 lg:col-span-5 text-center text-xs text-slate-400 py-4">লোড ব্যর্থ হয়েছে।</div>`;
  }
}

function balanceItem(label, val, icon, colorClass, bold) {
  return `<div class="text-center p-3 rounded-lg border border-slate-100 dark:border-slate-700 min-w-0">
    <div class="w-8 h-8 rounded-lg bg-slate-50 dark:bg-slate-900/30 flex items-center justify-center mx-auto mb-1.5"><i class="fa-solid ${icon} text-xs ${colorClass}"></i></div>
    <div class="font-mono ${bold ? 'font-extrabold text-base' : 'font-bold text-sm'} ${colorClass}">${val < 0 ? '−' : ''}৳${fmt(Math.abs(val))}</div>
    <div class="text-[10px] text-slate-400 mt-0.5">${esc(label)}</div>
  </div>`;
}

function kpiCard(label, val, sub, icon, color) {
  const colors = {
    blue: 'text-brand bg-brand/10', green: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20',
    red: 'text-red-600 bg-red-50 dark:bg-red-900/20', orange: 'text-amber-600 bg-amber-50 dark:bg-amber-900/20',
  };
  return `<div class="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
    <div class="w-9 h-9 rounded-lg ${colors[color]} flex items-center justify-center mb-3"><i class="fa-solid ${icon} text-sm"></i></div>
    <div class="text-xl font-extrabold font-mono text-slate-800 dark:text-white">${esc(val)}</div>
    <div class="text-xs text-slate-500 mt-1">${esc(label)}</div>
    <div class="text-[11px] text-slate-400 mt-1">${esc(sub)}</div>
  </div>`;
}

function plRow(label, val, colorClass, bold) {
  const sign = val < 0 ? '−' : '';
  return `<div class="flex justify-between items-center py-1.5">
    <span class="text-sm ${bold ? 'font-semibold text-slate-700 dark:text-slate-200' : 'text-slate-500'}">${esc(label)}</span>
    <span class="font-mono text-sm ${bold ? 'font-bold' : ''} ${colorClass}">${sign}৳${fmt(Math.abs(val))}</span>
  </div>`;
}

function emptyRow(msg) {
  return `<div class="px-5 py-8 text-center text-slate-400 text-sm"><i class="fa-solid fa-circle-check text-2xl opacity-30 mb-2 block"></i>${esc(msg)}</div>`;
}

// ────────────────────────────────────────────────────────────
// ✅ ধাপ ২৯: Dashboard → Analytics ইন্টার-মডিউল নেভিগেশন + auto-fetch
// ────────────────────────────────────────────────────────────
function getCurrentMonthRange() {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth(); // 0-indexed
  const mm = String(month + 1).padStart(2, '0');
  const lastDay = new Date(year, month + 1, 0).getDate();
  return {
    fromDate: `${year}-${mm}-01`,
    toDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function goToReportPeriod(type) {
  if (type === 'custom') {
    // ইউজার নিজে Analytics ট্যাবে fiscal year/month বেছে নেবেন — prefill/fetch নেই
    goTab('analytics');
    return;
  }
  let range;
  if (type === 'month') {
    range = getCurrentMonthRange();
  } else if (type === 'year') {
    // ✅ analytics.js-এর বিদ্যমান fiscal-year হেল্পার reuse করা হচ্ছে
    const currentFYStartYear = getFiscalYearOptions(1)[0].value;
    range = getFiscalPeriodRange(currentFYStartYear, null);
  } else {
    return;
  }
  APP_STATE.anaFrom = range.fromDate;
  APP_STATE.anaTo = range.toDate;
  goTab('analytics'); // renderAnalyticsModule() এই prefilled তারিখ দিয়েই রেন্ডার করবে
  // ব্যাকগ্রাউন্ডে auto-fetch — cap/cutoff-এর বাইরে পড়লে চুপচাপ ডেটা এনে merge করবে
  ensurePeriodDataLoaded(range.fromDate, range.toDate);
}

// ════════════════════════════════════════════════════════════
// ✅ AI DASHBOARD INSIGHT — Tier ১ (Step ১)
// rule-based computeSmartSuggestions()-এর সম্পূরক (প্রতিস্থাপন না)।
// বিদ্যমান aggregate সংখ্যা (নাম/PII ছাড়া) AI-কে পাঠিয়ে prioritized
// বাংলা bulletin বানায়। ম্যানুয়াল বাটন-ট্রিগার, Firestore cache
// (users/{uid}/config/aiDashboardCache) — রিলোডে আবার call হয় না।
// ════════════════════════════════════════════════════════════

let _aiInsightAvailability = null;

function buildAiInsightSummaryPayload(state) {
  const m = computeDashboardMetrics(state);
  const thisMonth = getMonthRangeOffset(0);
  const lastMonth = getMonthRangeOffset(-1);
  const expiryAlertDays = state.expiryAlertDays || 90;
  return {
    outOfStockCount: m.outStock.length,
    lowStockCount: m.lowStock.length,
    expiredMedicineCount: m.expiredItems.length, // ✅ আগে negative daysLeft বাদ পড়ে যেত
    expiringSoonCount: m.expiryAlerts.filter(x => x.daysLeft >= 0 && x.daysLeft <= 30).length,
    expiringMediumCount: m.expiryAlerts.filter(x => x.daysLeft > 30 && x.daysLeft <= expiryAlertDays).length, // ✅ নতুন
    totalCustomerDue: m.totalCustDue,
    dueCustomerCount: m.dueCustomers.length,
    todayNetProfit: m.netProfit,
    todayRevenue: m.netRevenue,
    todayInvoiceCount: m.invoiceCount,
    thisMonthProfit: computeMonthlyGrossProfit(thisMonth.fromDate, thisMonth.toDate),
    lastMonthProfit: computeMonthlyGrossProfit(lastMonth.fromDate, lastMonth.toDate),
  };
}

async function checkAiInsightAvailability() {
  try {
    const doc = await userCol('config').doc('aiSettings').get();
    const settings = doc.exists ? doc.data() : null;
    const hasRouting = !!(settings && settings.taskRouting && (settings.taskRouting.dashboardInsight || []).length);
    let allowedForMe = true;
    if (APP_STATE.isStaffMember) {
      allowedForMe = APP_STATE.staffRole === 'manager' && settings && settings.staffAccess === 'enabled';
    }
    _aiInsightAvailability = { configured: hasRouting, allowedForMe };
  } catch (err) {
    _aiInsightAvailability = { configured: false, allowedForMe: !APP_STATE.isStaffMember };
  }
  return _aiInsightAvailability;
}

async function loadAiInsightCache() {
  try {
    const doc = await userCol('config').doc('aiDashboardCache').get();
    return doc.exists ? doc.data() : null;
  } catch (err) {
    return null;
  }
}

async function saveAiInsightCache(text) {
  try {
    await userCol('config').doc('aiDashboardCache').set({
      text, generatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn('AI insight cache সংরক্ষণ ব্যর্থ:', err.message);
  }
}

function renderAiInsightCardShell() {
  return `
    <div class="h-full" id="ai-insight-card">
      <h5 class="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3 flex items-center gap-2">
        <i class="fa-solid fa-wand-magic-sparkles text-brand"></i> AI ইনসাইট
      </h5>
      <div id="ai-insight-body" class="text-xs text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-1"></i> লোড হচ্ছে...</div>
    </div>`;
}

async function initAiInsightCard() {
  const box = document.getElementById('ai-insight-body');
  if (!box) return;
  const avail = await checkAiInsightAvailability();
  if (!document.getElementById('ai-insight-body')) return;

  if (!avail.allowedForMe) {
    document.getElementById('ai-insight-card')?.remove();
    return;
  }
  if (!avail.configured) {
    box.innerHTML = `
      <p class="text-xs text-slate-400 mb-2">এখনো কোনো AI provider কনফিগার করা নেই।</p>
      ${!APP_STATE.isStaffMember
        ? `<button onclick="goTab('aiSettings')" class="btn btn-brand-outline btn-sm">AI সেটিংসে যান</button>`
        : `<p class="text-[11px] text-slate-400">মালিকের সাথে যোগাযোগ করুন।</p>`}
    `;
    return;
  }
  const cache = await loadAiInsightCache();
  if (!document.getElementById('ai-insight-body')) return;
  renderAiInsightBody(cache);
}

function renderAiInsightBody(cache) {
  const box = document.getElementById('ai-insight-body');
  if (!box) return;
  if (!cache || !cache.text) {
    box.innerHTML = `
      <p class="text-xs text-slate-400 mb-3">AI দিয়ে আজকের ব্যবসার একটা দ্রুত সারাংশ তৈরি করুন।</p>
      <button id="ai-insight-gen-btn" onclick="generateAiInsight()" class="btn btn-primary btn-sm">
        <i class="fa-solid fa-wand-magic-sparkles mr-1"></i> AI ইনসাইট দেখুন
      </button>`;
    return;
  }
  const genDate = cache.generatedAt?.toDate ? cache.generatedAt.toDate() : new Date();
  const timeStr = genDate.toLocaleString('bn-BD', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  box.innerHTML = `
    <div class="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line mb-3">${esc(cache.text)}</div>
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <span class="text-[11px] text-slate-400">শেষ আপডেট: ${esc(timeStr)}</span>
      <button id="ai-insight-gen-btn" onclick="generateAiInsight()" class="text-xs text-brand hover:underline">
        <i class="fa-solid fa-rotate-right mr-1"></i> নতুন করে জেনারেট করুন
      </button>
    </div>`;
}

async function generateAiInsight() {
  const btn = document.getElementById('ai-insight-gen-btn');
  const box = document.getElementById('ai-insight-body');
  if (!box) return;
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> তৈরি হচ্ছে...'; }
  else box.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> তৈরি হচ্ছে...`;

  try {
    const summary = buildAiInsightSummaryPayload(APP_STATE);
    const res = await callAiTask('dashboardInsight', { summary });
    const tips = (res.data && res.data.tips) || [];
    if (!tips.length) throw new Error('AI কোনো পরামর্শ দিতে পারেনি।');
    const text = tips.map(t => '• ' + t).join('\n');
    await saveAiInsightCache(text);
    renderAiInsightBody({ text, generatedAt: { toDate: () => new Date() } });
  } catch (err) {
    box.innerHTML = `
      <p class="text-xs text-red-500 mb-2"><i class="fa-solid fa-triangle-exclamation mr-1"></i>${esc(humanizeError(err))}</p>
      <button onclick="generateAiInsight()" class="btn btn-secondary btn-sm">আবার চেষ্টা করুন</button>`;
  }
}
