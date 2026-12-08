# SohojTech System Guide

এই গাইডটি বর্তমান repository-এর বাস্তব implementation অনুযায়ী লেখা। এখানে ভবিষ্যৎ পরিকল্পনা নয়; শুধু চালু কোড ও Firestore rules-এর প্রযুক্তিগত সারসংক্ষেপ আছে।

## ১. শুরু থেকে শেষ পর্যন্ত কাজের ধারা

### ১.১ লগইন, tenant এবং boot

- `js/state.js`-এ কেন্দ্রীয় `APP_STATE` আছে। এর মধ্যে `medicines`, `customers`, `suppliers`, `inventory`, `sales`, `purchases`, `returns`, `expenses`, `incomes`, `payments`, `supplierPayments`, `openingEntries`, pending queue state এবং UI state থাকে।
- `js/auth.js` owner ও staff দুটো আলাদা পথে tenant নির্ধারণ করে:
  - Owner: `APP_STATE.tenantUid = user.uid`, `APP_STATE.staffRole = null`, `APP_STATE.isStaffMember = false`
  - Staff: profile-এর `memberOfOwnerUid` থেকে `tenantUid`, এবং `memberRole` থেকে `staffRole` (`manager` বা `cashier`) বসে।
- Owner-এর subscription/trial status বা staff অবস্থায় owner tenant-এর subscription/trial status `APP_STATE.readOnly` ও UI guard নির্ধারণ করে।
- `js/app.js`-এর `initApp()`-এ `apiGetCompleteData()` কল হয়; সফল হলে `Object.assign(APP_STATE, data)` ব্যাবহার করে bootstrap cache তৈরি হয়।
- `apiGetCompleteData()`-এ medicine, customer, supplier, inventory, recent sales, purchase, return, expense, income, payment, supplier payment এবং opening entries একসঙ্গে লোড হয়।
- Sales, purchase ও return সাম্প্রতিক ১২ মাস এবং সর্বোচ্চ ৮,০০০ ডকুমেন্টের ক্যাপের মধ্যে থাকে; analytics প্রয়োজনমতো older history অথবা নির্বাচিত fiscal period merge করতে পারে।

### ১.২ Script load order

`index.html`-এ classic global script আর্কিটেকচার ব্যবহৃত হয়। গুরুত্বপূর্ণ লোডধারা:

1. XLSX CDN এবং Tailwind CDN।
2. `js/tailwind-config.js`
3. Firebase App/Auth/Firestore compat SDK।
4. Core: `js/config.js`, `js/utils.js`, `js/state.js`, `js/ui-components.js`
5. Draft, receipt ও subscription/contact/onboarding/tour/changelog/review prompt modules।
6. Dashboard, reorder list, POS, purchase, return, opening, inventory, medicine, customer, supplier ও accounts।
7. Settings, admin, ads ও staff।
8. `js/db-indexeddb.js`, `js/sync-engine.js`, `js/auth.js`, `js/api-client.js`
9. Chamber, AI service/settings, analytics।
10. PIN lock।
11. সবশেষে `js/app.js`, যাতে API, auth এবং module globals আগে তৈরি থাকে।

Head-এ Tailwind/Firebase script লোডের পরে শেষে module scripts globals হিসাবে লোড হয়। তাই নতুন classic script-ও উপযুক্ত global/helper নামে এবং script tag অর্ডারে সংজ্ঞায়িত করতে হবে।

### ১.৩ Offline এবং pending sync

`js/db-indexeddb.js` IndexedDB queue রাখে। `js/sync-engine.js` boot, online event, tab visibility এবং ২০ সেকেন্ড interval থেকে queue ট্রিগার করে।

- `APP_STATE.pendingSales`: offline POS sale
- `APP_STATE.pendingPurchases`: offline purchase
- `APP_STATE.pendingReturns`: offline customer/supplier return

