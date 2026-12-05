# 🧭 Complete App Navigation, Buttons, Logic & Function Guide

This manual documents **every portal, tab, button, conditional rule, and underlying function** in the Restaurant OS (`My_Restaurants`) application so your entire team understands exactly how each screen connects from **Table QR scan → Order → Approval/Payment → Kitchen → Serving → Billing → Cloud Sync**.

---

## 1. Master Order Lifecycle Flowchart (All 3 Modes)

```mermaid
flowchart TD
    classDef master fill:#a21caf,stroke:#e879f9,color:#ffffff,stroke-width:2px
    classDef setup fill:#6d28d9,stroke:#a78bfa,color:#ffffff,stroke-width:2px
    classDef customer fill:#4f46e5,stroke:#818cf8,color:#ffffff,stroke-width:2px
    classDef locked fill:#e11d48,stroke:#fb7185,color:#ffffff,stroke-width:2px
    classDef decision fill:#1e293b,stroke:#94a3b8,color:#f8fafc,stroke-width:2px
    classDef prepaid fill:#d97706,stroke:#fbbf24,color:#ffffff,stroke-width:2px
    classDef approval fill:#0284c7,stroke:#38bdf8,color:#ffffff,stroke-width:2px
    classDef postpaid fill:#059669,stroke:#34d399,color:#ffffff,stroke-width:2px
    classDef chef fill:#ea580c,stroke:#fb923c,color:#ffffff,stroke-width:2px
    classDef waiter fill:#7c3aed,stroke:#a78bfa,color:#ffffff,stroke-width:2px
    classDef done fill:#0d9488,stroke:#2dd4bf,color:#ffffff,stroke-width:2px
    classDef whatsapp fill:#16a34a,stroke:#4ade80,color:#ffffff,stroke-width:3px

    M0["🚚 Master App: Tadka Truck"]:::master --> M1["🏢 Super Admin: Create Sub-Restaurants (Bharat Dhaba, Rest #3..#N)"]:::master
    M1 --> S_ADMIN["⚙️ Each Restaurant Own Setup: Tables Active/Inactive · Menu Active/Out/Delete · Billing Mode & UPI"]:::setup
    S_ADMIN --> A["📱 Customer Scans That Restaurant's Table QR (?w=slug&s=sheet&t=table)"]:::customer
    A --> B{"Table Active?"}:::decision
    B -- "No" --> B1["🔒 Table Locked - Order Blocked"]:::locked
    B -- "Yes" --> C["🍽️ Menu Tab (Active Dishes Only) -> Place Order"]:::customer
    C -.-> WA1(["🟢📲 WhatsApp -> Customer: Order Confirmed + Pay Link"]):::whatsapp
    C --> E{"Restaurant Billing Model?"}:::decision

    E -- "Prepaid" --> P1["⚡ Pending Payment - UPI QR Shown"]:::prepaid
    P1 --> P2["🚫 Hidden from Chef KDS"]:::locked
    P1 --> P3["💳 Waiter Verifies Payment"]:::prepaid
    P3 -.-> WA2(["🟢📲 WhatsApp -> Customer: Payment Verified & Cooking"]):::whatsapp
    P3 --> K1["👨‍🍳 Chef KDS: NEW"]:::chef

    E -- "Postpaid + Waiter Approval" --> W1["🛎️ Waiting for Waiter Approval"]:::approval
    W1 --> W2["🚫 Hidden from Chef KDS"]:::locked
    W1 --> W3["✅ Waiter Approvals Tab"]:::approval
    W3 -- "Approve" --> K1
    W3 -- "Reject" --> W4["❌ Order Cancelled"]:::locked

    E -- "Postpaid Standard" --> S0["🍽️ Direct to Kitchen"]:::postpaid
    S0 --> K1

    K1 --> K2["🔥 Start Cooking"]:::chef
    K2 --> K3["✅ Mark Ready"]:::chef
    K3 --> S1["🛎️ Waiter: Mark Delivered"]:::waiter
    S1 --> BL["💳 Bill Tab: GST + Split + Pay"]:::waiter
    BL -.-> WA3(["🟢📲 WhatsApp -> Customer: Itemized GST Bill + Pay Link"]):::whatsapp
    BL --> DONE["🎉 Paid + Loyalty Stars + Scratch Card"]:::done
    DONE -.-> WA4(["🟢📲 WhatsApp -> Customer: Paid Tax Receipt"]):::whatsapp
```

