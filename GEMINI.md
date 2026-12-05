# My_Restaurants (Restaurant OS) — Workspace Architecture & Guardrails

## 1. Multi-Tenant SaaS Architecture (Zero Hardcoding Rule)
- **Level 0 (Master Platform & Super Admin):** `Tadka Truck` (`tadka-truck`) is the default master workspace hosting the **Super Admin Portal** (`createAndProvisionWorkspace`), which creates unlimited isolated sub-restaurants (`?w=<slug>&s=<sheetId>`, e.g., `bhart-dhab`, `restaurant-3`, ..., `restaurant-N`) registered in `workspaces_registry_json` / `public/config/restaurants.json`.
- **Level 1 (Per-Restaurant Independent Setup):** Every sub-restaurant independently controls its own Google Sheet, Tables (`Active 🟢 / Inactive 🔒` + per-table QR tokens), Menu (`Add / Edit / Delete / In Stock / Out of Stock`), Staff access, GST %, Theme (`style1`–`style6`), Billing Model, and UPI QR.
- **Strict Multi-Tenant Guardrail:** NEVER hardcode any specific sub-restaurant name (e.g., `Bharat Dhaba` / `Bhart Dhab`) or UPI ID (e.g., `info.exoticaholidays@oksbi`) as global fallbacks in shared utilities (`src/lib/helpers.ts`, `src/lib/whatsappTemplates.ts`, or shared portal components). Always resolve dynamically from `S.googleConfig`, `restaurants.json`, or `workspaces_registry_json`.

## 2. Master Order Flow (Level 2 — Identical Per Restaurant)
1. **Entry & Table Check:** Customer scans Table QR (`?w=<slug>&s=<sheetId>&t=<token>`). If `table.active === false`, ordering & payment QR are blocked (`🔒 Table Locked`).
2. **Menu & Order Placement (`placeOrder`):** Customer picks in-stock dishes and places an order.
3. **Billing & Approval Mode Gate (`S.googleConfig.billingModel` & `postpaidWaiterApproval`):**
   - **Prepaid Mode (`billingModel === 'prepaid'`):** Sets `paymentPending: true` (`Kitchen_Status: Pending Payment`). **Hidden from Chef KDS** until Waiter/Owner confirms payment via `confirmPrepaidOrder()`.
   - **Postpaid + Waiter Approval Mode (`postpaidWaiterApproval === true`):** Sets `waiterApprovalPending: true` (`Kitchen_Status: Pending Waiter Approval`). Customer sees `🛎️ WAITING FOR WAITER APPROVAL`; Waiter sees it under **✅ Approvals**; **Hidden from Chef KDS** until Waiter clicks `approveWaiterOrder()` (or cancels via `rejectWaiterOrder()`). Waiter-booked orders (`bookWaiter`) skip approval and go straight to Chef.
   - **Postpaid Standard (`postpaidWaiterApproval === false`):** Goes straight to Chef KDS (`st = 1`, `Received`).
4. **Kitchen → Delivery → Billing:** Chef (`st: 1 NEW → 2 COOKING → 3 READY`) → Waiter (`st: 4 DELIVERED`, `pushWaiter()`) → Customer Bill Tab / Offline Tag (`doPay()`) → Paid + Loyalty Stars + Scratch Card.

## 3. Customer WhatsApp Communication Touchpoints
Automatic WhatsApp messages (`sendDirectWhatsAppMessage`) currently deliver at **4 stages**:
1. **Order Placed (`placeOrder`):** Order Confirmation (+ UPI Payment Link if Prepaid).
2. **Prepaid Payment Verified (`confirmPrepaidOrder`):** Payment Verified & Sent to Chef.
3. **Final Bill Sent (`sendBill`):** Itemized GST Bill + UPI Payment Link.
4. **Payment Completed (`doPay`):** Paid Tax Receipt.

## 4. UPI Payment & NPCI Guardrails
- Consumer handles (`@okaxis`, `@oksbi`, `@okicici`, `@okhdfcbank`) are classified as P2P by NPCI; true GPay Business merchant handles end in `@okbiz*`.
- Google Pay blocks unsigned browser deep links (`upi://` / `tez://`) with the generic *"exceeded bank limit"* error even for ₹1. Do not chase URL parameter tweaks for unsigned links; permanent 1-tap fixes require a certified Payment Gateway (Razorpay / Cashfree / PhonePe PG) or QR/Gallery scan (see `docs/pending_features_and_integrations.md`).

## 5. Living Documentation References
- Complete Navigation, Buttons & Mermaid Flow: `docs/app_complete_navigation_and_logic_guide.md`
- Interactive Color-Coded HTML Flowchart: `docs/app_order_flow_diagram.html`
- Pending Integrations & UPI Roadmap: `docs/pending_features_and_integrations.md`