Sale, purchase ও return queue API retry করে; retry সফল হলে sync-engine সংশ্লিষ্ট state mirror আপডেট করে এবং pending array থেকে এন্ট্রি সরায়। Queue entry-তে `queued`, `syncing`, `failed`, retry count এবং backoff তথ্য থাকে। ব্যর্থ এন্ট্রিকে সর্বোচ্চ ৫ attempt পর্যন্ত স্বয়ংক্রিয় retry করা যায়; পরের manual intervention-এর জন্য failed থাকে।

Expense ও manual income-এ পৃথক queue coverage নেই। বর্তমান expense add offline হলে `queueExpenseOffline()`-এ যায়; expense update/delete ও income add/update/delete online-only transaction API হিসাবে চলার জন্য ডিজাইন করা হয়েছে।

### ১.৪ Chamber/HomeCare reads

Chamber/Home Service কোনো boot-time `APP_STATE.chamberVisits` cache ব্যবহার করে না। `js/modules/chamber.js` সরাসরি `userCol('chamber_visits')` query করে:

- Phone lookup: `phone == phone`, `limit(10)`, তারপর সর্বশেষ ৩টি client-side sort
- Selected date: `date == selectedDate`
- Follow-up date: `followUpDate == selectedDate`
- Recent: `createdAt descending`, `limit(8)`

এসব single-field query; নতুন composite-index query নয়। Customer fallback ও medicine reference lookup APP_STATE-এর existing in-memory customer/medicine/inventory cache থেকে থাকে।

### ১.৫ Service Worker

`service-worker.js`-এর বর্তমান cache name `sohojtech-shell-v53`। Install-এ app shell ও precache URLs cache করা হয়। Runtime JS/CSS/HTML network-first; icon asset cache-first। Activation পুরনো cache বাদ দেয় এবং `clients.claim()` করে। JS/CSS deployment হলে URL query cache-busting এবং পরিবর্তিত `CACHE_NAME` দুটোই deployment-এর জন্য বিবেচ্য।

## ২. মডিউলভিত্তিক Edit / Delete ও হিসাবের নীতি

### ২.১ Sales/POS

- POS cart medicine ও `isService: true` service rows-এ বিভক্ত।
- Medicine sale duplicate medId aggregated করে stock check ও FEFO deduction; service row medicine inventory reader/deduction-এ যায় না।
- `sales` create/update/delete Firestore rules:
  - Create: owner/manager/cashier
  - Update: সর্বদা denied
  - Delete: owner/manager যেকোনো sale; cashier শুধু নিজের `createdByUid` sale
- UI-তে sale edit নেই। Delete reverse transaction:
  - medicine stock consumed batch অনুযায়ী ফেরত
  - customer due/cashPaid reverse
  - cash balance reverse
  - service rows stock/deduction স্পর্শ করে না

### ২.২ Purchases

- Purchase create owner/manager/cashier করতে পারে।
- Firestore update denied।
- Delete owner/manager বা cashier-এর নিজস্ব purchase; UI delete transaction purchase batch, supplier payable/paid এবং cash reverse করে।
- Purchase edit হয়নি; correction-এর জন্য reverse/delete এবং নতুন purchase-ই বর্তমান নীতি।

### ২.৩ Returns

- Customer return stock পুনরায় যোগ করে, cash refund বা due adjustment সমন্বয় করে।
- Supplier return stock বাদ করে supplier payable/cash refund সমন্বয় করে।
- Firestore return update denied; delete owner/manager বা cashier-এর নিজস্ব return।
- Delete reverse transaction inventory ও customer/supplier/cash balance উল্টায়।

### ২.৪ Chamber / Home Service

`chamber_visits` ডকুমেন্টে প্রধান fields:

- `id`, `date`, `phone`, `name`, `age`
- `serviceDomain` (`chamber` বা `home_service`)
- `category` (`Ortho`, `General`, `Procedure`, `HomeCare`)
- `note`, `followUpDate`, `fee`
- `createdByUid`, `createdAt`