---

## 2. Global Navigation, Workspace Routing & Login

| UI Element / Feature | Where It Appears | Exact Logic & Behavior | Code Function / File |
|---|---|---|---|
| **Workspace URL Params** | Browser URL (`?w=...&s=...&t=...`) | Resolves isolated restaurant workspace (`bhart-dhab`, `tadka-truck`, etc.), Google Sheet ID (`s`), and Table QR token (`t`). Loads tenant config from `restaurants.json` and pulls live data from that restaurant's Google Sheet. | `getActiveWorkspaceSlug()`, `bootstrapTenantConfig()` in [`TadkaContext.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/context/TadkaContext.tsx) |
| **Login / Logout Button** | Top `LoginBar` | Opens mobile OTP login modal (`LoginScreen`). If logged-in mobile matches a registered staff member (Waiter, Chef, Manager, Admin, Reception) or Super Admin (`+919800000001`), unlocks their portals automatically. | `logoutOrOpenLogin()`, `sendOtp()`, `verifyOtp()` in [`SharedWidgets.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/SharedWidgets.tsx) |
| **Role Switcher Bar (`RoleBar`)** | Below `LoginBar` (staff only) | Switches active view between authorized portals: `Customer ('c')`, `Chef ('k')`, `Waiter ('w')`, `Owner/Manager ('o')`, `Admin ('a')`, `Super Admin ('sa')`. | `setRole()`, `portals()` in [`TadkaContext.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/context/TadkaContext.tsx) |
| **Manual Counter Banner** | Top of Customer App | Appears when `cmode === 'manual'` and `S.sess.pend === true`. Prompts guest to get a counter slip number from staff before delivery/billing unlocks. | `PendingCounterBanner` in [`SharedWidgets.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/SharedWidgets.tsx) |
| **Bill Ready Banner** | Top of Customer App | Appears when Waiter taps *Push final bill to customer* (`billSrc === 'waiter'`). Direct 1-tap shortcut to the **Bill** tab. | `BillReadyBanner` in [`SharedWidgets.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/SharedWidgets.tsx) |
| **Bottom Navigation Bar** | Bottom of Customer App | 4 tabs: `🍽️ Menu`, `🧾 Order`, `🎁 Rewards`, `💳 Bill`. Shows live cart badge count on Menu/Order. | `TadkaShell` in [`TadkaShell.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/TadkaShell.tsx) |

---

## 3. Portal 1: Customer Portal (`role = 'c'`)

Located in [`CustomerPortal.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/CustomerPortal.tsx).

### 3A. 🍽️ Menu Tab (`MenuTabView`)
| Button / Control | What It Does & Conditional Logic | Underlying Function |
|---|---|---|
| **Language Switcher Pills** | Switches dish names between English, Hindi, Gujarati, or custom Admin-configured languages. | `setLang(code)` |
| **Search Bar** | Filters menu items in real time by dish name or description. | Local `searchQuery` state |
| **Dietary Filter Chips (`Veg`, `Jain`, custom)** | Filters menu to matching dietary tags (`v === 1`, `jain === true`, or custom `dietaryTags`). | `toggleVeg()`, `updateState({ jainOnly })` |
| **Category Tabs** | Filters dishes by category (`Rolls`, `Burgers`, `Mains`, `Drinks`, etc.). | Local `activeCat` state |
| **`ADD +` / `+` / `−` Buttons** | Adds or removes dishes in `S.draft` (temporary cart before placing order). Disabled if dish is marked `Out of Stock` by Chef/Admin. | `changeDraftQty(dishId, delta)` |
| **Table Locked Notice** | If `currentTable.active === false`, blocks ordering and displays `🔒 Table X is Currently Inactive`. | `isTableInactive` check |
| **Floating Bottom Bar → `Place Order`** | Submits `S.draft` as a new `OrderRound`:<br>• **Prepaid Mode:** Sets `paymentPending: true`, logs `Pending Payment`, redirects to **Order** tab with UPI QR & payment buttons.<br>• **Postpaid + Waiter Approval ON:** Sets `waiterApprovalPending: true`, logs `Pending Waiter Approval`, redirects to **Order** tab showing `🛎️ WAITING FOR WAITER APPROVAL`.<br>• **Postpaid Standard:** Logs `Received`, sends directly to Chef KDS, redirects to **Order** tab.<br>• Also fires background WhatsApp order confirmation if mobile is captured. | `placeOrder(optionalMob, waConsent)` |

