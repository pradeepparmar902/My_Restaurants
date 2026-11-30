# 📋 Tadka Truck / Restaurant OS — Pending Features & Integrations Roadmap

*This living document tracks all pending third-party integrations, pending API approvals, and upcoming platform roadmap items. It is directly viewable in the Super Admin Portal.*

---

## ⏳ 1. Google Pay for Business Merchant Console API (Option A)

* **Status:** `⏳ Under Google Automated Review (24 to 48 hours)`
* **Merchant ID:** `BCR2DN6DWLD3RXC3`
* **Google Payments Profile ID:** `0957-5529-8719`
* **Submitted Business Profile:**
  * Public Name: *f1 / Pradeep Parmar Foods*
  * Category: *Eating Places / Restaurants (MCC 5812 / 5814)*
  * Contact Email: `pradeepparmar902@yahoo.com`
  * Support URL: `https://my-restaurants-zeta.vercel.app`
* **Action Required Once Approved by Google:**
  1. Open [Google Pay & Wallet Console](https://pay.google.com/business/console/in/payment/BCR2DN6DWLD3RXC3).
  2. Click **Integrations** tab in the sidebar.
  3. Click **`+ Add UPI ID`** and enter your UPI ID:
     ```text
     pradeepparmar9022@okaxis
     ```
  4. Under **Webhook / Payment Notifications URL**, enter:
     ```text
     https://my-restaurants-zeta.vercel.app/api/payments/webhook
     ```
  5. Save & Activate. Future Google Pay transactions will auto-ping this webhook and reconcile in real-time.

---

## 📱 2. Free Android SMS-to-Webhook Forwarder (Option B — Instant & Zero Approval)

* **Status:** `📋 Ready for Device Setup (API Endpoint is live)`
* **Why Use Option B:**
  * Zero Google approval needed.
  * Works with any personal or business UPI account (Google Pay, PhonePe, Paytm, BHIM, Axis Bank, HDFC, SBI, ICICI).
  * 100% free and processes bank credit SMS messages within 1-2 seconds.
* **Vercel Webhook Endpoint:**
  ```text
  https://my-restaurants-zeta.vercel.app/api/payments/webhook
  ```
* **Step-by-Step Setup:**
  1. Install any free SMS Forwarder app on the counter Android phone (e.g., *SMS Forwarder*, *MacroDroid*, or *SMS to Webhook*).
  2. Set trigger: Incoming SMS from bank (e.g. `AXISBK`, `HDFCBK`, `SBI`, `PAYTM`, `UPI`, or containing `credited`/`UPI Ref`).
  3. Set action: HTTP `POST` to `https://my-restaurants-zeta.vercel.app/api/payments/webhook`.
  4. Test: Send ₹1 via UPI; verify that the payment appears instantly under **Staff > Orders > Split Recon**.

---

## 🔊 3. Counter Soundbox Hardware & Bluetooth Webhook Bridge

* **Status:** `📋 Ready for Deployment`
* **Guide Reference:** `docs/soundbox_and_auto_reconciliation_guide.md`
* **Options:**
  1. **Paytm / PhonePe / GPay Merchant Soundbox:** Pair via merchant dashboard webhook or notification listener.
  2. **Free In-App Software Audio Chime:** Already built-in on Staff & Kitchen portals (`playPaymentChime()`) when a customer clicks "I Have Paid" or webhook receives an inflow.

---

## 💬 4. WhatsApp Cloud API Official Automated Receipts & Invoices

* **Status:** `📋 Planned Backlog`
* **Features:**
  * Auto-dispatch official PDF tax receipts directly to customer WhatsApp on payment completion.
  * Kitchen status updates via WhatsApp templates.

---

## 💳 5. Permanent 1-Tap UPI Payment Link Fix (Zero "Bank Limit Exceeded" Error)

* **Status:** `📋 Pending Decision (Option 1 vs Option 2)`
* **Root Cause:**
  * Consumer handles (`@okaxis`, `@oksbi`, `@okicici`, `@okhdfcbank`) are classified by NPCI as P2P even if linked to a business bank account.
  * Google Pay & PhonePe block **unsigned browser deep links** (`upi://pay` / `tez://upi/pay`) with the generic *"You've exceeded the bank limit for this payment"* error, whereas camera/gallery QR scans pass NPCI's trust check.
* **Permanent Solution Options:**
  1. **Option 1 — 0% UPI MDR Payment Gateway (Razorpay / Cashfree / PhonePe PG) [Recommended]:**
     * Generates cryptographically signed (`&sign=`) NPCI Merchant Intents with verified `mc` & `orgid` so 1-tap GPay/PhonePe/Paytm buttons work 100% reliably with zero bank-limit blocks.
     * Auto-confirms payments via webhook (`/api/payments/webhook`) and marks bills PAID in real time.
     * Supports multi-restaurant direct settlement via Razorpay Route / Cashfree Easy Split.
     * Backend stub already exists at `src/app/api/payments/create/route.ts`.
  2. **Option 2 — Zero-Gateway Direct UPI (Merchant `@okbiz` VPA + Gallery QR Flow):**
     * Register a true Google Pay for Business merchant VPA (`@okbizaxis` / `@okbizicici` / `@okbizhdfc` / `@okbizsbi`) with `mc=5812` (Restaurants MCC) + `tr=<orderRef>`.
     * Provide a 1-tap **"Save Payment QR"** + **"Open Google Pay to Scan from Gallery"** flow (plus 1-tap Copy UPI ID & Amount), which uses Google Pay's QR trust path up to ₹1,00,000 with zero bank-limit errors.

---

*Last Updated: 30 Nov 2026*