Create owner/manager/cashier করতে পারে। `guardReadOnly()` UI-তে write block করে; server-side rules subscription/access নিশ্চিত করে।

- Owner: domain, category, note, follow-up date এবং fee update করতে পারে।
- Active manager: domain, category, note ও follow-up date সর্বদা update করতে পারে।
- Active manager fee update করতে পারে শুধু `users/{uid}/config/chamberPermissions.managerCanEditFee == true` হলে।
- Cashier update করতে পারে না।
- Delete: owner/manager-only `canWrite(uid, ['manager'])`।
- Update-এ immutable fields—`id`, `date`, `phone`, `name`, `age`, `createdByUid`, `createdAt`—unchanged থাকতে হবে।
- Chamber row edit mode phone/name/age/date locked রাখে। Delete confirmation-এর পর visit refresh হয়।
- POS handoff থেকে service line তৈরি হয়; visit fee POS sale-এর service line হিসাবে যেতে পারে। এটিকে manual income হিসেবে পুনরায় লিখা যাবে না।

### ২.৫ Accounts: Manual Incomes ও Expenses

Manual income collection `/users/{uid}/incomes/{incomeId}`। এটি শুধু miscellaneous/non-POS/non-chamber income-এর জন্য।

- `id`, `date`, `description`, `category`, `amount`
- `createdByUid`, `createdAt`, `updatedAt`
- amount > 0
- description 300 character পর্যন্ত, category 80 character পর্যন্ত

Owner/manager create/update/delete করতে পারে। Cashier-এর accounts write নেই।

Accounts ledger:

- POS sale, customer due collection ও supplier refund-derived cash entries এখনও existing derived ledger entries।
- Manual income পৃথক `APP_STATE.incomes` থেকে যুক্ত হয় এবং label-এ `অন্যান্য/Manual আয়` থাকে।
- Manual expense existing `APP_STATE.expenses` থেকে ledger-এ যায়।
- Manual expense/income edit/delete cash balance exact difference দিয়ে transactionally সমন্বয় হয়:
  - Income add: `+amount`
  - Income update: `+(newAmount - oldAmount)`
  - Income delete: `-amount`
  - Expense add: `-amount`
  - Expense update: `-(newAmount - oldAmount)`
  - Expense delete: `+amount`

### ২.৬ Inventory ও Medicine

- Medicine master owner/manager edit/delete করতে পারে।
- Medicine delete UI zero-stock guard ব্যবহার করে; stock > 0 হলে delete block।
- Inventory batch edit owner/manager-only।
- Batch edit stock, expiry, cost, MRP ও sell price বদলাতে পারে।
- মোট stock, costValue, mrpValue, nearestExpiry ও status derived fields হিসাবে recalculated হয়।
- Dedicated batch delete UI নেই; stock শূন্য হলে batch filtered হয়; purchase/return/delete ইত্যাদি ব্যাচ উল্টায়।
- Cashier সরাসরি medicine/inventory write করতে পারে না।

### ২.৭ Customers

- Customer profile owner/manager edit/delete করতে পারে।
- Customer due > 0 হলে UI delete block করে।
- Cashier customer profile edit/delete করতে পারে না; `due` ও `totalPaid` দুই field সীমিতভাবে update করতে পারে।
- Customer due collection payment record এবং customer balance transactionally update করে।

## ৩. ডাবল-কাউন্টিং প্রতিরোধ ও Firestore Rules সারসংক্ষেপ

### ৩.১ Manual income double count নয়

Manual `incomes` collection-এ POS sales বা chamber fees রাখতে হবে না:

- POS বিক্রয় ইতিমধ্যে `sales` ডকুমেন্টে এবং ledger-derived `বিক্রয়` line-এ আছে।
- Due collection `payments` দিয়ে sales-এর অঙ্ক পৃথকভাবে cash collection হিসাবে দেখা হয়; original sale পুনরায় manual income হিসেবে লেখা যাবে না।
- Chamber fee POS handoff হলে `sales`-এর `isService: true` service line হিসাবে হিসাব হবে।
- Chamber fee POS handoff না হলেও chamber visit-এ `fee` আছে; ledger/manual income-তে একই ফি পুনরায় লিখা যাবে না।
- Manual incomes শুধুই rent/subsidy/advertising refund ইত্যাদি সত্যিকারের আলাদা/non-operational বা miscellaneous collection-এর জন্য।