### 3B. 🧾 Order Tab (`OrderTabView`)
| Button / Control | What It Does & Conditional Logic | Underlying Function |
|---|---|---|
| **Counter Number Badge** | Shows active visit Counter # (e.g. `C12`). All rounds placed during the visit club under this single Counter #. | `S.sess.no` |
| **Enter Counter Number Card** | Shown only in `Manual Counter Mode` when counter # is still pending. Lets customer type the slip number given by staff. | `setNo(num)` |
| **Order Round Status Card** | For each round (`Order 1`, `Order 2`...):<br>• If `paymentPending === true`: Shows amber **`⏳ PENDING PAYMENT`** badge + *"Complete payment above so chef can start cooking."*<br>• If `waiterApprovalPending === true`: Shows blue **`🛎️ WAITING FOR WAITER APPROVAL`** badge + *"Waiting for your waiter to confirm — once approved, the chef will start cooking right away."*<br>• Once approved/paid: Shows 4-step live tracker (`Received → Cooking → Ready → Delivered`). | Reconciles live via `pullFromGoogleSheets()` |
| **Prepaid Payment Card** *(Prepaid Mode only, while `paymentPending`)* | Displays Merchant UPI QR Code, `Copy UPI ID`, `View QR`, `Open Google Pay`, `PhonePe`, `Paytm`, `Other UPI`, optional 12-digit UTR input, and **`✅ I Have Paid — Notify Counter`** button (alerts Waiter/Owner with sound chime). | `buildUpiUri()`, `buildGPayIntentUri()`, `reportCustomerPrepaidPayment(utr)` |
| **Dine-in Bill & UPI Pay Card** *(Postpaid Mode)* | Displays current unpaid total (including items still cooking with an under-prep notice), QR Code, and UPI pay buttons for instant self-checkout. | `buildUpiUri()`, `doPay()` |
| **Group Ordering (`Invite Tablemate`)** | Enter a friend's mobile number to link them to your Counter # so their orders merge into one shared table bill. | `inviteMemberToSession(mob)`, `removeInvitedMember(mob)` |
| **Track Any Counter Card** | Lets a guest enter any Counter # (e.g. `C5`) to check live kitchen progress. | `trackCounter(no)` |
| **`+ Order More Dishes`** | Jumps back to **Menu** tab to add another round to the same open session. | `setTab('menu')` |

### 3C. 🎁 Rewards Tab (`RewardsTabView`)
| Button / Control | What It Does & Conditional Logic | Underlying Function |
|---|---|---|
| **Loyalty Stars Strip** | Tracks earned stars vs. target (e.g., `2 / 5 ⭐`) toward a free reward item. | `StarsStrip` |
| **Share Moment / Reel / Google Review Card** | Guest submits proof of Instagram Reel/Story, WhatsApp Status, or Google Review via: `📸 1-Tap Screenshot Upload`, `@handle / link`, or `⚡ Verify at Counter`. Sends to Owner/Admin **Reward Approvals** queue. | `submitSocialProof({ kind, platform, proofUrl, note })` |
| **Scratch Card** | Unlocks after bill payment; lets guest scratch to reveal bonus points/coupons. | `RewardsTabView` local scratch state |