### ৩.২ Permission helpers

- `isSignedIn()` শুধু authenticated request।
- `isOwnerUid(uid)` owner UID পাথের UID-এর সমান কি না।
- `isActiveStaffWithRole(ownerUid, allowedRoles)` owner tenant-এর active staff roster থেকে role দেখে।
- `isTenantMember(uid)` owner বা active manager/cashier read access দেয়।
- `canWrite(uid, allowedStaffRoles)` owner বা অনুমোদিত active staff role + tenant owner-এর app access দিয়ে write দেয়।
- `hasAppAccess(uid)` owner trial বা approved subscription; expired/revoked tenant writes বন্ধ করে।
- Read operations subscription expiry নিয়ে কখনো tenant read বন্ধ করে না; write-এ app access প্রয়োগ হয়।
- Chamber update ব্যবহার করে `diff(resource.data).unchangedKeys()` ও `affectedKeys().hasOnly(...)` immutable fields এবং manager-এর editable fields সীমাবদ্ধ করে।
- Customer ও supplier cashier updates শুধুমাত্র নির্দিষ্ট balance fields-এর affected-key list অনুমোদন করে।
- Sales, purchase, return update স্পষ্টভাবে denied।

### ৩.৩ Config permission

`users/{uid}/config/chamberPermissions`:

- Read: tenant member
- Create/update/delete: owner + active app access
- Field: `managerCanEditFee` boolean

এটি tenant-wide manager fee-edit flag। Per-staff permission model চালু নেই।

## ৪. ফায়ারস্টোর কল এড়িয়ে ইন-মেমোরি বিশ্লেষণের ভিত্তি

### ৪.১ Boot-time APP_STATE cache

`apiGetCompleteData()` bootstrap-এর পরে নিচের collection/mirror zero-extra-read analysis-এর জন্য APP_STATE-তে থাকে:

- `medicines`
- `customers`
- `suppliers`
- `inventory`
- `sales`
- `purchases`
- `returns`
- `expenses`
- `incomes`
- `payments`
- `supplierPayments`
- `openingEntries`

Pending `pendingSales`, `pendingPurchases`, `pendingReturns` আলাদা transient queue mirror। Chamber visit সম্পূর্ণ cache নয়; এটি on-demand list/phone query হিসাবে আসে।

### ৪.২ Dashboard ও analytics-এর বর্তমান ব্যবহার

`dashboard.js` existing sales, expenses, purchases, returns, payments, supplierPayments, customers এবং inventory থেকে daily P&L/cash flow/receivable/stock metrics হিসাব করে।

`analytics.js` existing sales range/filter থেকে revenue, COGS, discount, top medicine, category, customer এবং daily trend হিসাব করে। Older/fiscal history merge করলে query-এর পর নতুন ডেটা APP_STATE-তে আসে।

### ৪.৩ Priority 4—কোন field priority-তে ব্যবহারের সুযোগ

Priority 4 analytics foundation হিসেবে নিচের fields ইতিমধ্যে APP_STATE cache/Firestore data-তে আছে:

- **Sales**
  - `grossDiscountPct`, `type`, `cashPaid`, `due`
  - Line: `discountAmt`, `discountSource`, `purchasePrice`, `consumedBatches`
  - `isService`, `serviceDomain`, `serviceCategory`, `visitId`
- **Purchases**
  - `grossDiscountPct`, `paymentType`, `supplierName`
  - Line: `purchasePrice`, `mrp`, `sellPrice`, `expiryDate`, `batchId`, `reorderLevel`, discount fields
- **Returns**
  - `returnType`, `refId`, `partyId`, `refundMethod`, `reason`, `cost`, `noInvoice`, `genericDiscountPct`
- **Inventory**
  - `totalStock`, `costValue`, `mrpValue`, `nearestExpiry`, `status`
  - Batch: `batchId`, `expiry`, `stock`, `cost`, `mrp`, `sell`
- **Customers**
  - `due`, `totalPaid`, `phone`, `address`
- **Expenses**
  - `date`, `category`, `description`, `amount`, `createdByUid`, `updatedAt`
- **Manual incomes**
  - `date`, `category`, `description`, `amount`, `createdByUid`, `createdAt`, `updatedAt`
- **Chamber visits**
  - Not boot-cached. On-demand analytics ভিত্তি হবে `serviceDomain`, `category`, `fee`, `followUpDate`, `date`, `age`

এগুলো extra Firestore reads না করে existing cache থেকে dashboard/accounting insights তৈরি করতে পারে, তবে chamber analytics extra collection query/explicit loader ছাড়া boot-time cache থেকে নেওয়া যাবে না।

## ৫. v60–v67 পরিবর্তনের সারাংশ

- **স্টক হেলথ, এক্সপায়ারি ও ভেলোসিটি রি-অর্ডার (`v60`–`v64`):** Dead/Slow stock ও expiry filter, velocity-ভিত্তিক reorder quantity এবং Dashboard/Analytics-এর প্রাথমিক layout পরিমার্জন।
- **পিরিয়ড নেট P&L, কাস্টমার FIFO এজিং, সাপ্লায়ার সামারি ও এক্সপোর্ট (`v65`):** Net revenue, net COGS, gross profit, manual income, operating expense ও supplier write-off সমন্বয়ে period net P&L; `0–30`, `31–60`, `61–90` ও `90+` দিনের FIFO aging; supplier payable/purchase/return summary; এবং reusable CSV ও print export।
- **স্মার্ট ড্যাশবোর্ড/অ্যানালাইসিস ভিউ, ট্যাব আইসোলেশন ও কাস্টমার র‍্যাংকিং (`v66`–`v67`):** একীভূত toolbar, Executive Summary, mobile stock card, Dashboard ও Analytics tab/section isolation (`dashboard-balance` ও `dashboard-stock` পৃথক ID এবং `hidden` toggle), বিস্তারিত due tracking (বাকি invoice সংখ্যা, সর্বশেষ payment ও পুরনো বকেয়ার বয়স), এবং in-memory positive/negative ranking, VIP ও risk/blacklist watch। এসব পরিবর্তনে অতিরিক্ত Firestore read নেই; POS/FEFO/write boundary অপরিবর্তিত।

## ৬. v69 পরিবর্তনের সারাংশ

- **POS FEFO ও রিটার্ন সুরক্ষা:** বিক্রির তারিখের আগে মেয়াদ শেষ হওয়া batch থেকে stock আর deduct হয় না; customer return-এ service line বাদ, transaction-এ invoice/আগের return quantity ও বর্তমান due যাচাই, এবং supplier return-এ অপর্যাপ্ত batch stock reject হয়। Return submit-এ যাচাইয়ের জন্য মূল invoice ও সংশ্লিষ্ট return records পড়া হয়; report/tab render-এ নতুন read যোগ হয়নি।
- **Startup sync ও রিপোর্ট semantics:** offline sync queue চালুর আগে initial `APP_STATE` hydration সম্পন্ন হয়। Analytics-এর from–to P&L/ক্রয় সময়কাল থেকে আলাদা আজকের current due snapshot, FIFO aging-এর ৬০+ ও ৯১+ boundary, unmatched balance-এর snapshot-date attribution, এবং in-memory Risk Watch (persisted blacklist নয়) স্পষ্ট করা হয়েছে।
- **Release metadata:** `APP_CONFIG.version`, changelog ও Service Worker cache `v69`-এ bump করা হয়েছে।