### 3D. 💳 Bill Tab (`BillTabView`)
| Button / Control | What It Does & Conditional Logic | Underlying Function |
|---|---|---|
| **Itemized Bill & GST Breakdown** | Lists every ordered dish across all rounds, subtotal, applied discounts (Coupon / Reel / Review), CGST + SGST (bill-level or item-level), and Grand Total. | `sub()`, `disc()`, `gst()`, `total()` |
| **Apply Coupon / Referral Code** | Validates against Admin-configured coupon/referral rules and deducts discount immediately. | `updateState({ appliedCoupon })` |
| **Split Bill (`1 / 2 / 3 / 4+` people)** | Divides Grand Total equally and recalculates per-person UPI QR & payment amount. | `updateState({ split })` |
| **Payment Method Selector** | Choose `UPI`, `Card`, `Net banking`, or `Cash at counter`. | `updateState({ pm })` |
| **UPI QR + Pay Buttons / `Mark Paid`** | Displays exact payable UPI QR + GPay/PhonePe/Paytm buttons (locked if table is inactive). Completing payment sets `paid: true`, awards stars, and unlocks receipt. | `doPay(method, 'app')` |
| **Send Bill on WhatsApp / Download PDF Receipt** | Sends itemized receipt via WhatsApp (direct connector or `wa.me` link) or triggers printable PDF tax invoice. | `sendBill(mob)`, `window.print()` |
| **`Start New Order`** | Resets completed paid session so the guest can start a fresh visit. | `startNewOrder()` |

---

## 4. Portal 2: Waiter Portal (`role = 'w'`)

Located in [`StaffPortals.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/StaffPortals.tsx#L299). Auto-polls Google Sheets every **8 seconds**.

### Top Waiter Tabs
| Tab Button | Badge / Visibility | What It Shows & Every Action Inside |
|---|---|---|
| **🛎️ Ready to serve** (`wtab = 'serve'`) | Shows count of orders with `st === 3` (Ready). | • **Ready Orders List:** Shows Counter #, Table #, dishes ready at pass. Button **`Mark delivered`** updates `st = 4` and syncs to Sheets.<br>• **Manual Counter Assignment:** If a table needs a counter #, shows **`Assign next number`** (`assignNo()`) or manual input (`setNo()`).<br>• **Active Tables & Lock/Unlock Control:** Toggle any table Active 🟢 / Inactive 🔒 (`toggleTableActive(tableId)`).<br>• **Open Counters Manager:** Tap any active counter to edit item quantities (`+` / `−` via `updateOrderItemQty`), mark **`🔥 Rush`** (`toggleSheetOrderRush`), change table number (`updateWorkspaceTable`), **`🧾 Push final bill to customer`** (`pushWaiter()`), or **Tag Offline Payment** (`💵 Cash` / `💳 Card machine` / `📱 UPI at counter` via `doPay(m, 'owner')`). |
| **✅ Approvals** (`wtab = 'approvals'`) | Visible when **Postpaid Waiter Approval Mode** is ON or when pending approvals exist. Shows amber count badge + top alert banner. | • Lists all customer Postpaid orders with `waiterApprovalPending === true` (Table #, Counter #, Customer Mobile, Time, Items, Subtotal).<br>• **`✅ Approve & Send to Chef`** → calls `approveWaiterOrder(id)`: clears `waiterApprovalPending`, sets status to `Received`, syncs to Sheets, immediately releases order to **Chef KDS**.<br>• **`❌ Reject`** → calls `rejectWaiterOrder(id)`: cancels order (`st = 5`) and removes it from queue. |
| **💳 Prepaid Orders** (`wtab = 'prepaid'`) | Shows red count badge when `paymentPending` orders exist + plays payment chime when a customer taps *I Have Paid*. | • Renders `PendingPrepaidOrdersQueue`: search by Counter # / Table # / Mobile / UTR.<br>• **`✅ Verify & Release to Chef`** → calls `confirmPrepaidOrder(id, method)`: marks `PAID`, clears `paymentPending`, releases order to **Chef KDS**, and sends WhatsApp confirmation.<br>• **Split Bank Recon View:** Side-by-side live bank/webhook credit feed vs. pending prepaid bills for 1-click matching. |
| **📝 Book order** (`wtab = 'book'`) | Always visible. | • Table-side ordering by Waiter: pick Table #, enter Customer Mobile (optional, for WhatsApp bill & stars), pick existing Counter # or auto-create, add dishes (`changeWaiterDraftQty`), and tap **`Send to kitchen`** (`bookWaiter()`).<br>• *Note:* Waiter-booked Postpaid orders **skip Waiter Approval** and go straight to Chef KDS! |

---

## 5. Portal 3: Chef / Kitchen Portal (`role = 'k'`)

Located in `ChefPortalView` in [`StaffPortals.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/StaffPortals.tsx#L61). Auto-polls Google Sheets every **8 seconds**.

| UI Element / Button | Logic & Behavior | Underlying Function |
|---|---|---|
| **Visibility Gate (Automatic)** | **Strictly hides** any order where `paymentPending === true` (unpaid Prepaid) OR `waiterApprovalPending === true` (unapproved Postpaid). Only approved/confirmed orders with `st = 1` or `st = 2` appear in the active cooking queue. | `combinedQueue` filter in `ChefPortalView` |
| **Priority Tags** | Displays `🟢 PREPAID`, `🔥 RUSH`, and `⭐ VIP` badges; sorts Rush/VIP orders to the top. | Order metadata flags |
| **`🔥 Start cooking`** | Shown when `st === 1` (NEW). Transitions order to `st = 2` (COOKING), records `cookingTime`, updates Customer Order tab & Google Sheets immediately. | `updateSheetOrderStatus(id, 2)` / `advanceOrderStatus` |
| **`✅ Mark ready`** | Shown when `st === 2` (COOKING). Transitions order to `st = 3` (READY), records `readyTime`, removes from Chef queue, and notifies Waiter under **🛎️ Ready to serve**. | `updateSheetOrderStatus(id, 3)` / `advanceOrderStatus` |
| **📦 Dish Stock Control (`In stock` / `Out`)** | Bottom list of all menu dishes. Tapping toggles `dish.available` and syncs immediately so sold-out dishes are greyed out on all customer phones. | `toggleDishStock(dishId)` |

---

## 6. Portal 4: Owner / Manager Portal (`role = 'o'`)

Located in `OwnerPortalView` in [`StaffPortals.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/StaffPortals.tsx#L3338).

| Collapsible Section | Buttons & Logic | Underlying Function |
|---|---|---|
| **Expand All / Collapse All** | Opens or closes all Owner sections in 1 click. | `setAllSections(true/false)` |
| **📘 Owner Guide & 📱 Customer Guide** | Expandable SOP documentation + 1-click Copy Customer Guide for WhatsApp. | `CustomerGuideNotesContent` |
| **⚡ Restaurant Billing Model** | Switch between **`🍽️ Postpaid`** and **`⚡ Prepaid`**. When Postpaid is active, shows the **`🛎️ Waiter Approval Mode (Postpaid)`** checkbox. Immediately saves & syncs to Google Sheets. | `saveGoogleConfig()`, `syncToGoogleSheets()` |
| **⚡ Live Bank Auto-Reconciliation & Queue** | Opens `PendingPrepaidOrdersQueue` with live webhook inflow matching against pending bills. | `confirmPrepaidOrder()` |
| **💳 Live & Pending Bills** | Filterable table of today's orders (by date, counter, table, mobile) + quick offline payment tagging. | `LiveAndPendingBillsCard` |
| **🎟️ Counter Numbers Mode** | Switch between **`Auto (C1, C2...)`** (resets daily 4:00 AM) and **`Manual`** (handwritten slip numbers). | `setMode('auto' | 'manual')` |
| **🧾 Bill for Open Session** | Inspect current open table bill, push bill to customer, or cancel/tag offline payment. | `BillForOpenSessionCard` |
| **🎬 Reward Approvals** | Review customer Instagram/WhatsApp/Google Review proof submissions; tap **`Approve (Coupon / +1 Star / Discount)`** or **`Reject`**. | `decideSocialProof(id, decision, rewardType)` |
| **🎁 Rewards, Discounts, Coupons & Stars Master** | Configure minimum bill for star, stars required for free reward, coupon codes, referral codes, and social/review discount %. | `RewardRulesMasterContent` |
| **🏆 Best Sellers & 📈 Growth This Week** | Live analytics of top-ordered dishes, revenue, repeat customers, and social shares. | Computed from `sheetOrdersToday` & `dailyOrderHistory` |
| **📲 Send WhatsApp Offer** | Broadcast or send 1-tap promotional WhatsApp offers to captured customer phone numbers. | `sendDirectWhatsAppMessage()` / `wa.me` |

---

## 7. Portal 5: Admin Portal (`role = 'a'`)

Located in `AdminPortalView` in [`StaffPortals.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/StaffPortals.tsx#L6563). Includes a **live Settings Search Bar** at the top to filter sections instantly.

| Collapsible Section | Buttons & Logic | Underlying Function |
|---|---|---|
| **📘 Admin Guide & 📱 Customer Guide** | Complete configuration & customer flow documentation. | Guide Notes |
| **👥 Team & 🔑 Give Access** | Add staff (`Name` + `Mobile` + `Role`: Waiter / Chef / Manager / Reception / Admin), toggle Active/Inactive, toggle Manager access, or delete staff. | `addStaff()`, `toggleStaffActive()`, `toggleManagerAccess()` |
| **💬 WhatsApp Messaging & Linked Device Gateway** | Configure standalone Baileys WhatsApp Connector URL (`http://localhost:5050`), scan QR to link WhatsApp Business number, toggle automatic background dispatch, and test send. | `WhatsAppGatewaySettingsSection` |
| **📝 WhatsApp Message Templates & Stage Builder** | Customize automated WhatsApp messages for every stage (Order Placed, Prepaid Payment Link, Order Ready, Final Bill, Promotional Offer) with bold/italic/payment-link helpers and reset-to-default. | `WhatsAppTemplatesManagerSection` |
| **🏪 Restaurant / Brand Profile** | Set **App Theme (`Style 1`–`Style 6`)**, Restaurant Name, Tagline, custom **Menu Languages**, and **Dietary Filters** (add/edit/toggle). | `saveGoogleConfig()`, `syncToGoogleSheets()` |
| **💳 QR Codes, UPI & Payments Hub** | 3 sub-tabs:<br>1. **QR & UPI Setup:** Toggle **Postpaid vs Prepaid**, check **🛎️ Enable Waiter Approval Mode (Postpaid)**, set Business UPI ID & Payee Name, upload custom physical Standee QR photo, preview live Test QR + 1-Tap Test Link, and tap **`💾 Save & Sync Billing Model & UPI ID`**.<br>2. **Live Bank Recon:** Prepaid order verification & bank inflow matching.<br>3. **Webhook & Soundbox:** Webhook endpoint info & SMS-to-Webhook setup. | `saveGoogleConfig()`, `syncToGoogleSheets()` |
| **🧾 GST & GSTIN Master** | Toggle GST ON/OFF, set default GST % (e.g., 5%), choose `Bottom of Bill` vs `Item-wise GST`, and enter 15-digit GSTIN. | `saveGoogleConfig()`, `syncToGoogleSheets()` |
| **🎁 Rewards, Discounts, Coupons & Stars Master** | Full loyalty & promo rules editor. | `RewardRulesMasterContent` |
| **🍽️ Menu Admin** | Add new dish, edit name/translations/category/price/emoji/photo/dietary tags/item GST %, quick `−₹10` / `+₹10` price buttons, stock toggle, and delete dish. | `saveMenuDish()`, `deleteMenuDish()`, `toggleDishStock()` |
| **📱 Tables & QR Code Generator** | Add/edit/remove tables, toggle table Active/Locked, regenerate unique QR token, select table for preview, and print/download Table QR posters. | `addTable()`, `updateTable()`, `removeTable()`, `toggleTableActive()`, `regenerateTableQr()` |
| **📣 Social Media & Google Review Links** | Configure Google Review URL, Instagram handle, Facebook Page, and Reel hashtag/mention tag. | `saveGoogleConfig()`, `syncToGoogleSheets()` |
| **☁️ Google Sheet & Drive Storage Setup** | Configure Apps Script Web App URL, Spreadsheet ID, Drive Folder ID, **`⬆️ Push Sync Now`**, **`⬇️ Pull Sync Now`**, and copy Apps Script template. | `GoogleStorageAdminCard`, `syncToGoogleSheets()`, `pullFromGoogleSheets()` |

---

## 8. Portal 6: Super Admin Portal (`role = 'sa'`)

Located in `SuperAdminPortalView` in [`StaffPortals.tsx`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/src/components/StaffPortals.tsx#L3770). Unlocked for Super Admin mobile (`+919800000001`) or PIN.

| Collapsible Section | Buttons & Logic | Underlying Function |
|---|---|---|
| **📋 Pending Tasks & Integrations Roadmap** | Displays pending third-party integrations (GPay Merchant Console, Android SMS-to-Webhook, Soundbox, WhatsApp Cloud API, Permanent UPI PG options). | Mirrors [`docs/pending_features_and_integrations.md`](file:///c:/Users/Pradeep.Parmar/OneDrive%20-%20insidemedia.net/personal/My%20Website/My_Restaurants/docs/pending_features_and_integrations.md) |
| **🏪 All Restaurant Clients** | Lists every provisioned tenant workspace (e.g., `tadka-truck`, `bhart-dhab`) with direct 1-click launch links, Edit, and Remove buttons. | `updateWorkspaceRecord()`, `removeWorkspaceRecord()` |
| **➕ Add New Restaurant Client** | Creates a new isolated multi-tenant workspace with its own slug (`?w=...`), Google Sheet ID, Drive Folder, Owner Mobile, and App Style. | `createAndProvisionWorkspace()` |
| **📦 Download Standalone App ZIP** | Generates a single-restaurant buyer handover bundle. | Standalone ZIP exporter |
| **🔐 Check Mobile Login Access** | Diagnostic tool to enter any mobile number and check which portals/roles it unlocks. | `checkLogin(mob)` |
| **🔄 Reset Demo Data** | Clears local demo orders/state back to clean defaults. | `resetDemoState()` |

---

## 9. Quick-Reference State & Google Sheets Sync Matrix

| Order State / Flag | Meaning | Customer Sees | Waiter Sees | Chef Sees | Google Sheet (`Orders` → `Kitchen_Status`) |
|---|---|---|---|---|---|
| `paymentPending: true` | Prepaid order placed, not yet verified paid | `⏳ PENDING PAYMENT` + QR/UPI Links | Listed in **💳 Prepaid Orders** | **Hidden** | `Pending Payment` |
| `waiterApprovalPending: true` | Postpaid order placed with Waiter Approval Mode ON | `🛎️ WAITING FOR WAITER APPROVAL` | Listed in **✅ Approvals** | **Hidden** | `Pending Waiter Approval` |
| `st: 1` (no pending flags) | Confirmed / Approved order sent to kitchen | Step 1: **Received** | Visible in Open Counters | **NEW** (`Start cooking`) | `Received` |
| `st: 2` | Chef tapped Start cooking | Step 2: **Cooking** | Visible in Open Counters | **COOKING** (`Mark ready`) | `Cooking` |
| `st: 3` | Chef tapped Mark ready | Step 3: **Ready** | **🛎️ Ready to serve** (`Mark delivered`) | Removed from active queue | `Ready` |
| `st: 4` | Waiter tapped Mark delivered | Step 4: **Delivered** | Ready for Billing / Push Bill | Completed | `Delivered` |
| `st: 5` | Cancelled or Rejected by Waiter | Cancelled | Removed from active queues | Hidden | `Cancelled` |
