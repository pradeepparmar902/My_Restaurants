'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTadka } from '@/context/TadkaContext';
import {
  DietaryFilterOption,
  PaymentMethod,
  Dish,
  Language,
  MenuLanguageOption,
  RewardRulesConfig,
  StaffRoleName,
  WorkspaceTenantRecord,
} from '@/types/tadka';
import {
  DEFAULT_DIETARY_FILTERS,
  DEFAULT_MENU_LANGUAGES,
} from '@/lib/googleSheetsShared';
import {
  downloadStandaloneRestaurantZip,
  downloadStandaloneHtmlFile,
} from '@/lib/standalonePackBuilder';
import {
  DEFAULT_REWARD_RULES,
  ORDER_STATUS_LABELS,
  ROLE_DESCRIPTIONS,
} from '@/lib/constants';
import {
  getCurrentBusinessDate,
  formatIndianDateTime,
  buildUpiUri,
  isValidUpiId,
  getDiscount,
  getSessionRowStatus,
  getSubtotal,
  getTotal,
} from '@/lib/helpers';
import {
  CountryCodeMobileInput,
  TagOfflinePaidWidget,
} from '@/components/SharedWidgets';
import { GoogleStorageAdminCard } from '@/components/GoogleStoragePanel';
import {
  getWhatsAppStatus,
  startWhatsAppSession,
  disconnectWhatsAppSession,
  launchWhatsAppGatewayService,
  sendDirectWhatsAppMessage,
} from '@/lib/whatsappClient';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  TEMPLATE_VARIABLES,
  WhatsAppTemplate,
  WhatsAppTemplateStage,
  WhatsAppTemplateMode,
  TemplateVariableDef,
  renderWhatsAppTemplate,
  generateTaxInvoiceNumber,
} from '@/lib/whatsappTemplates';

export function ChefPortalView() {
  const {
    S,
    sheetOrdersToday,
    updateSheetOrderStatus,
    toggleSheetOrderRush,
    pullFromGoogleSheets,
    toggleDishStock,
    staffOf,
    say,
  } = useTadka();
  const pullRef = useRef(pullFromGoogleSheets);
  pullRef.current = pullFromGoogleSheets;

  useEffect(() => {
    pullRef.current(undefined, true);
    const id = setInterval(() => {
      pullRef.current(undefined, true);
    }, 8000);
    return () => clearInterval(id);
  }, []);

  // Combine live Google Sheet orders for today + any local S.orders not yet synced
  const combinedQueue = (() => {
    const map = new Map<
      string,
      {
        id: string;
        counterNo: string;
        table: number;
        round: number;
        mob: string;
        it: Record<number, number>;
        st: 1 | 2 | 3 | 4 | 5;
        vip: boolean;
        rush: boolean;
        prepaid?: boolean;
      }
    >();

    sheetOrdersToday.forEach((po) => {
      if (po.paymentPending || po.waiterApprovalPending) return;
      map.set(po.id, {
        id: po.id,
        counterNo: po.counterNo || 'Pending',
        table: po.table || 1,
        round: po.round || 1,
        mob: po.orderedByMob || po.principalMob || 'Guest',
        it: po.it,
        st: po.st,
        vip: po.vip,
        rush: po.rush,
        prepaid: Boolean(po.prepaid),
      });
    });

    S.orders.forEach((o) => {
      if (o.paymentPending || o.waiterApprovalPending) return;
      if (!map.has(o.id)) {
        map.set(o.id, {
          id: o.id,
          counterNo: S.sess?.no || 'Pending',
          table: S.activeTable,
          round: o.k,
          mob: o.orderedByMob || S.sess?.mob || 'Guest',
          it: o.it,
          st: o.st,
          vip: Boolean(o.vip),
          rush: Boolean(o.rush),
          prepaid: Boolean(o.prepaid),
        });
      }
    });

    return Array.from(map.values())
      .filter((x) => x.st < 3)
      .sort((a, b) => (b.rush ? 1 : 0) - (a.rush ? 1 : 0));
  })();

  const currentStaff = staffOf();
  const canCancel =
    currentStaff?.r === 'Admin' || currentStaff?.r === 'Manager';

  return (
    <>
      <div
        className="hero"
        style={{ background: 'linear-gradient(135deg,#ffb547,#ff8a4c)' }}
      >
        <div className="row sp">
          <h1 style={{ margin: 0 }}>Kitchen queue</h1>
          <button
            className="chip"
            style={{ background: 'rgba(0,0,0,0.22)', color: '#fff' }}
            onClick={() => pullFromGoogleSheets()}
          >
            🔄 Refresh
          </button>
        </div>
        <p>
          {combinedQueue.length
            ? `${combinedQueue.length} order(s) to cook across all tables`
            : 'All clear. New customer orders appear here automatically.'}
        </p>
      </div>

      <details
        className="card"
        style={{
          margin: '0 0 12px',
          padding: '10px 12px',
          fontSize: '12px',
          borderLeft: '4px solid var(--mg)',
        }}
      >
        <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '13px' }}>
          📘 Chef Process &amp; Kitchen Guide Notes (Tap to view)
        </summary>
        <ol style={{ margin: '8px 0 4px', paddingLeft: '18px', lineHeight: 1.6 }}>
          <li>
            <b>Live Order Queue:</b> Customer QR orders and Waiter-booked orders
            appear here automatically every few seconds with <b>Counter #</b>,{' '}
            <b>Table #</b>, and Round number. <i>Note:</i> If{' '}
            <b>Postpaid Waiter Approval Mode</b> is ON, customer orders appear
            here only after a Waiter taps <b>Approve &amp; Send to Chef</b> (and
            in <b>Prepaid Mode</b>, only after payment is verified).
          </li>
          <li>
            <b>🔥 Rush &amp; VIP Priority:</b> Orders tagged <code>RUSH</code> or{' '}
            <code>VIP</code> by the Waiter/Owner are highlighted — prepare these
            first.
          </li>
          <li>
            <b>Cooking → Ready Workflow:</b> Tap <b>Start cooking</b> when
            preparation begins (<code>NEW → COOKING</code>), and tap{' '}
            <b>Mark ready</b> when plating is complete so the Waiter is notified
            immediately under <i>Ready to serve</i>.
          </li>
          <li>
            <b>📦 Dish Stock Control:</b> In the <b>Stock</b> list at the bottom,
            tap <b>In stock / Out</b> to hide sold-out dishes from the Customer
            Menu across all customer phones in real time.
          </li>
        </ol>
      </details>

      {combinedQueue.map((o) => (
        <div key={o.id} className="card">
          <div className="row sp">
            <h3>
              {o.counterNo} · Table {o.table}
            </h3>
            <span className="row">
              {o.prepaid && (
                <span className="tag" style={{ background: '#10b981', color: '#fff', fontWeight: 'bold' }}>
                  🟢 PREPAID
                </span>
              )}
              {!o.prepaid && (
                <span className="tag" style={{ background: '#3b82f6', color: '#fff' }}>
                  🍽️ POSTPAID
                </span>
              )}
              {o.vip && <span className="tag vip">VIP</span>}
              {o.rush && <span className="tag hot">RUSH</span>}
              <span className="tag">{o.st === 1 ? 'NEW' : 'COOKING'}</span>
            </span>
          </div>
          <p className="mu" style={{ margin: '4px 0', fontSize: '12px' }}>
            📱 {o.mob} · Round {o.round}
          </p>
          <p className="mu" style={{ margin: '6px 0' }}>
            Order {o.round}:{' '}
            {S.menu
              .filter((m) => o.it[m.id])
              .map((m) => `${o.it[m.id]}× ${m.n.en}`)
              .join(', ')}
          </p>
          {o.st === 1 ? (
            <button
              className="btn"
              onClick={() => {
                updateSheetOrderStatus(o.id, 2);
                say(`${o.counterNo} Order ${o.round} -> Cooking 🍳`);
              }}
            >
              Start cooking
            </button>
          ) : (
            <button
              className="btn alt"
              onClick={() => {
                updateSheetOrderStatus(o.id, 3);
                say(`${o.counterNo} Order ${o.round} -> Ready for waiter 🛎️`);
              }}
            >
              Mark ready for waiter
            </button>
          )}
          <button
            className="btn ghost"
            onClick={() => toggleSheetOrderRush(o.id)}
          >
            {o.rush ? 'Remove priority' : '⚡ Rush this order'}
          </button>
          {canCancel && (
            <button
              className="btn ghost"
              style={{ marginTop: '6px', color: '#f87171' }}
              onClick={() => {
                updateSheetOrderStatus(o.id, 5);
                say(`Order ${o.round} cancelled`);
              }}
            >
              ✕ Cancel order
            </button>
          )}
        </div>
      ))}

      <h3 style={{ marginTop: '14px' }}>Stock</h3>
      {S.menu.map((m) => (
        <div key={m.id} className="card row sp">
          <span>
            {m.e} {m.n.en}
          </span>
          <button
            className={`chip ${m.available ? 'on' : ''}`}
            onClick={() => toggleDishStock(m.id)}
          >
            {m.available ? 'In stock' : 'Out of stock'}
          </button>
        </div>
      ))}
    </>
  );
}

export function WaiterPortalView() {
  const {
    S,
    sheetOrdersToday,
    updateSheetOrderStatus,
    pullFromGoogleSheets,
    setWTab,
    setActiveTable,
    toggleTableActive,
    setTableActive,
    addTable,
    assignNo,
    setNo,
    changeWaiterDraftQty,
    bookWaiter,
    updateWorkspaceTable,
    updateOrderItemQty,
    approveWaiterOrder,
    rejectWaiterOrder,
    say,
  } = useTadka();
  const [wnoInput, setWnoInput] = useState('');
  const [wmobInput, setWmobInput] = useState('');
  const [manualTableInput, setManualTableInput] = useState('');
  const [selectedWorkspaceCounter, setSelectedWorkspaceCounter] = useState<string | null>(null);
  const [showEditWsTable, setShowEditWsTable] = useState(false);
  const [editWsTableInput, setEditWsTableInput] = useState('');
  const pullRef = useRef(pullFromGoogleSheets);
  pullRef.current = pullFromGoogleSheets;

  useEffect(() => {
    pullRef.current(undefined, true);
    const id = setInterval(() => {
      pullRef.current(undefined, true);
    }, 8000);
    return () => clearInterval(id);
  }, []);

  const readyList = (() => {
    const map = new Map<
      string,
      {
        id: string;
        counterNo: string;
        table: number;
        round: number;
        it: Record<number, number>;
        st: 1 | 2 | 3 | 4 | 5;
      }
    >();
    sheetOrdersToday.forEach((po) => {
      map.set(po.id, {
        id: po.id,
        counterNo: po.counterNo || 'Pending',
        table: po.table || 1,
        round: po.round || 1,
        it: po.it,
        st: po.st,
      });
    });
    S.orders.forEach((o) => {
      if (!map.has(o.id)) {
        map.set(o.id, {
          id: o.id,
          counterNo: S.sess?.no || 'Pending',
          table: S.activeTable,
          round: o.k,
          it: o.it,
          st: o.st,
        });
      }
    });
    return Array.from(map.values()).filter((x) => x.st === 3);
  })();
  const readyCount = readyList.length;

  const pendingPrepaidCount = (() => {
    let count = 0;
    sheetOrdersToday.forEach((po) => {
      if (po.paymentPending && po.st !== 5) count++;
    });
    S.orders.forEach((o) => {
      if (o.paymentPending && o.st !== 5 && !sheetOrdersToday.some((po) => po.id === o.id)) count++;
    });
    return count;
  })();

  const pendingApprovalList = (() => {
    const map = new Map<
      string,
      {
        id: string;
        counterNo: string;
        table: number;
        round: number;
        mob: string;
        it: Record<number, number>;
        prices?: Record<number, number>;
        time: string;
      }
    >();
    sheetOrdersToday.forEach((po) => {
      if (po.waiterApprovalPending && po.st !== 5) {
        map.set(po.id, {
          id: po.id,
          counterNo: po.counterNo || 'Pending',
          table: po.table || 1,
          round: po.round || 1,
          mob: po.orderedByMob || po.principalMob || 'Guest',
          it: po.it,
          prices: po.prices,
          time: po.timeFormatted || po.receivedTime || '',
        });
      }
    });
    S.orders.forEach((o) => {
      if (o.waiterApprovalPending && o.st !== 5 && !map.has(o.id)) {
        map.set(o.id, {
          id: o.id,
          counterNo: S.sess?.no || 'Pending',
          table: S.activeTable,
          round: o.k,
          mob: o.orderedByMob || S.sess?.mob || 'Guest',
          it: o.it,
          prices: o.prices,
          time: o.createdAt ? formatIndianDateTime(o.createdAt).timeFormatted : '',
        });
      }
    });
    return Array.from(map.values());
  })();
  const pendingApprovalCount = pendingApprovalList.length;

  const waiterItemCount = Object.values(S.WD).reduce((a, b) => a + b, 0);
  const waiterDraftTotal = S.menu.reduce(
    (a, m) => a + (S.WD[m.id] || 0) * m.p,
    0
  );

  return (
    <>
      <div className="row" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '6px' }}>
        <button
          className={`chip ${S.wtab === 'serve' ? 'on' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setWTab('serve')}
        >
          🛎️ Ready to serve{readyCount ? ` (${readyCount})` : ''}
        </button>
        {(S.googleConfig.postpaidWaiterApproval || pendingApprovalCount > 0) && (
          <button
            className={`chip ${S.wtab === 'approvals' ? 'on' : ''}`}
            style={{ flex: 1, position: 'relative' }}
            onClick={() => setWTab('approvals')}
          >
            ✅ Approvals
            {pendingApprovalCount > 0 && (
              <span
                style={{
                  marginLeft: '6px',
                  background: '#f59e0b',
                  color: '#000',
                  borderRadius: '10px',
                  padding: '1px 6px',
                  fontSize: '11px',
                  fontWeight: 'bold',
                }}
              >
                {pendingApprovalCount}
              </span>
            )}
          </button>
        )}
        <button
          className={`chip ${S.wtab === 'prepaid' ? 'on' : ''}`}
          style={{ flex: 1, position: 'relative' }}
          onClick={() => setWTab('prepaid')}
        >
          💳 Prepaid Orders
          {pendingPrepaidCount > 0 && (
            <span
              style={{
                marginLeft: '6px',
                background: '#ef4444',
                color: '#fff',
                borderRadius: '10px',
                padding: '1px 6px',
                fontSize: '11px',
                fontWeight: 'bold',
              }}
            >
              {pendingPrepaidCount}
            </span>
          )}
        </button>
        <button
          className={`chip ${S.wtab === 'book' ? 'on' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setWTab('book')}
        >
          📝 Book order
        </button>
      </div>

      {pendingApprovalCount > 0 && S.wtab !== 'approvals' && (
        <div
          className="wa"
          style={{
            margin: '0 0 12px',
            background: 'linear-gradient(135deg, rgba(16,185,129,0.2), rgba(245,158,11,0.18))',
            border: '1px solid #10b981',
            cursor: 'pointer',
          }}
          onClick={() => setWTab('approvals')}
        >
          <b>🛎️ {pendingApprovalCount} Postpaid Order(s) Waiting for Waiter Approval</b>
          <p className="mu" style={{ margin: '4px 0 0', fontSize: '12px' }}>
            Tap here to review and approve orders so they enter the Chef kitchen queue.
          </p>
        </div>
      )}

      {pendingPrepaidCount > 0 && S.wtab !== 'prepaid' && (
        <div
          className="wa"
          style={{
            margin: '0 0 12px',
            background: 'linear-gradient(135deg, rgba(245,158,11,0.2), rgba(239,68,68,0.15))',
            border: '1px solid #f59e0b',
            cursor: 'pointer',
          }}
          onClick={() => setWTab('prepaid')}
        >
          <b>⚡ {pendingPrepaidCount} Prepaid Order(s) Awaiting Payment Verification</b>
          <p className="mu" style={{ margin: '4px 0 0', fontSize: '12px' }}>
            Tap here to verify payment by counter number and release to kitchen.
          </p>
        </div>
      )}

      <details
        className="card"
        style={{
          margin: '0 0 12px',
          padding: '10px 12px',
          fontSize: '12px',
          borderLeft: '4px solid var(--pk)',
        }}
      >
        <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '13px' }}>
          📘 Waiter Process &amp; Service Guide Notes (Tap to view)
        </summary>
        <ol style={{ margin: '8px 0 4px', paddingLeft: '18px', lineHeight: 1.6 }}>
          <li>
            <b>✅ Approvals Tab (Postpaid Waiter Approval Mode):</b> When{' '}
            <b>Waiter Approval Mode</b> is enabled under Postpaid settings,
            customer QR orders land in the <b>✅ Approvals</b> tab first (hidden
            from the Chef). Verify the table &amp; items with the guest, then
            tap <b>✅ Approve &amp; Send to Chef</b> to release the order to the
            kitchen, or <b>❌ Reject</b> to cancel fake/duplicate orders. Orders
            you place via <i>Book Order</i> skip approval and go straight to the
            Chef.
          </li>
          <li>
            <b>🛎️ Ready to Serve Tab:</b> When Chef marks an order <b>Ready</b>,
            match the <b>Counter #</b> and <b>Table #</b> with the guest, serve
            the dishes, and tap <b>Mark delivered</b>.
          </li>
          <li>
            <b>🎟️ Manual Counter Number (if Manual Mode is active):</b> If a
            table shows <i>needs a counter number</i>, assign the next counter
            number or type the paper slip number so delivery and billing unlock.
          </li>
          <li>
            <b>✏️ Edit Open Counters &amp; Quantities:</b> Under{' '}
            <b>Open counters</b>, tap any counter to adjust dish quantities (
            <code>+</code> / <code>−</code>), mark an order <b>🔥 Rush</b>, or
            update the guest&apos;s table number before payment.
          </li>
          <li>
            <b>🧾 Push Final Bill or Tag Offline Payment:</b> When guests finish
            dining, tap <b>Push final bill to customer</b> so the bill opens on
            their phone, or tap <b>💵 Cash / 💳 Card machine / 📱 UPI at counter</b>{' '}
            if they pay you directly.
          </li>
          <li>
            <b>📝 Book Order Tab (Table-Side Ordering):</b> Select the{' '}
            <b>Table</b>, enter the <b>Customer&apos;s Mobile Number</b> (so they
            receive their WhatsApp bill &amp; loyalty stars), add dishes, and tap{' '}
            <b>Send to kitchen</b>.
          </li>
        </ol>
      </details>

      {S.wtab === 'approvals' ? (
        <>
          <div
            className="hero"
            style={{ background: 'linear-gradient(135deg,#059669,#0d9488)' }}
          >
            <h1>✅ Waiter Order Approvals</h1>
            <p>
              {pendingApprovalCount > 0
                ? `${pendingApprovalCount} customer postpaid order(s) waiting for your confirmation before cooking.`
                : 'All customer orders have been approved. No pending approvals.'}
            </p>
          </div>
          {pendingApprovalList.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '24px' }}>
              <div style={{ fontSize: '32px', marginBottom: '6px' }}>✅</div>
              <b>No orders pending approval</b>
              <p className="mu" style={{ fontSize: '12px', marginTop: '4px' }}>
                When a customer places a postpaid order while Waiter Approval Mode is active, it will appear here for you to verify and send to the Chef.
              </p>
            </div>
          ) : (
            pendingApprovalList.map((ord) => {
              const itemsText = Object.entries(ord.it)
                .map(([idStr, qty]) => {
                  const dish = S.menu.find((m) => m.id === Number(idStr));
                  return `${qty}× ${dish?.n.en || `Item #${idStr}`}`;
                })
                .join(' · ');
              const ordTotal = Object.entries(ord.it).reduce((sum, [idStr, qty]) => {
                const id = Number(idStr);
                const price = ord.prices?.[id] ?? S.menu.find((m) => m.id === id)?.p ?? 0;
                return sum + price * qty;
              }, 0);
              return (
                <div
                  key={ord.id}
                  className="card"
                  style={{
                    borderLeft: '4px solid #f59e0b',
                    marginBottom: '10px',
                  }}
                >
                  <div className="row sp">
                    <div>
                      <b>
                        Table {ord.table} · Counter {ord.counterNo} · Order #{ord.round}
                      </b>
                      <div className="mu" style={{ fontSize: '12px', marginTop: '2px' }}>
                        📱 {ord.mob} {ord.time ? `· 🕒 ${ord.time}` : ''}
                      </div>
                    </div>
                    <span
                      className="tag hot"
                      style={{ background: '#f59e0b', color: '#000', fontWeight: 'bold' }}
                    >
                      ₹{ordTotal}
                    </span>
                  </div>
                  <p style={{ margin: '10px 0', fontSize: '13.5px', fontWeight: 500 }}>
                    {itemsText || 'Order items'}
                  </p>
                  <div className="row" style={{ gap: '8px' }}>
                    <button
                      type="button"
                      className="btn alt"
                      style={{ flex: 2, background: '#10b981', color: '#fff' }}
                      onClick={() => approveWaiterOrder(ord.id)}
                    >
                      ✅ Approve &amp; Send to Chef
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      style={{ flex: 1, color: '#ef4444', borderColor: '#ef4444' }}
                      onClick={() => rejectWaiterOrder(ord.id)}
                    >
                      ❌ Reject
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </>
      ) : S.wtab === 'prepaid' ? (
        <PendingPrepaidOrdersQueue />
      ) : S.wtab === 'serve' ? (
        <>
          <div
            className="hero"
            style={{ background: 'linear-gradient(135deg,#ff5c8a,#b86bff)' }}
          >
            <h1>Ready to serve</h1>
            <p>
              {readyList.length
                ? `${readyList.length} order(s) waiting`
                : 'Nothing ready right now.'}
            </p>
          </div>

          {S.sess && S.sess.pend && (
            <div className="card">
              <h3>🎟️ Table {S.activeTable} needs a counter number</h3>
              <p className="mu" style={{ margin: '6px 0' }}>
                Give the customer a number, or assign one here. Delivery is
                locked until it is set.
              </p>
              <button className="btn" onClick={assignNo}>
                Assign C{S.ctr}
              </button>
            </div>
          )}

          {readyList.map((o) => {
            const isPend = o.counterNo === 'Pending';
            return (
              <div key={o.id} className="card">
                <div className="row sp">
                  <h2>{o.counterNo}</h2>
                  <span className="tag">Table {o.table}</span>
                </div>
                <p className="mu" style={{ margin: '6px 0' }}>
                  Order {o.round}:{' '}
                  {S.menu
                    .filter((m) => o.it[m.id])
                    .map((m) => `${o.it[m.id]}× ${m.n.en}`)
                    .join(', ')}
                </p>
                <p className="mu">
                  Match this counter number with the customer’s phone before
                  serving.
                </p>
                <button
                  className="btn alt"
                  disabled={isPend}
                  onClick={() => {
                    updateSheetOrderStatus(o.id, 4);
                    say(`${o.counterNo} Order ${o.round} delivered ✅`);
                  }}
                >
                  {isPend
                    ? 'Set counter number first'
                    : `Mark delivered to ${o.counterNo}`}
                </button>
              </div>
            );
          })}

          <h3 style={{ marginTop: '14px' }}>Open counters</h3>
          {S.sess ? (
            <div className="card row sp">
              <span>
                {S.sess.no} · Table {S.activeTable}
              </span>
              <span className="tag">
                {S.orders.filter((o) => o.st === 4).length}/{S.orders.length}{' '}
                delivered
              </span>
            </div>
          ) : (
            <p className="mu">No open counters.</p>
          )}
        </>
      ) : (
        (() => {
          type WorkspaceOrder = {
            id: string;
            round: number;
            itemsText: string;
            amt: number;
            status: string;
            st: 1 | 2 | 3 | 4 | 5;
            it: Record<number, number>;
            prices?: Record<number, number>;
          };
          type WorkspaceBox = {
            counterNo: string;
            table: number;
            mob: string;
            orders: WorkspaceOrder[];
            totalAmt: number;
          };

          const wsMap = new Map<string, WorkspaceBox>();

          const addOrderToWs = (
            counterNo: string,
            table: number,
            mob: string,
            ord: WorkspaceOrder
          ) => {
            if (!counterNo || counterNo === 'Pending') return;
            const existing = wsMap.get(counterNo) || {
              counterNo,
              table,
              mob: mob || 'Guest',
              orders: [],
              totalAmt: 0,
            };
            if (existing.orders.some((o) => o.id === ord.id)) return;
            existing.orders.push(ord);
            existing.totalAmt += ord.amt;
            if ((!existing.mob || existing.mob === 'Guest') && mob) {
              existing.mob = mob;
            }
            wsMap.set(counterNo, existing);
          };

          sheetOrdersToday
            .filter((po) => po.billStatus !== 'PAID' && po.st !== 5)
            .forEach((po) => {
              const itemsText =
                po.itemsRaw ||
                S.menu
                  .filter((m) => po.it[m.id])
                  .map((m) => `${po.it[m.id]}× ${m.n.en}`)
                  .join(', ');
              const amt =
                po.amountInr ||
                S.menu.reduce(
                  (sum, m) => sum + (po.prices?.[m.id] ?? m.p) * (po.it[m.id] || 0),
                  0
                );
              addOrderToWs(po.counterNo, po.table, po.principalMob || po.orderedByMob, {
                id: po.id,
                round: po.round,
                itemsText,
                amt,
                status: ORDER_STATUS_LABELS[po.st] || String(po.st),
                st: po.st,
                it: po.it,
                prices: po.prices,
              });
            });

          const addSnapToWs = (snap: {
            sess: typeof S.sess;
            paid: boolean;
            orders: typeof S.orders;
          }) => {
            if (!snap.sess || snap.paid || snap.sess.status === 'paid') return;
            const cno = snap.sess.no;
            snap.orders
              .filter((o) => o.st !== 5)
              .forEach((o) => {
                const itemsText = S.menu
                  .filter((m) => o.it[m.id])
                  .map((m) => `${o.it[m.id]}× ${m.n.en}`)
                  .join(', ');
                const amt = S.menu.reduce(
                  (sum, m) => sum + (o.prices?.[m.id] ?? m.p) * (o.it[m.id] || 0),
                  0
                );
                addOrderToWs(
                  cno,
                  snap.sess!.table,
                  snap.sess!.mob || o.orderedByMob || 'Guest',
                  {
                    id: o.id,
                    round: o.k,
                    itemsText,
                    amt,
                    status: ORDER_STATUS_LABELS[o.st] || String(o.st),
                    st: o.st,
                    it: o.it,
                    prices: o.prices,
                  }
                );
              });
          };

          Object.values(S.sessionsByUser || {}).forEach((snap) =>
            addSnapToWs(snap)
          );
          if (S.sess) {
            addSnapToWs({ sess: S.sess, paid: S.paid, orders: S.orders });
          }

          const workspaces = Array.from(wsMap.values()).sort((a, b) =>
            b.counterNo.localeCompare(a.counterNo, undefined, { numeric: true })
          );
          const selectedWs = selectedWorkspaceCounter
            ? workspaces.find((w) => w.counterNo === selectedWorkspaceCounter) ||
              null
            : null;

          const renderWsBox = (ws: WorkspaceBox) => {
            const isSelected = selectedWs?.counterNo === ws.counterNo;
            return (
              <button
                key={ws.counterNo}
                type="button"
                onClick={() => {
                  if (isSelected) {
                    setSelectedWorkspaceCounter(null);
                  } else {
                    setSelectedWorkspaceCounter(ws.counterNo);
                    setActiveTable(ws.table);
                  }
                }}
                style={{
                  textAlign: 'left',
                  padding: '10px',
                  borderRadius: '12px',
                  border: isSelected
                    ? '2px solid #5cf2c0'
                    : '1px solid #5a4690',
                  background: isSelected
                    ? 'rgba(92,242,192,0.14)'
                    : 'var(--bg)',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <div className="row sp">
                  <b style={{ fontSize: '14px' }}>{ws.counterNo}</b>
                  <span className="tag" style={{ fontSize: '10px' }}>
                    T{ws.table}
                  </span>
                </div>
                <div
                  className="mu"
                  style={{
                    fontSize: '11px',
                    marginTop: '3px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  📱 {ws.mob}
                </div>
                <div style={{ fontSize: '12px', marginTop: '3px' }}>
                  {ws.orders.length} order{ws.orders.length === 1 ? '' : 's'} ·{' '}
                  <b>₹{ws.totalAmt}</b>
                </div>
              </button>
            );
          };

          const renderBookingForm = () => (
            <div>
              <h3 style={{ marginTop: selectedWs ? '10px' : 0 }}>
                {selectedWs
                  ? `➕ Add Another Order to ${selectedWs.counterNo} (Table ${selectedWs.table})`
                  : `📝 Book New Order (Table ${S.activeTable})`}
              </h3>

              {!selectedWs && (
                <>
                  <div className="row sp" style={{ margin: '8px 0 4px', alignItems: 'center' }}>
                    <span style={{ fontSize: '12px', fontWeight: 700 }}>
                      🪑 Table Status &amp; Anti-Fake Protection:
                    </span>
                    <div className="row" style={{ gap: '4px' }}>
                      <button
                        type="button"
                        className="chip"
                        style={{ fontSize: '11px', padding: '2px 8px', color: '#10b981' }}
                        onClick={() => {
                          S.tables.forEach((t) => setTableActive(t.id, true));
                          say('All tables activated 🟢');
                        }}
                      >
                        ⚡ Activate All
                      </button>
                      <button
                        type="button"
                        className="chip"
                        style={{ fontSize: '11px', padding: '2px 8px', color: '#f87171' }}
                        onClick={() => {
                          S.tables.forEach((t) => setTableActive(t.id, false));
                          say('All tables locked (inactive) 🔒');
                        }}
                      >
                        🔒 Lock All
                      </button>
                    </div>
                  </div>
                  <div
                    className="row"
                    style={{ flexWrap: 'wrap', gap: '6px', margin: '4px 0 8px' }}
                  >
                    {S.tables.map((t) => {
                      const isTableActive = t.active !== false;
                      return (
                        <div
                          key={t.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            background: S.activeTable === t.id ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255,255,255,0.05)',
                            borderRadius: '20px',
                            padding: '2px 4px',
                            gap: '4px',
                            border: S.activeTable === t.id ? '2px solid #3b82f6' : isTableActive ? '1px solid #10b981' : '1px solid #ef4444',
                          }}
                        >
                          <button
                            type="button"
                            className={`chip ${S.activeTable === t.id ? 'on' : ''}`}
                            style={{ fontSize: '12px', border: 'none', margin: 0, padding: '4px 8px' }}
                            onClick={() => setActiveTable(t.id)}
                          >
                            🪑 {t.label || `Table ${t.id}`}
                          </button>
                          <button
                            type="button"
                            title={isTableActive ? 'Table is Active (Click to Lock)' : 'Table is Locked (Click to Activate)'}
                            style={{
                              background: isTableActive ? '#10b981' : '#ef4444',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '999px',
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '2px 7px',
                              cursor: 'pointer',
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleTableActive(t.id);
                            }}
                          >
                            {isTableActive ? '🟢 Active' : '🔒 Inactive'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="row" style={{ gap: '6px', marginBottom: '10px' }}>
                    <input
                      id="waiter-manual-table"
                      value={manualTableInput}
                      onChange={(e) => setManualTableInput(e.target.value)}
                      placeholder="Add/select table # (e.g. 5 or VIP 2)"
                      className="inp"
                      style={{ flex: 1, fontSize: '12px', padding: '7px 10px' }}
                    />
                    <button
                      type="button"
                      className="chip on"
                      style={{ fontSize: '12px' }}
                      onClick={() => {
                        const raw = manualTableInput.trim();
                        if (!raw) {
                          say('Enter a table number or name');
                          return;
                        }
                        const numMatch = raw.match(/^(?:table\s*)?(\d+)$/i);
                        if (numMatch) {
                          const num = Number(numMatch[1]);
                          if (num <= 0) {
                            say('Table number must be greater than 0');
                            return;
                          }
                          if (!S.tables.some((t) => t.id === num)) {
                            addTable('', num);
                          }
                          setActiveTable(num);
                        } else {
                          const existing = S.tables.find(
                            (t) => t.label.toLowerCase() === raw.toLowerCase()
                          );
                          if (existing) {
                            setActiveTable(existing.id);
                          } else {
                            const nextId =
                              Math.max(0, ...S.tables.map((t) => t.id)) + 1;
                            addTable(raw, nextId);
                            setActiveTable(nextId);
                          }
                        }
                        setManualTableInput('');
                      }}
                    >
                      + Set Table
                    </button>
                  </div>
                </>
              )}

              {S.menu
                .filter((m) => m.available)
                .map((m) => (
                  <div key={m.id} className="row sp" style={{ marginTop: '8px' }}>
                    <span>
                      {m.e} {m.n.en} <span className="mu">₹{m.p}</span>
                    </span>
                    <span className="row">
                      <button
                        className="chip"
                        aria-label="Remove"
                        onClick={() => changeWaiterDraftQty(m.id, -1)}
                      >
                        −
                      </button>
                      <b>{S.WD[m.id] || 0}</b>
                      <button
                        className="chip"
                        aria-label="Add"
                        onClick={() => changeWaiterDraftQty(m.id, 1)}
                      >
                        +
                      </button>
                    </span>
                  </div>
                ))}

              <div className="line tot">
                <span>{waiterItemCount} items</span>
                <span>₹{waiterDraftTotal}</span>
              </div>

              {!selectedWs && S.cmode !== 'auto' && (
                <>
                  <p className="mu" style={{ margin: '8px 0' }}>
                    Manual mode: enter the counter number you gave the customer,
                    or leave blank to set it later.
                  </p>
                  <input
                    id="wno"
                    value={wnoInput}
                    onChange={(e) => setWnoInput(e.target.value)}
                    placeholder="e.g. C27"
                    className="inp"
                    style={{ width: '100%' }}
                  />
                </>
              )}

              {!selectedWs && (
                <>
                  <p className="mu" style={{ margin: '8px 0 6px' }}>
                    Customer WhatsApp / Mobile number (optional — for order
                    tracking &amp; final bill):
                  </p>
                  <CountryCodeMobileInput
                    id="wmob"
                    value={wmobInput}
                    onChange={setWmobInput}
                  />
                </>
              )}

              {(() => {
                const activeTableObj = S.tables.find((t) => Number(t.id) === Number(S.activeTable));
                const isCurrentTableInactive = activeTableObj ? activeTableObj.active === false : false;

                return (
                  <>
                    {isCurrentTableInactive && (
                      <div
                        style={{
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid #ef4444',
                          borderRadius: '10px',
                          padding: '8px 12px',
                          margin: '8px 0',
                          fontSize: '12px',
                          color: '#f87171',
                          textAlign: 'center',
                        }}
                      >
                        🔒 <b>Table {S.activeTable} is Inactive:</b> You can draft dishes, but please activate Table {S.activeTable} above before booking this order.
                      </div>
                    )}

                    <button
                      className="btn"
                      disabled={waiterItemCount === 0 || isCurrentTableInactive}
                      onClick={() => {
                        if (isCurrentTableInactive) {
                          say(`🔒 Table ${S.activeTable} is inactive. Tap "Activate" above first.`);
                          return;
                        }
                        bookWaiter(
                          selectedWs
                            ? selectedWs.mob === 'Guest'
                              ? ''
                              : selectedWs.mob
                            : wmobInput,
                          wnoInput,
                          selectedWs ? selectedWs.counterNo : null
                        );
                        setWmobInput('');
                        setWnoInput('');
                      }}
                    >
                      {isCurrentTableInactive
                        ? `🔒 Table ${S.activeTable} Locked (Activate to Book)`
                        : selectedWs
                          ? `➕ Add to ${selectedWs.counterNo} · ₹${waiterDraftTotal}`
                          : `🆕 Book New Order · ₹${waiterDraftTotal}`}
                    </button>
                  </>
                );
              })()}
            </div>
          );

          const otherWorkspaces = selectedWs
            ? workspaces.filter((w) => w.counterNo !== selectedWs.counterNo)
            : workspaces;

          return (
            <>
              <div className="card">
                <div className="row sp">
                  <h3 style={{ margin: 0 }}>🗂️ Active Order Workspaces</h3>
                  <span className="mu" style={{ fontSize: '12px' }}>
                    {workspaces.length} open
                  </span>
                </div>
                <p className="mu" style={{ margin: '4px 0 10px', fontSize: '12px' }}>
                  Tap any counter box to view its orders &amp; add another round
                  right there, or tap &ldquo;+ New Order&rdquo;.
                </p>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                    gap: '8px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedWorkspaceCounter(null)}
                    style={{
                      textAlign: 'left',
                      padding: '10px',
                      borderRadius: '12px',
                      border:
                        selectedWs === null
                          ? '2px solid #5cf2c0'
                          : '1px solid #5a4690',
                      background:
                        selectedWs === null
                          ? 'rgba(92,242,192,0.14)'
                          : 'var(--bg)',
                      color: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '13px' }}>
                      🆕 + New Order
                    </div>
                    <div className="mu" style={{ fontSize: '11px', marginTop: '4px' }}>
                      Fresh customer &amp; counter
                    </div>
                  </button>

                  {selectedWs && renderWsBox(selectedWs)}

                  {selectedWs && (
                    <div
                      style={{
                        gridColumn: '1 / -1',
                        padding: '12px',
                        borderRadius: '12px',
                        background: 'rgba(92,242,192,0.06)',
                        border: '1px solid #5cf2c0',
                      }}
                    >
                      <div className="row sp">
                        <h3 style={{ margin: 0 }}>
                          📋 {selectedWs.counterNo} · Table {selectedWs.table}
                        </h3>
                        <div className="row" style={{ gap: '6px' }}>
                          <button
                            className="chip"
                            style={{ fontSize: '11px' }}
                            onClick={() => {
                              setShowEditWsTable((prev) => !prev);
                              setEditWsTableInput(String(selectedWs.table));
                            }}
                          >
                            ✏️ Edit Table
                          </button>
                          <button
                            className="chip"
                            style={{ fontSize: '11px' }}
                            onClick={() => {
                              setSelectedWorkspaceCounter(null);
                              setShowEditWsTable(false);
                            }}
                          >
                            ✕ Close
                          </button>
                        </div>
                      </div>
                      {showEditWsTable && (
                        <div className="row" style={{ gap: '6px', marginTop: '8px' }}>
                          <input
                            value={editWsTableInput}
                            onChange={(e) => setEditWsTableInput(e.target.value)}
                            placeholder="New table # (e.g. 5)"
                            className="inp"
                            style={{ flex: 1, fontSize: '12px', padding: '6px 10px' }}
                          />
                          <button
                            type="button"
                            className="chip on"
                            style={{ fontSize: '12px' }}
                            onClick={() => {
                              const num = Number(
                                editWsTableInput.replace(/[^\d]/g, '')
                              );
                              if (!num || num <= 0) {
                                say('Enter a valid table number');
                                return;
                              }
                              if (!S.tables.some((t) => t.id === num)) {
                                addTable('', num);
                              }
                              updateWorkspaceTable(selectedWs.counterNo, num);
                              setShowEditWsTable(false);
                            }}
                          >
                            Save Table
                          </button>
                        </div>
                      )}
                      <p
                        className="mu"
                        style={{ margin: '4px 0 8px', fontSize: '12px' }}
                      >
                        Customer: <b>📱 {selectedWs.mob}</b> · Total:{' '}
                        <b>₹{selectedWs.totalAmt}</b>
                      </p>
                      {selectedWs.orders.map((ord) => {
                        const isEditable = ord.st === 1;
                        return (
                          <div
                            key={ord.id}
                            style={{
                              padding: '8px',
                              borderRadius: '10px',
                              background: 'var(--bg)',
                              border: '1px solid #382562',
                              marginBottom: '6px',
                            }}
                          >
                            <div className="row sp">
                              <b>Order {ord.round}</b>
                              <div className="row" style={{ gap: '6px' }}>
                                <span className="tag" style={{ fontSize: '11px' }}>
                                  {ord.status}
                                </span>
                                {isEditable && (
                                  <button
                                    type="button"
                                    className="chip"
                                    style={{
                                      fontSize: '11px',
                                      color: '#f87171',
                                      borderColor: '#f87171',
                                    }}
                                    onClick={() => {
                                      updateSheetOrderStatus(ord.id, 5);
                                      say(`Order ${ord.round} deleted`);
                                    }}
                                  >
                                    🗑 Delete
                                  </button>
                                )}
                              </div>
                            </div>

                            {isEditable ? (
                              <div style={{ marginTop: '6px' }}>
                                {S.menu
                                  .filter((m) => (ord.it[m.id] || 0) > 0)
                                  .map((m) => {
                                    const q = ord.it[m.id] || 0;
                                    const price = ord.prices?.[m.id] ?? m.p;
                                    return (
                                      <div
                                        key={m.id}
                                        className="row sp"
                                        style={{
                                          marginTop: '4px',
                                          fontSize: '13px',
                                        }}
                                      >
                                        <span>
                                          {m.e} {m.n.en} (₹{price * q})
                                        </span>
                                        <span className="row" style={{ gap: '4px' }}>
                                          <button
                                            type="button"
                                            className="chip"
                                            style={{
                                              padding: '2px 8px',
                                              fontSize: '12px',
                                            }}
                                            onClick={() =>
                                              updateOrderItemQty(ord.id, m.id, -1)
                                            }
                                          >
                                            −
                                          </button>
                                          <b>{q}</b>
                                          <button
                                            type="button"
                                            className="chip"
                                            style={{
                                              padding: '2px 8px',
                                              fontSize: '12px',
                                            }}
                                            onClick={() =>
                                              updateOrderItemQty(ord.id, m.id, 1)
                                            }
                                          >
                                            +
                                          </button>
                                        </span>
                                      </div>
                                    );
                                  })}
                              </div>
                            ) : (
                              <>
                                <div
                                  className="line"
                                  style={{ marginTop: '4px', fontSize: '13px' }}
                                >
                                  <span>{ord.itemsText}</span>
                                  <span>₹{ord.amt}</span>
                                </div>
                                <div
                                  className="mu"
                                  style={{ fontSize: '11px', marginTop: '2px' }}
                                >
                                  🔒 In kitchen ({ord.status}) — cannot edit/delete
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}

                      <div
                        style={{
                          marginTop: '10px',
                          paddingTop: '10px',
                          borderTop: '1px dashed #5a4690',
                        }}
                      >
                        {renderBookingForm()}
                      </div>
                    </div>
                  )}

                  {otherWorkspaces.map((ws) => renderWsBox(ws))}
                </div>
              </div>

              {!selectedWs && <div className="card">{renderBookingForm()}</div>}
            </>
          );
        })()
      )}
    </>
  );
}


function playPaymentChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore audio restrictions
  }
}

export function PendingPrepaidOrdersQueue({ title = '💳 Pending Prepaid Orders' }: { title?: string }) {
  const {
    S,
    sheetOrdersToday,
    confirmPrepaidOrder,
    pullFromGoogleSheets,
    say,
    activeWorkspaceSlug,
  } = useTadka();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeQrId, setActiveQrId] = useState<string | null>(null);
  const [methodMap, setMethodMap] = useState<Record<string, PaymentMethod>>({});
  const [viewMode, setViewMode] = useState<'queue' | 'split'>('queue');
  const [customBankFeed, setCustomBankFeed] = useState<
    Array<{ id: string; amount: number; utr: string; payer: string; time: string }>
  >([]);
  const [inflowAmt, setInflowAmt] = useState('');
  const [inflowUtr, setInflowUtr] = useState('');
  const [inflowPayer, setInflowPayer] = useState('');
  const [showAddInflow, setShowAddInflow] = useState(false);
  const prevReportedCountRef = useRef(0);

  const pendingOrders = (() => {
    const map = new Map<
      string,
      {
        id: string;
        counterNo: string;
        table: number;
        round: number;
        mob: string;
        it: Record<number, number>;
        prices?: Record<number, number>;
        time: string;
        source: string;
        customerPaidReported: boolean;
        customerUtr: string;
      }
    >();

    sheetOrdersToday.forEach((po) => {
      if (po.paymentPending && po.st !== 5) {
        map.set(po.id, {
          id: po.id,
          counterNo: po.counterNo || 'Pending',
          table: po.table || 1,
          round: po.round || 1,
          mob: po.orderedByMob || po.principalMob || 'Guest',
          it: po.it,
          time: po.timeFormatted || po.receivedTime || '',
          source: po.orderSourceRaw || 'app',
          customerPaidReported: Boolean(po.customerPaidReported),
          customerUtr: po.customerUtr || '',
        });
      }
    });

    S.orders.forEach((o) => {
      if (o.paymentPending && o.st !== 5 && !map.has(o.id)) {
        map.set(o.id, {
          id: o.id,
          counterNo: S.sess?.no || 'Pending',
          table: S.activeTable,
          round: o.k,
          mob: o.orderedByMob || S.sess?.mob || 'Guest',
          it: o.it,
          prices: o.prices,
          time: o.createdAt ? formatIndianDateTime(o.createdAt).timeFormatted : '',
          source: o.src,
          customerPaidReported: Boolean(o.customerPaidReported),
          customerUtr: o.customerUtr || '',
        });
      }
    });

    return Array.from(map.values());
  })();

  const reportedOrdersCount = pendingOrders.filter((o) => o.customerPaidReported).length;
  useEffect(() => {
    if (reportedOrdersCount > prevReportedCountRef.current) {
      playPaymentChime();
    }
    prevReportedCountRef.current = reportedOrdersCount;
  }, [reportedOrdersCount]);

  useEffect(() => {
    if (viewMode !== 'split') return;
    const fetchServerFeed = async () => {
      try {
        const res = await fetch('/api/payments/webhook');
        const data = await res.json();
        if (data.ok && Array.isArray(data.inflows)) {
          setCustomBankFeed((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const newOnes = data.inflows
              .filter((inf: { id: string }) => !existingIds.has(inf.id))
              .map((inf: { id: string; amount: number; utr: string; payerName: string; time: string }) => ({
                id: inf.id,
                amount: inf.amount,
                utr: inf.utr,
                payer: inf.payerName || 'GPay / Paytm Bank Feed',
                time: inf.time || 'Live',
              }));
            if (newOnes.length === 0) return prev;
            return [...newOnes, ...prev];
          });
        }
      } catch {
        // Ignore offline fetch errors
      }
    };
    fetchServerFeed();
    const interval = setInterval(fetchServerFeed, 6000);
    return () => clearInterval(interval);
  }, [viewMode]);

  const filteredOrders = pendingOrders.filter((o) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      o.counterNo.toLowerCase().includes(q) ||
      o.id.toLowerCase().includes(q) ||
      o.mob.toLowerCase().includes(q) ||
      `table ${o.table}`.toLowerCase().includes(q) ||
      String(o.table).includes(q)
    );
  });

  const sortedOrders = [...filteredOrders].sort((a, b) => {
    if (a.customerPaidReported && !b.customerPaidReported) return -1;
    if (!a.customerPaidReported && b.customerPaidReported) return 1;
    return 0;
  });

  const rawUpiId = (S.googleConfig.upiId || '').trim();
  const hasValidUpi = isValidUpiId(rawUpiId);
  const upiId = hasValidUpi ? rawUpiId : '';
  const upiName = (S.googleConfig.upiName || S.googleConfig.restaurantName || 'Restaurant').trim();
  const gstEnabled = S.googleConfig?.gstEnabled !== false;
  const gstRate = S.googleConfig?.gstRate ?? 5;

  const orderTotals = useMemo(() => {
    const res: Record<string, number> = {};
    pendingOrders.forEach((o) => {
      let sub = 0;
      S.menu.forEach((m) => {
        const q = o.it[m.id] || 0;
        if (q > 0) sub += (o.prices?.[m.id] ?? m.p) * q;
      });
      const gst = gstEnabled ? Math.round((sub * gstRate) / 100) : 0;
      res[o.id] = sub + gst;
    });
    return res;
  }, [pendingOrders, S.menu, gstEnabled, gstRate]);

  const bankFeed = [
    ...customBankFeed,
    ...pendingOrders
      .filter((po) => po.customerPaidReported)
      .map((po) => ({
        id: `claimed-${po.id}`,
        amount: orderTotals[po.id] || 0,
        utr: po.customerUtr || `UPI-${po.counterNo}`,
        payer: po.mob || 'Customer App',
        time: po.time || 'Just now',
        orderId: po.id,
      })),
  ];

  return (
    <div className="card" style={{ padding: '14px', borderRadius: '14px', marginBottom: '14px' }}>
      <div className="row sp" style={{ marginBottom: '10px' }}>
        <div>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <p className="mu" style={{ margin: '2px 0 0', fontSize: '12px' }}>
            {pendingOrders.length} order(s) waiting for payment verification
          </p>
        </div>
        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="chip"
            style={{
              fontSize: '11px',
              background: viewMode === 'queue' ? 'rgba(255,255,255,0.2)' : 'transparent',
              borderColor: viewMode === 'queue' ? '#10b981' : undefined,
            }}
            onClick={() => setViewMode('queue')}
          >
            📋 Queue
          </button>
          <button
            type="button"
            className="chip"
            style={{
              fontSize: '11px',
              background: viewMode === 'split' ? 'rgba(16,185,129,0.25)' : 'transparent',
              color: viewMode === 'split' ? '#10b981' : undefined,
              borderColor: viewMode === 'split' ? '#10b981' : undefined,
              fontWeight: 'bold',
            }}
            onClick={() => setViewMode('split')}
          >
            ⚖️ Split Recon (GPay vs Bills)
          </button>
          <button
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => pullFromGoogleSheets()}
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {viewMode === 'split' ? (
        <div style={{ marginTop: '10px' }}>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              marginBottom: '12px',
              fontSize: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '6px',
            }}
          >
            <div>
              <b style={{ color: '#10b981' }}>⚖️ Live Bank Auto-Reconciliation Split View</b>
              <p className="mu" style={{ margin: '2px 0 0', fontSize: '11px' }}>
                Incoming UPI/GPay inflows on the left automatically match against unpaid counter bills on the right.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="chip"
                style={{ fontSize: '11px' }}
                onClick={() => {
                  const url = `${window.location.origin}/api/payments/webhook`;
                  navigator.clipboard?.writeText?.(url);
                  say(`Copied Webhook URL: ${url} 📋`);
                }}
              >
                📋 Copy Webhook URL
              </button>
              <button
                type="button"
                className="chip"
                style={{ fontSize: '11px', color: '#10b981', borderColor: '#10b981' }}
                onClick={async () => {
                  const testTarget = pendingOrders[0];
                  const testAmt = testTarget ? orderTotals[testTarget.id] || 273 : 273;
                  const randomUtr = `43${Math.floor(1000000000 + Math.random() * 9000000000)}`;
                  try {
                    const res = await fetch('/api/payments/webhook', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        amount: testAmt,
                        utr: randomUtr,
                        payerName: 'GPay Test Payer',
                        source: 'GooglePay',
                      }),
                    });
                    const d = await res.json();
                    if (d.ok) {
                      say(`Simulated GPay Webhook received: ₹${testAmt} (UTR ${randomUtr}) 🔔 Matching with orders!`);
                    }
                  } catch {
                    say('Test ping failed');
                  }
                }}
              >
                🧪 Test GPay Ping
              </button>
              <button
                type="button"
                className="chip on"
                style={{ fontSize: '11px' }}
                onClick={() => setShowAddInflow(!showAddInflow)}
              >
                {showAddInflow ? '✖ Close Form' : '+ Log Bank Credit'}
              </button>
            </div>
          </div>

          {showAddInflow && (
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px dashed #10b981',
                borderRadius: '10px',
                padding: '10px 12px',
                marginBottom: '12px',
              }}
            >
              <b style={{ fontSize: '12px', display: 'block', marginBottom: '6px', color: '#10b981' }}>
                ➕ Log Incoming UPI / Bank Credit (From GPay / Soundbox)
              </b>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', alignItems: 'center' }}>
                <input
                  type="number"
                  placeholder="Amount ₹ (e.g. 273)"
                  value={inflowAmt}
                  onChange={(e) => setInflowAmt(e.target.value)}
                  className="inp"
                  style={{ fontSize: '12px', padding: '6px 8px' }}
                />
                <input
                  type="text"
                  placeholder="12-digit UTR No."
                  value={inflowUtr}
                  onChange={(e) => setInflowUtr(e.target.value)}
                  className="inp"
                  style={{ fontSize: '12px', padding: '6px 8px' }}
                />
                <input
                  type="text"
                  placeholder="Payer Name (optional)"
                  value={inflowPayer}
                  onChange={(e) => setInflowPayer(e.target.value)}
                  className="inp"
                  style={{ fontSize: '12px', padding: '6px 8px' }}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '6px 12px', fontSize: '12px', fontWeight: 'bold' }}
                  onClick={() => {
                    const amt = Number(inflowAmt);
                    if (!amt || amt <= 0) {
                      say('Please enter a valid amount');
                      return;
                    }
                    const newEntry = {
                      id: `manual-${Date.now()}`,
                      amount: amt,
                      utr: inflowUtr.trim() || `UTR-${Math.floor(100000000000 + Math.random() * 900000000000)}`,
                      payer: inflowPayer.trim() || 'Bank UPI Inflow',
                      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    };
                    setCustomBankFeed((prev) => [newEntry, ...prev]);
                    setInflowAmt('');
                    setInflowUtr('');
                    setInflowPayer('');
                    setShowAddInflow(false);
                    say(`Logged ₹${amt} bank credit! Looking for matching bill... 🔍`);
                  }}
                >
                  Save Inflow
                </button>
              </div>
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '14px',
              alignItems: 'start',
            }}
          >
            {/* LEFT COLUMN: BANK / GPAY INFLOW FEED */}
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.04)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                borderRadius: '12px',
                padding: '12px',
              }}
            >
              <div className="row sp" style={{ marginBottom: '10px' }}>
                <b style={{ color: '#10b981', fontSize: '13px' }}>
                  📥 GPay &amp; Bank Inflow Feed ({bankFeed.length})
                </b>
                <span className="tag" style={{ fontSize: '10px', background: '#10b981', color: '#000', fontWeight: 'bold' }}>
                  Live Bank Feed
                </span>
              </div>

              {bankFeed.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', color: '#6b7280', fontSize: '12px' }}>
                  No incoming credits recorded yet. When customers pay via app or you log bank credits, they will appear here.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {bankFeed.map((bf) => {
                    const matchedOrder = pendingOrders.find((po) => orderTotals[po.id] === bf.amount);
                    return (
                      <div
                        key={bf.id}
                        style={{
                          background: matchedOrder ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                          border: matchedOrder ? '1px solid #10b981' : '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: '8px',
                          padding: '10px',
                        }}
                      >
                        <div className="row sp">
                          <span style={{ fontSize: '15px', fontWeight: 'bold', color: '#10b981' }}>
                            ₹{bf.amount}
                          </span>
                          <span className="mu" style={{ fontSize: '11px' }}>
                            ⏰ {bf.time}
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', marginTop: '2px', color: '#e5e7eb' }}>
                          Payer: <b>{bf.payer}</b>
                        </div>
                        <div className="mu" style={{ fontSize: '10px', fontFamily: 'monospace' }}>
                          UTR: {bf.utr}
                        </div>
                        {matchedOrder && (
                          <div
                            style={{
                              marginTop: '6px',
                              padding: '4px 6px',
                              background: '#ecfdf5',
                              borderRadius: '6px',
                              fontSize: '11px',
                              color: '#065f46',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span>🔗 Matches <b>Counter {matchedOrder.counterNo}</b></span>
                            <span style={{ fontWeight: 'bold' }}>₹{bf.amount}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: UNPAID BILLS & PREPAID ORDERS */}
            <div
              style={{
                background: 'rgba(245, 158, 11, 0.04)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                borderRadius: '12px',
                padding: '12px',
              }}
            >
              <div className="row sp" style={{ marginBottom: '10px' }}>
                <b style={{ color: '#f59e0b', fontSize: '13px' }}>
                  🟠 Unpaid Orders &amp; Bills ({sortedOrders.length})
                </b>
                <span className="tag" style={{ fontSize: '10px', background: '#f59e0b', color: '#000', fontWeight: 'bold' }}>
                  Waiting Approval
                </span>
              </div>

              {sortedOrders.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', color: '#6b7280', fontSize: '12px' }}>
                  No unpaid orders! All counters are cleared.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {sortedOrders.map((o) => {
                    const total = orderTotals[o.id] || 0;
                    const matchingFeed = bankFeed.find((bf) => bf.amount === total);
                    return (
                      <div
                        key={o.id}
                        style={{
                          background: matchingFeed ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                          border: matchingFeed ? '1px solid #10b981' : '1px solid rgba(255, 255, 255, 0.1)',
                          borderRadius: '8px',
                          padding: '10px',
                        }}
                      >
                        <div className="row sp">
                          <div>
                            <span
                              className="tag"
                              style={{
                                background: matchingFeed ? '#10b981' : '#f59e0b',
                                color: '#000',
                                fontWeight: 'bold',
                                fontSize: '11px',
                              }}
                            >
                              Counter {o.counterNo}
                            </span>
                            <span className="mu" style={{ fontSize: '11px', marginLeft: '6px' }}>
                              Table {o.table}
                            </span>
                          </div>
                          <span style={{ fontSize: '15px', fontWeight: 'bold', color: '#10b981' }}>
                            ₹{total}
                          </span>
                        </div>

                        <div className="mu" style={{ fontSize: '11px', marginTop: '4px' }}>
                          📱 {o.mob} {o.time ? `· ⏰ ${o.time}` : ''}
                        </div>

                        {matchingFeed ? (
                          <div style={{ marginTop: '8px' }}>
                            <div
                              style={{
                                padding: '4px 6px',
                                background: '#ecfdf5',
                                borderRadius: '6px',
                                fontSize: '11px',
                                color: '#065f46',
                                marginBottom: '6px',
                              }}
                            >
                              ✅ <b>100% Match Found</b> (Bank Inflow ₹{matchingFeed.amount})
                            </div>
                            <button
                              type="button"
                              className="btn"
                              style={{
                                width: '100%',
                                background: 'linear-gradient(135deg, #10b981, #059669)',
                                padding: '7px',
                                fontSize: '12px',
                                fontWeight: 'bold',
                              }}
                              onClick={() => {
                                confirmPrepaidOrder(o.id, 'UPI');
                                setCustomBankFeed((prev) => prev.filter((b) => b.id !== matchingFeed.id));
                                say(`Reconciled Counter ${o.counterNo} with Bank Inflow ₹${total} ✅ Sent to Kitchen!`);
                              }}
                            >
                              ⚡ Reconcile &amp; Send to Kitchen
                            </button>
                          </div>
                        ) : (
                          <div style={{ marginTop: '8px', display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn ghost"
                              style={{ fontSize: '11px', padding: '4px 10px' }}
                              onClick={() => {
                                confirmPrepaidOrder(o.id, 'Cash');
                                say(`Tagged Counter ${o.counterNo} as Cash Paid ✅`);
                              }}
                            >
                              Paid in Cash
                            </button>
                            <button
                              type="button"
                              className="btn"
                              style={{ fontSize: '11px', padding: '4px 10px' }}
                              onClick={() => {
                                confirmPrepaidOrder(o.id, 'UPI');
                                say(`Force Confirmed Counter ${o.counterNo} ✅`);
                              }}
                            >
                              Confirm Paid
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div style={{ marginBottom: '12px' }}>
            <input
              type="text"
              className="inp"
              placeholder="🔍 Search Counter # (e.g. C1), Table, or Mobile..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '100%', fontSize: '13px' }}
            />
          </div>

      {filteredOrders.length === 0 ? (
        <div
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            background: 'rgba(16, 185, 129, 0.08)',
            borderRadius: '12px',
            border: '1px dashed rgba(16, 185, 129, 0.3)',
          }}
        >
          <div style={{ fontSize: '28px', marginBottom: '6px' }}>✅</div>
          <b style={{ color: '#10b981' }}>All Prepaid Orders Verified!</b>
          <p className="mu" style={{ fontSize: '12px', margin: '4px 0 0' }}>
            {searchQuery
              ? `No pending prepaid orders match "${searchQuery}".`
              : 'New customer prepaid orders will appear here for verification before entering the kitchen.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {sortedOrders.map((o) => {
            let subtotal = 0;
            S.menu.forEach((m) => {
              const q = o.it[m.id] || 0;
              if (q > 0) subtotal += (o.prices?.[m.id] ?? m.p) * q;
            });
            const gst = gstEnabled ? Math.round((subtotal * gstRate) / 100) : 0;
            const total = subtotal + gst;

            const upiUri = hasValidUpi
              ? buildUpiUri({
                  upiId,
                  payeeName: upiName,
                  amount: total,
                  note: `Counter ${o.counterNo} Round ${o.round}`,
                })
              : '';
            const waText = encodeURIComponent(
              `Hello! Your order for Counter ${o.counterNo} (Table ${o.table}) at ${upiName} is ready for payment.\n\nTotal Payable: ₹${total}\n\nPay via UPI: ${upiUri}\n\nOnce paid, your order goes straight to the chef for cooking!`
            );
            const waLink = `https://wa.me/${o.mob.replace(/[^0-9]/g, '')}?text=${waText}`;
            const currentMethod = methodMap[o.id] || 'UPI';
            const isReported = o.customerPaidReported;

            return (
              <div
                key={o.id}
                style={{
                  background: isReported ? 'rgba(16, 185, 129, 0.08)' : 'rgba(255, 255, 255, 0.04)',
                  border: isReported ? '2px solid #10b981' : '1px solid #f59e0b',
                  borderRadius: '12px',
                  padding: '12px',
                  boxShadow: isReported ? '0 4px 16px rgba(16, 185, 129, 0.25)' : 'none',
                }}
              >
                {isReported && (
                  <div
                    style={{
                      background: '#ecfdf5',
                      border: '1px solid #10b981',
                      borderRadius: '8px',
                      padding: '6px 10px',
                      marginBottom: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '4px',
                    }}
                  >
                    <span style={{ color: '#065f46', fontSize: '11px', fontWeight: 'bold' }}>
                      🔔 CUSTOMER REPORTED PAYMENT · TAP TO APPROVE
                    </span>
                    {o.customerUtr ? (
                      <span style={{ fontSize: '11px', color: '#047857', fontWeight: 600 }}>
                        UTR: <b>{o.customerUtr}</b>
                      </span>
                    ) : (
                      <span style={{ fontSize: '10px', color: '#059669' }}>
                        Customer tapped &quot;I Have Paid&quot;
                      </span>
                    )}
                  </div>
                )}
                <div className="row sp" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <div className="row" style={{ gap: '6px', marginBottom: '4px' }}>
                      <span
                        className="tag"
                        style={{
                          background: '#f59e0b',
                          color: '#000',
                          fontWeight: 'bold',
                          fontSize: '12px',
                        }}
                      >
                        Counter {o.counterNo}
                      </span>
                      <span className="tag" style={{ fontSize: '11px' }}>
                        Table {o.table}
                      </span>
                      <span className="tag" style={{ fontSize: '11px' }}>
                        Round {o.round}
                      </span>
                    </div>
                    <div className="mu" style={{ fontSize: '12px' }}>
                      📱 {o.mob} {o.time ? `· ⏰ ${o.time}` : ''} · via {o.source}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '17px', fontWeight: 'bold', color: '#10b981' }}>
                      ₹{total}
                    </div>
                    {gstEnabled && (
                      <div className="mu" style={{ fontSize: '10px' }}>
                        (Sub ₹{subtotal} + GST ₹{gst})
                      </div>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    margin: '10px 0',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'rgba(0,0,0,0.2)',
                    fontSize: '12px',
                  }}
                >
                  <b style={{ display: 'block', marginBottom: '4px', opacity: 0.9 }}>
                    📋 Order Items to Verify:
                  </b>
                  {S.menu
                    .filter((m) => o.it[m.id])
                    .map((m) => (
                      <div key={m.id} className="row sp" style={{ margin: '2px 0' }}>
                        <span>
                          {m.e} {m.n[S.lang]} × {o.it[m.id]}
                        </span>
                        <span className="mu">₹{(o.prices?.[m.id] ?? m.p) * o.it[m.id]}</span>
                      </div>
                    ))}
                </div>

                {activeQrId === o.id && (
                  <div
                    style={{
                      textAlign: 'center',
                      background: '#fff',
                      padding: '12px',
                      borderRadius: '12px',
                      margin: '10px 0',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                    }}
                  >
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(upiUri)}`}
                      alt="Scan to Pay QR"
                      style={{ width: '180px', height: '180px', margin: '0 auto', display: 'block' }}
                    />
                    <div style={{ color: '#111', fontSize: '12px', fontWeight: 600, marginTop: '6px' }}>
                      Ask Customer to Scan &amp; Pay ₹{total}
                    </div>
                    <div style={{ color: '#666', fontSize: '11px', marginTop: '2px' }}>
                      GPay / PhonePe / Paytm / BHIM
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                  <button
                    type="button"
                    className="chip"
                    style={{
                      background: activeQrId === o.id ? 'var(--pk)' : 'rgba(255,255,255,0.08)',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                    onClick={() => setActiveQrId(activeQrId === o.id ? null : o.id)}
                  >
                    📱 {activeQrId === o.id ? 'Hide QR' : 'Show QR to Customer'}
                  </button>

                  <button
                    type="button"
                    className="chip"
                    style={{
                      background: 'rgba(37, 211, 102, 0.2)',
                      color: '#25D366',
                      border: '1px solid #25D366',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '12px',
                    }}
                    onClick={async () => {
                      const plainText = `Hello! Your order for Counter ${o.counterNo} (Table ${o.table}) at ${upiName} is ready for payment.\n\nTotal Payable: ₹${total}\n\nPay via UPI: ${upiUri}\n\nOnce paid, your order goes straight to the chef for cooking!`;
                      if (o.mob && S.googleConfig.whatsappDirectEnabled !== false) {
                        say('Sending WhatsApp pay link in background... ⏳');
                        const res = await sendDirectWhatsAppMessage({
                          to: o.mob,
                          text: plainText,
                          gatewayUrl: S.googleConfig.whatsappGatewayUrl,
                          sessionId: activeWorkspaceSlug,
                          defaultCountryCode: S.cc,
                        });
                        if (res.ok) {
                          say(`Pay link sent directly to ${o.mob} via background WhatsApp ✅`);
                          return;
                        }
                      }
                      window.open(waLink, '_blank', 'noopener,noreferrer');
                    }}
                  >
                    💬 WhatsApp Pay Link
                  </button>

                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <select
                      className="inp"
                      style={{ padding: '4px 6px', fontSize: '11px', width: 'auto' }}
                      value={currentMethod}
                      onChange={(e) =>
                        setMethodMap((prev) => ({
                          ...prev,
                          [o.id]: e.target.value as PaymentMethod,
                        }))
                      }
                    >
                      <option value="UPI">UPI</option>
                      <option value="Cash">Cash</option>
                      <option value="Card">Card</option>
                    </select>

                    <button
                      type="button"
                      className="btn"
                      style={{
                        background: 'linear-gradient(135deg, #10b981, #059669)',
                        padding: '6px 14px',
                        fontSize: '13px',
                        fontWeight: 'bold',
                      }}
                      onClick={() => {
                        confirmPrepaidOrder(o.id, currentMethod);
                        say(`Verified payment for Counter ${o.counterNo} via ${currentMethod} ✅`);
                      }}
                    >
                      ✅ Tag as Paid &amp; Send to Kitchen
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
}

export function LiveAndPendingBillsCard() {
  const { S, total, pushWaiter, paySamp } = useTadka();
  const live =
    S.sess && !S.paid
      ? [
          {
            id: S.sess.id,
            no: S.sess.pend ? 'Pending' : S.sess.no,
            t: S.activeTable,
            a: total(),
            s: getSessionRowStatus(S),
            mob: S.sess.mob || S.me.mob,
            me: true,
            i: -1,
          },
        ]
      : [];

  // Also include open sessions from other logged-in customer accounts stored in sessionsByUser
  const otherUserOpenRows = Object.entries(S.sessionsByUser || {})
    .filter(
      ([mobKey, snap]) =>
        snap.sess &&
        !snap.paid &&
        snap.sess.id !== S.sess?.id &&
        mobKey !== '__guest__'
    )
    .map(([mobKey, snap], idx) => {
      const subVal = getSubtotal(S.menu, snap.cart);
      const discVal = getDiscount(subVal, snap.reel, snap.review);
      const totVal = getTotal(subVal, discVal);
      return {
        id: snap.sess!.id,
        no: snap.sess!.pend ? 'Pending' : snap.sess!.no,
        t: snap.sess!.table || S.activeTable,
        a: totVal,
        s: snap.billSrc === 'waiter' ? 'Bill pushed' : 'In kitchen',
        mob: snap.sess!.mob || mobKey,
        me: false,
        i: -100 - idx,
      };
    });

  const rows = [
    ...live,
    ...otherUserOpenRows,
    ...S.samp.map((x, i) => ({ ...x, me: false, i })),
  ];

  const pendingTotal = rows.reduce((a, x) => a + x.a, 0);
  const paidTodayTotal =
    S.hist.reduce((a, x) => a + x.a, 0) + S.spaid;

  return (
    <div className="card">
      <h3>📋 Live and pending bills</h3>
      <div className="pts" style={{ margin: '8px 0' }}>
        <div>
          <div className="mu">Pending</div>
          <div className="big">₹{pendingTotal}</div>
        </div>
        <div>
          <div className="mu">Paid today</div>
          <div className="big">₹{paidTodayTotal}</div>
        </div>
      </div>

      {rows.length ? (
        rows.map((x, idx) => (
          <div
            key={x.id || idx}
            className="line"
            style={{ alignItems: 'center' }}
          >
            <span>
              {x.no} · Table {x.t}
              <br />
              <span className="mu">
                {x.s}
                {x.mob ? ` · ${x.mob}` : ''}
              </span>
            </span>
            <span className="row">
              <b>₹{x.a}</b>
              {x.me ? (
                S.billSrc ? null : (
                  <button
                    className="chip on"
                    onClick={() => pushWaiter()}
                  >
                    Push bill
                  </button>
                )
              ) : (
                <button
                  className="chip on"
                  onClick={() => paySamp(x.i)}
                >
                  Tag paid
                </button>
              )}
            </span>
          </div>
        ))
      ) : (
        <p className="mu">No open bills.</p>
      )}

      {S.hist.slice(0, 3).map((x, idx) => (
        <div key={x.id || idx} className="line">
          <span className="mu">
            ₹{x.a} · {x.m}
          </span>
          <span className="tag ok">✅ Paid</span>
        </div>
      ))}
    </div>
  );
}

export function CounterNumbersModeCard() {
  const { S, setMode, reissueNumber, assignNo, updateState, say } = useTadka();
  const bizDate = S.counterBusinessDate || getCurrentBusinessDate();

  return (
    <div className="card">
      <div className="row sp">
        <h3>🎟️ Day-wise Counter Numbers</h3>
        <span className="tag ok">📅 {bizDate}</span>
      </div>
      <div className="row sp" style={{ marginTop: '6px' }}>
        <span className="mu">
          Next Auto Counter: <b>C{S.ctr}</b> · Issued today:{' '}
          <b>{S.usedCountersToday?.length || 0}</b>
        </span>
        <button
          className="chip"
          style={{ fontSize: '12px', padding: '4px 10px' }}
          onClick={() => {
            const today = getCurrentBusinessDate();
            updateState((p) => ({
              ...p,
              ctr: 1,
              counterBusinessDate: today,
              usedCountersToday: [],
            }));
            say(`Reset counter sequence to C1 for ${today} ✅`);
          }}
        >
          🔄 Reset Day to C1
        </button>
      </div>
      <div className="row" style={{ marginTop: '8px' }}>
        <button
          className={`chip ${S.cmode === 'auto' ? 'on' : ''}`}
          onClick={() => setMode('auto')}
        >
          Auto (C1, C2…)
        </button>
        <button
          className={`chip ${S.cmode === 'manual' ? 'on' : ''}`}
          onClick={() => setMode('manual')}
        >
          Manual
        </button>
      </div>
      <p className="mu" style={{ marginTop: '8px' }}>
        {S.cmode === 'auto'
          ? `Automatically assigns C1, C2, C3… per business day (${bizDate}, resets at 4 AM). Next up: C${S.ctr}.`
          : 'Staff give each customer a number (waiter, owner or reception). The customer enters it in the app, or staff assign it here.'}
      </p>
      {S.sess && !S.sess.pend && (
        <>
          <p className="mu" style={{ marginTop: '8px' }}>
            Table {S.activeTable} already has {S.sess.no}. The mode applies to
            new sessions.
          </p>
          <button className="btn ghost" onClick={reissueNumber}>
            Re-issue number ({S.cmode})
          </button>
        </>
      )}
      {S.sess && S.sess.pend && (
        <>
          <p style={{ marginTop: '8px' }}>
            ⏳ Table {S.activeTable} is waiting for a number.
          </p>
          <button className="btn" onClick={assignNo}>
            Assign C{S.ctr}
          </button>
        </>
      )}
    </div>
  );
}

export function BillForOpenSessionCard() {
  const { S, total, sub, pushWaiter, cancelWaiter } = useTadka();
  const [omobInput, setOmobInput] = useState('');

  if (S.billSrc !== 'waiter' && S.status && !S.paid && S.cashReq) {
    return (
      <div className="card">
        <h3>🧾 Table {S.activeTable} · cash request</h3>
        <p className="mu">Customer will pay ₹{total()} at the counter.</p>
        <TagOfflinePaidWidget />
      </div>
    );
  }

  if (S.billSrc === 'waiter') {
    return (
      <div className="card">
        <h3>🧾 Bill pushed · Table {S.activeTable}</h3>
        <p style={{ margin: '8px 0' }}>
          {S.paid
            ? `✅ Paid ₹${total()} via ${S.pm}.${
                S.wab
                  ? ` Receipt sent on WhatsApp${
                      S.sess && S.sess.mob
                        ? ` to ${S.sess.mob}`
                        : ' once a number is added'
                    }.`
                  : ' WhatsApp bill is switched off.'
              }`
            : `📲 Bill of ₹${total()} pushed to the customer. Waiting for payment…`}
        </p>
        {!S.paid && (
          <>
            <TagOfflinePaidWidget />
            <button
              className="btn ghost"
              style={{ marginTop: '10px' }}
              onClick={cancelWaiter}
            >
              Recall bill
            </button>
          </>
        )}
      </div>
    );
  }

  const cartItemCount = Object.values(S.cart).reduce((a, b) => a + b, 0);

  return (
    <div className="card">
      <h3>🧾 Bill for open session</h3>
      {S.sess ? (
        <>
          <p className="mu" style={{ margin: '6px 0' }}>
            Counter {S.sess.pend ? 'pending' : S.sess.no} · Table{' '}
            {S.activeTable}
          </p>
          {S.menu
            .filter((m) => S.cart[m.id])
            .map((m) => (
              <div key={m.id} className="line">
                <span>
                  {m.e} {m.n.en} × {S.cart[m.id]}
                </span>
                <span>₹{m.p * S.cart[m.id]}</span>
              </div>
            ))}
          <div className="line tot">
            <span>{cartItemCount} items</span>
            <span>₹{sub()}</span>
          </div>
        </>
      ) : (
        <p className="mu">
          No open session. Orders booked by the waiter or the customer appear
          here.
        </p>
      )}

      {S.sess && S.sess.mob ? (
        <p className="mu">Send to: {S.sess.mob} (WhatsApp)</p>
      ) : (
        <>
          <p className="mu" style={{ margin: '8px 0' }}>
            Customer WhatsApp number with country code. They see the bill after
            login.
          </p>
          <CountryCodeMobileInput
            id="omob"
            value={omobInput}
            onChange={setOmobInput}
          />
        </>
      )}

      <button
        className="btn"
        disabled={!S.sess}
        onClick={() => pushWaiter(omobInput)}
      >
        Push bill to customer
      </button>
    </div>
  );
}

function CollapsibleSection({
  title,
  badge,
  isOpen,
  onToggle,
  wrapInCard = true,
  children,
}: {
  title: string;
  badge?: string;
  isOpen: boolean;
  onToggle: () => void;
  wrapInCard?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="card">
      <button
        type="button"
        onClick={onToggle}
        className="row sp"
        style={{
          width: '100%',
          background: 'none',
          border: 0,
          color: 'inherit',
          padding: 0,
          cursor: 'pointer',
          textAlign: 'left',
          font: 'inherit',
        }}
      >
        <span className="row" style={{ gap: '8px' }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          {badge && (
            <span className="tag" style={{ fontSize: '11px' }}>
              {badge}
            </span>
          )}
        </span>
        <span className="chip" style={{ fontSize: '11px', padding: '3px 9px' }}>
          {isOpen ? '▲ Collapse' : '▼ Expand'}
        </span>
      </button>
      {isOpen && (
        <div
          style={{
            marginTop: '10px',
            paddingTop: wrapInCard ? '10px' : 0,
            borderTop: wrapInCard ? '1px dashed #382562' : 'none',
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function RewardRulesMasterContent() {
  const { S, saveGoogleConfig, syncToGoogleSheets, say } = useTadka();
  const [rewardRulesInput, setRewardRulesInput] = useState<RewardRulesConfig>(
    S.googleConfig.rewardRules || DEFAULT_REWARD_RULES
  );

  return (
    <>
      <p className="mu" style={{ margin: '0 0 10px', fontSize: '12px' }}>
        Configure minimum bill conditions, star targets, free rewards, coupon
        codes, referral codes, and social/review discounts.
      </p>

      <div
        style={{
          padding: '10px',
          borderRadius: '10px',
          background: 'var(--bg)',
          border: '1px solid #382562',
          marginBottom: '10px',
        }}
      >
        <b>⭐ Stars &amp; Free Item Rules</b>
        <div className="row" style={{ gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '130px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Min Bill ₹ for 1 Star (0 = any bill)
            </div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.minBillForStar}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  minBillForStar: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '130px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Stars Needed for Free Reward
            </div>
            <input
              type="number"
              min="1"
              max="20"
              value={rewardRulesInput.starsTarget}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  starsTarget: Math.max(1, Number(e.target.value) || 5),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
        </div>
        <div className="row" style={{ gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <div style={{ flex: 2, minWidth: '160px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Free Reward Name
            </div>
            <input
              value={rewardRulesInput.starFreeRewardLabel}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  starFreeRewardLabel: e.target.value,
                }))
              }
              placeholder="Free Dessert (Gulab Jamun)"
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '100px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Free Value (₹ Off)
            </div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.starFreeValueInr}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  starFreeValueInr: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
        </div>
      </div>

      <div
        style={{
          padding: '10px',
          borderRadius: '10px',
          background: 'var(--bg)',
          border: '1px solid #382562',
          marginBottom: '10px',
        }}
      >
        <b>🎟️ Promo Coupon Code</b>
        <div className="row" style={{ gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '120px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>Coupon Code</div>
            <input
              value={rewardRulesInput.couponCode}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  couponCode: e.target.value.toUpperCase(),
                }))
              }
              placeholder="TADKA50"
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>Type</div>
            <select
              value={rewardRulesInput.couponType}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  couponType: e.target.value === 'percent' ? 'percent' : 'flat',
                }))
              }
              className="sel-cc"
              style={{ width: '100%' }}
            >
              <option value="flat">₹ Flat Off</option>
              <option value="percent">% Off</option>
            </select>
          </div>
        </div>
        <div className="row" style={{ gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Discount ({rewardRulesInput.couponType === 'percent' ? '%' : '₹'})
            </div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.couponValue}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  couponValue: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '120px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Min Bill ₹ (0 = any)
            </div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.couponMinBill}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  couponMinBill: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
        </div>
      </div>

      <div
        style={{
          padding: '10px',
          borderRadius: '10px',
          background: 'var(--bg)',
          border: '1px solid #382562',
          marginBottom: '10px',
        }}
      >
        <b>🤝 Referral Free / Discount Code</b>
        <div className="row" style={{ gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>Referral Code</div>
            <input
              value={rewardRulesInput.referralCode}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  referralCode: e.target.value.toUpperCase(),
                }))
              }
              placeholder="FRIEND50"
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '90px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>₹ Off</div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.referralDiscountInr}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  referralDiscountInr: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '90px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>Min Bill ₹</div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.referralMinBill}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  referralMinBill: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
        </div>
      </div>

      <div
        style={{
          padding: '10px',
          borderRadius: '10px',
          background: 'var(--bg)',
          border: '1px solid #382562',
          marginBottom: '10px',
        }}
      >
        <b>📣 Social Media &amp; Google Review Rewards</b>
        <div className="row" style={{ gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>Review ₹ Off</div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.reviewDiscountInr}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  reviewDiscountInr: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>Review Min Bill ₹</div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.reviewMinBill}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  reviewMinBill: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>Reel % Off</div>
            <input
              type="number"
              min="0"
              max="100"
              value={rewardRulesInput.reelDiscountPercent}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  reelDiscountPercent: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
        </div>
        <div className="row" style={{ gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Social Share Bonus Pts
            </div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.socialSharePoints}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  socialSharePoints: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div style={{ flex: 1, minWidth: '110px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Social Share ₹ Off
            </div>
            <input
              type="number"
              min="0"
              value={rewardRulesInput.socialShareDiscountInr}
              onChange={(e) =>
                setRewardRulesInput((p) => ({
                  ...p,
                  socialShareDiscountInr: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
        </div>
      </div>

      <button
        className="btn alt"
        onClick={async () => {
          const nextCfg = { rewardRules: rewardRulesInput };
          saveGoogleConfig(nextCfg);
          await syncToGoogleSheets(nextCfg);
          say('Reward, Coupon & Star rules saved & synced ✅');
        }}
      >
        Save &amp; Sync Reward Rules
      </button>
    </>
  );
}

function RewardApprovalsSection({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: () => void;
}) {
  const {
    S,
    proofSubmissions,
    decideSocialProof,
    pullFromGoogleSheets,
    updateState,
  } = useTadka();

  const pendingProofs = proofSubmissions.filter((p) => p.status === 'PENDING');
  const decidedProofs = proofSubmissions
    .filter((p) => p.status !== 'PENDING')
    .slice(0, 10);
  const pendingCount = pendingProofs.length + (S.reel === 'wait' ? 1 : 0);

  return (
    <CollapsibleSection
      title="🎬 Reward Approvals"
      badge={pendingCount > 0 ? `${pendingCount} pending` : undefined}
      isOpen={isOpen}
      onToggle={() => {
        if (!isOpen) pullFromGoogleSheets();
        onToggle();
      }}
    >
      <div className="row sp" style={{ marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
        <span className="mu" style={{ fontSize: '12px' }}>
          Verify customer Reels, Posts &amp; Google Reviews before releasing rewards
        </span>
        <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
          <a
            href="https://business.facebook.com/latest/inbox/all"
            target="_blank"
            rel="noreferrer"
            className="chip"
            style={{ fontSize: '11px', textDecoration: 'none' }}
          >
            🔔 Meta Business Suite ↗
          </a>
          {S.googleConfig.googleReviewUrl && (
            <a
              href={S.googleConfig.googleReviewUrl}
              target="_blank"
              rel="noreferrer"
              className="chip"
              style={{ fontSize: '11px', textDecoration: 'none' }}
            >
              ⭐ Google Reviews ↗
            </a>
          )}
          <button
            type="button"
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => pullFromGoogleSheets()}
          >
            🔄 Refresh Queue
          </button>
        </div>
      </div>

      {S.reel === 'wait' && (
        <div
          className="row sp"
          style={{
            marginBottom: '8px',
            padding: '8px 10px',
            borderRadius: '8px',
            background: 'rgba(255,255,255,0.05)',
          }}
        >
          <span>
            🎬 Table {S.activeTable} reel
            {S.reelCaption ? ` (“${S.reelCaption}”)` : ''}
          </span>
          <button
            className="chip on"
            onClick={() => updateState((p) => ({ ...p, reel: 'ok' }))}
          >
            Approve 10%
          </button>
        </div>
      )}

      {pendingProofs.length === 0 && decidedProofs.length === 0 && S.reel !== 'wait' && (
        <p className="mu">
          No customer proof submissions yet. When a customer submits a Reel/Post link or Google Reviewer name, it will appear here.
        </p>
      )}

      {pendingProofs.length > 0 && (
        <div style={{ display: 'grid', gap: '8px', marginBottom: '10px' }}>
          {pendingProofs.map((p) => (
            <div
              key={p.id}
              style={{
                padding: '10px',
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(251,191,36,0.35)',
              }}
            >
              <div className="row sp" style={{ marginBottom: '4px', gap: '8px' }}>
                <strong style={{ fontSize: '13px' }}>
                  {p.kind === 'review' ? '⭐ Google Review' : `🎬 ${p.platform}`}
                </strong>
                <span className="mu" style={{ fontSize: '11px' }}>
                  Counter {p.counterNo || '—'} · {p.customerMob || 'Guest'}
                </span>
              </div>
              {p.note && (
                <div style={{ fontSize: '12px', marginBottom: '4px' }}>
                  Note: {p.note}
                </div>
              )}
              {p.proofUrl && (
                <div style={{ marginBottom: '8px' }}>
                  <a
                    href={p.proofUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#93c5fd', fontSize: '12px', wordBreak: 'break-all' }}
                  >
                    🔗 Open Customer Proof ({p.proofUrl}) ↗
                  </a>
                </div>
              )}
              <div className="row" style={{ flexWrap: 'wrap', gap: '6px' }}>
                <button
                  type="button"
                  className="chip on"
                  onClick={() => decideSocialProof(p.id, 'APPROVED', 'COUPON')}
                >
                  🎟️ Approve Coupon
                </button>
                <button
                  type="button"
                  className="chip on"
                  onClick={() => decideSocialProof(p.id, 'APPROVED', 'STAR')}
                >
                  ⭐ Approve +1 Star
                </button>
                <button
                  type="button"
                  className="chip on"
                  onClick={() => decideSocialProof(p.id, 'APPROVED', 'DISCOUNT')}
                >
                  💸 Approve Discount
                </button>
                <button
                  type="button"
                  className="chip"
                  style={{ borderColor: 'rgba(248,113,113,0.5)' }}
                  onClick={() => decideSocialProof(p.id, 'REJECTED')}
                >
                  ❌ Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {decidedProofs.length > 0 && (
        <div style={{ marginTop: '8px' }}>
          <div className="mu" style={{ fontSize: '11px', marginBottom: '6px' }}>
            Recent Decisions
          </div>
          <div style={{ display: 'grid', gap: '5px' }}>
            {decidedProofs.map((p) => (
              <div
                key={p.id}
                className="row sp"
                style={{
                  fontSize: '11px',
                  padding: '6px 8px',
                  borderRadius: '8px',
                  background: 'rgba(0,0,0,0.2)',
                  gap: '8px',
                }}
              >
                <span style={{ minWidth: 0 }}>
                  <strong>{p.kind === 'review' ? '⭐ Google' : p.platform}</strong>
                  {' · '}
                  {p.customerMob || 'Guest'}
                  {p.note ? ` (${p.note})` : ''}
                </span>
                <span className={`chip ${p.status === 'APPROVED' ? 'on' : ''}`} style={{ fontSize: '10px' }}>
                  {p.status === 'APPROVED'
                    ? `✅ ${p.rewardType || 'APPROVED'}${p.rewardValue ? ` (${p.rewardValue})` : ''}`
                    : '❌ REJECTED'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
}

function CustomerGuideNotesContent() {
  const { S, say } = useTadka();
  const brandName = (S.googleConfig.restaurantName || '').trim() || 'Tadka Truck';

  const guideSummaryText =
    `📱 *How to Order & Earn Rewards at ${brandName}*\n\n` +
    `1️⃣ *Scan & Pick Dishes (Menu Tab):* Scan the Table QR code, switch your preferred language or dietary filter (Veg / Jain), tap ADD + on dishes, and tap Place Order.\n` +
    `2️⃣ *Track & Add More Rounds (Order Tab):* Get your Counter Number (e.g. C1). You can order more dishes anytime during your visit under the same Counter Number, or invite friends at your table to club orders together.\n` +
    `3️⃣ *Earn Stars, Coupons & Discounts (Rewards Tab):* Earn 1 Star on qualifying bills toward a free reward! Share a Reel/Story/Status or post a Google Review and submit a 1-tap screenshot, @handle, or tap Verify at Counter for Admin approval.\n` +
    `4️⃣ *Pay or Split Bill (Bill Tab):* View your itemized GST bill, apply any coupon/referral code, split the bill with friends, and pay via 0%-fee UPI QR or Cash/Card at the counter.`;

  return (
    <div style={{ fontSize: '12px', lineHeight: 1.6 }}>
      <p className="mu" style={{ margin: '0 0 8px' }}>
        Complete step-by-step guide of how guests use the 4 Customer tabs (
        <b>Menu</b>, <b>Order</b>, <b>Rewards</b>, and <b>Bill</b>). Share this
        with staff or guests:
      </p>
      <ol style={{ margin: '0 0 10px', paddingLeft: '18px' }}>
        <li>
          <b>🍽️ Menu Tab (Scan, Filter &amp; Order):</b> Guests scan the Table
          QR code, choose their language (English / Hindi / Gujarati / custom)
          and dietary filter (<code>🌱 Veg</code>, <code>🙏 Jain</code>, etc.),
          search or browse categories, tap <b>ADD +</b>, and tap{' '}
          <b>Place Order</b> from the floating bottom cart bar.
        </li>
        <li>
          <b>🧾 Order Tab (Live Kitchen Status &amp; Group Ordering):</b> Guests
          receive a single <b>Counter Number</b> (e.g. <code>C1</code>) for their
          entire visit. They see live status (
          <i>
            Waiting for Waiter Approval (if enabled) → Received → Cooking →
            Ready → Delivered
          </i>
          ), can order additional rounds anytime before paying, and can invite
          tablemates by mobile number so everyone&apos;s orders club into one
          bill.
        </li>
        <li>
          <b>🎁 Rewards Tab (Stars, Reels &amp; Google Reviews):</b> Guests track
          their loyalty stars toward a free dish, scratch reward cards after
          payment, and submit social media Reel/Story/WhatsApp Status or Google
          Review proof via <b>📸 1-Tap Screenshot</b>, <b>@handle/link</b>, or{' '}
          <b>⚡ Verify at Counter</b>. Once approved in{' '}
          <b>🎬 Reward Approvals</b>, their Coupon, +1 Star, or Discount unlocks
          automatically.
        </li>
        <li>
          <b>💳 Bill Tab (GST Bill, Split &amp; Payment):</b> Guests inspect
          their itemized bill (with automatic discounts &amp; GST breakdown),
          split the bill equally by number of people, and pay via{' '}
          <b>Direct UPI QR</b>, <b>Card / Net Banking</b>, or{' '}
          <b>Cash at Counter</b>, then download their PDF tax receipt or receive
          it on WhatsApp.
        </li>
      </ol>
      <button
        type="button"
        className="chip on"
        style={{ fontSize: '11px' }}
        onClick={() => {
          navigator.clipboard?.writeText(guideSummaryText);
          say('Customer Ordering Guide copied to clipboard 📋');
        }}
      >
        📋 Copy Customer Guide for Staff / WhatsApp
      </button>
    </div>
  );
}

export function OwnerPortalView() {
  const { S, sheetOrdersToday, saveGoogleConfig, syncToGoogleSheets, updateState, say } = useTadka();
  const [offerMsg, setOfferMsg] = useState(
    '🔥 We miss you at Tadka Truck! Show this WhatsApp message today for 15% OFF your order + a free Gulab Jamun! 🍮'
  );
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    ownerGuide: false,
    customerGuide: false,
    billingWorkflow: false,
    prepaidQueue: true,
    bills: true,
    counter: false,
    openSession: false,
    rewards: false,
    rewardMaster: false,
    bestsellers: false,
    growth: false,
    offer: false,
    storage: false,
  });

  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const setAllOwner = (val: boolean) =>
    setOpenSections({
      ownerGuide: val,
      customerGuide: val,
      billingWorkflow: val,
      bills: val,
      counter: val,
      openSession: val,
      rewards: val,
      rewardMaster: val,
      bestsellers: val,
      growth: val,
      offer: val,
      storage: val,
    });

  const bestSellers: [string, number][] = [
    ['Paneer Kathi Roll', 90],
    ['Smash Burger', 70],
    ['Mango Cooler', 55],
  ];

  return (
    <>
      <div
        className="hero"
        style={{ background: 'linear-gradient(135deg,#5cf2c0,#3aa8ff)' }}
      >
        <h1>Today ₹18,420</h1>
        <p>64 orders · 38% repeat customers</p>
      </div>

      <div className="row sp" style={{ marginBottom: '10px' }}>
        <span className="mu" style={{ fontSize: '12px' }}>
          Tap any section to expand or collapse
        </span>
        <div className="row" style={{ gap: '6px' }}>
          <button
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => setAllOwner(true)}
          >
            Expand All
          </button>
          <button
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => setAllOwner(false)}
          >
            Collapse All
          </button>
        </div>
      </div>

      <CollapsibleSection
        title="📘 Owner Portal &amp; Daily Operations Guide Notes"
        badge="Guide"
        isOpen={!!openSections.ownerGuide}
        onToggle={() => toggleSection('ownerGuide')}
      >
        <ol style={{ margin: '0', paddingLeft: '18px', fontSize: '12px', lineHeight: 1.6 }}>
          <li>
            <b>💳 Live &amp; Pending Bills:</b> Monitor today&apos;s live
            orders, filter by business date, counter, table, or customer mobile,
            and tag offline <b>Cash / Card / UPI</b> payments as Paid.
          </li>
          <li>
            <b>⚡ Billing Model &amp; 🛎️ Postpaid Waiter Approval Mode:</b>{' '}
            Switch between <b>Postpaid</b> (cook first, pay at exit) and{' '}
            <b>Prepaid</b> (pay before cooking). Under <b>Postpaid</b>, you can
            check <b>Waiter Approval Mode</b> so customer QR orders go to the{' '}
            <b>Waiter&apos;s ✅ Approvals</b> tab first — only after the waiter
            approves does the order enter the <b>Chef KDS</b>.
          </li>
          <li>
            <b>🎟️ Counter Number Mode (Auto vs Manual):</b> Use <b>Auto</b> (
            <code>C1, C2...</code>, resets daily at 4:00 AM) for fast QR
            self-ordering, or switch to <b>Manual</b> if staff issue handwritten
            token numbers.
          </li>
          <li>
            <b>🎬 Reward Approvals:</b> Inspect customer Reel/Story/Status and
            Google Review proofs (tap <b>🔔 Meta Business Suite ↗</b> or open
            their uploaded screenshot) and release a <b>Coupon</b>,{' '}
            <b>+1 Star</b>, or <b>Discount</b>.
          </li>
          <li>
            <b>🎁 Rewards, Discounts, Coupons &amp; Stars Master:</b> Set the
            minimum bill for earning stars, star target for free items, promo
            coupon codes, referral discounts, and review/reel discount rules.
          </li>
          <li>
            <b>📈 Repeat Customer Growth &amp; 💬 WhatsApp Offers:</b> View your
            top repeat customers and send 1-tap promotional WhatsApp messages to
            captured guest phone numbers.
          </li>
        </ol>
      </CollapsibleSection>

      <CollapsibleSection
        title="📱 Customer Ordering &amp; App Guide Notes"
        badge="Customer Flow"
        isOpen={!!openSections.customerGuide}
        onToggle={() => toggleSection('customerGuide')}
      >
        <CustomerGuideNotesContent />
      </CollapsibleSection>

      <CollapsibleSection
        title="⚡ Restaurant Billing Model (Prepaid vs Postpaid)"
        badge={S.googleConfig.billingModel === 'prepaid' ? '⚡ Prepaid (Pay First)' : '🍽️ Postpaid (Dine-in)'}
        isOpen={!!openSections.billingWorkflow}
        onToggle={() => toggleSection('billingWorkflow')}
      >
        <p className="mu" style={{ margin: '0 0 10px', fontSize: '12px' }}>
          Switch between <b>Postpaid</b> (cook first, collect bill after eating) and <b>Prepaid</b> (verify &amp; collect payment before food enters kitchen).
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
          <button
            type="button"
            className={`chip ${S.googleConfig.billingModel !== 'prepaid' ? 'on' : ''}`}
            style={{
              padding: '10px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '4px',
              borderRadius: '10px',
            }}
            onClick={async () => {
              saveGoogleConfig({ billingModel: 'postpaid' });
              await syncToGoogleSheets({ billingModel: 'postpaid' });
              say('Billing model set to Postpaid (Dine-in) ✅');
            }}
          >
            <span style={{ fontWeight: 'bold' }}>🍽️ Postpaid</span>
            <span style={{ fontSize: '10px', opacity: 0.8 }}>Pay after eating</span>
          </button>
          <button
            type="button"
            className={`chip ${S.googleConfig.billingModel === 'prepaid' ? 'on' : ''}`}
            style={{
              padding: '10px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '4px',
              borderRadius: '10px',
            }}
            onClick={async () => {
              saveGoogleConfig({ billingModel: 'prepaid' });
              await syncToGoogleSheets({ billingModel: 'prepaid' });
              say('Billing model set to Prepaid (Pay First) ✅');
            }}
          >
            <span style={{ fontWeight: 'bold' }}>⚡ Prepaid</span>
            <span style={{ fontSize: '10px', opacity: 0.8 }}>Pay before cooking</span>
          </button>
        </div>

        {S.googleConfig.billingModel !== 'prepaid' && (
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: '10px',
              background: S.googleConfig.postpaidWaiterApproval
                ? 'rgba(16, 185, 129, 0.14)'
                : 'rgba(255,255,255,0.03)',
              border: S.googleConfig.postpaidWaiterApproval
                ? '1px solid #10b981'
                : '1px solid #333',
              cursor: 'pointer',
              marginTop: '6px',
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(S.googleConfig.postpaidWaiterApproval)}
              onChange={async (e) => {
                const enabled = e.target.checked;
                saveGoogleConfig({ postpaidWaiterApproval: enabled });
                await syncToGoogleSheets({ postpaidWaiterApproval: enabled });
                say(
                  enabled
                    ? 'Postpaid Waiter Approval Mode enabled ✅ (Orders require waiter approval before Chef)'
                    : 'Postpaid Waiter Approval Mode disabled (Orders go directly to Chef)'
                );
              }}
              style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#10b981' }}
            />
            <div>
              <div style={{ fontWeight: 'bold', fontSize: '13px' }}>
                🛎️ Waiter Approval Mode (Postpaid)
              </div>
              <div className="mu" style={{ fontSize: '11px', marginTop: '2px' }}>
                When checked, customer postpaid orders go to the <b>Waiter Approval Queue</b> first. Only after the waiter approves will the order move to the <b>Chef KDS</b>.
              </div>
            </div>
          </label>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="⚡ Live Bank Auto-Reconciliation & Queue (GPay vs Bills)"
        badge="Live Matcher"
        isOpen={!!openSections.prepaidQueue}
        onToggle={() => toggleSection('prepaidQueue')}
        wrapInCard={false}
      >
        <PendingPrepaidOrdersQueue />
      </CollapsibleSection>

      <CollapsibleSection
        title="💳 Live & Pending Bills"
        isOpen={!!openSections.bills}
        onToggle={() => toggleSection('bills')}
        wrapInCard={false}
      >
        <LiveAndPendingBillsCard />
      </CollapsibleSection>

      <CollapsibleSection
        title="🎟️ Counter Numbers Mode"
        badge={S.cmode === 'auto' ? 'Auto' : 'Manual'}
        isOpen={!!openSections.counter}
        onToggle={() => toggleSection('counter')}
        wrapInCard={false}
      >
        <CounterNumbersModeCard />
      </CollapsibleSection>

      <CollapsibleSection
        title="🧾 Bill for Open Session"
        isOpen={!!openSections.openSession}
        onToggle={() => toggleSection('openSession')}
        wrapInCard={false}
      >
        <BillForOpenSessionCard />
      </CollapsibleSection>

      <RewardApprovalsSection
        isOpen={!!openSections.rewards}
        onToggle={() => toggleSection('rewards')}
      />

      <CollapsibleSection
        title="🎁 Rewards, Discounts, Coupons &amp; Stars Master"
        badge={S.googleConfig.rewardRules?.couponCode || DEFAULT_REWARD_RULES.couponCode}
        isOpen={!!openSections.rewardMaster}
        onToggle={() => toggleSection('rewardMaster')}
      >
        <RewardRulesMasterContent />
      </CollapsibleSection>

      <CollapsibleSection
        title="🏆 Best Sellers"
        isOpen={!!openSections.bestsellers}
        onToggle={() => toggleSection('bestsellers')}
      >
        {bestSellers.map(([n, w]) => (
          <React.Fragment key={n}>
            <div className="mu" style={{ marginTop: '8px' }}>
              {n}
            </div>
            <div className="bar" style={{ width: `${w}%` }} />
          </React.Fragment>
        ))}
      </CollapsibleSection>

      <CollapsibleSection
        title="📈 Growth This Week"
        isOpen={!!openSections.growth}
        onToggle={() => toggleSection('growth')}
      >
        <div className="line">
          <span>Google reviews</span>
          <b>+{S.review || S.reviewed ? 24 : 23}</b>
        </div>
        <div className="line">
          <span>Reels posted</span>
          <b>+{S.reel === 'ok' ? 12 : 11}</b>
        </div>
        <div className="line">
          <span>Referrals</span>
          <b>+9</b>
        </div>
        <div className="line">
          <span>Coupons used</span>
          <b>31</b>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="📲 Send WhatsApp Offer"
        isOpen={!!openSections.offer}
        onToggle={() => toggleSection('offer')}
      >
        {(() => {
          const customerMobs = Array.from(
            new Set([
              ...S.hist.map((h) => h.customerMob).filter(Boolean),
              ...sheetOrdersToday
                .map((po) => po.principalMob || po.orderedByMob)
                .filter(Boolean),
            ])
          ).filter(
            (m): m is string =>
              typeof m === 'string' && m !== 'Guest' && /^\+?\d{10,15}$/.test(m)
          );

          return (
            <>
              <div className="row" style={{ flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                <button
                  className="chip"
                  style={{ fontSize: '11px' }}
                  onClick={() =>
                    setOfferMsg(
                      '🔥 We miss you at Tadka Truck! Show this WhatsApp message today for 15% OFF your order + a free Gulab Jamun! 🍮'
                    )
                  }
                >
                  🍮 Miss You 15% Off
                </button>
                <button
                  className="chip"
                  style={{ fontSize: '11px' }}
                  onClick={() =>
                    setOfferMsg(
                      '🎉 Weekend Special at Tadka Truck! Order ₹299+ & get a FREE Mango Masala Cooler 🥤'
                    )
                  }
                >
                  🥤 Free Cooler Combo
                </button>
              </div>
              <textarea
                value={offerMsg}
                onChange={(e) => setOfferMsg(e.target.value)}
                rows={3}
                className="inp"
                style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit' }}
              />
              {customerMobs.length > 0 ? (
                <div style={{ marginTop: '8px' }}>
                  <div className="mu" style={{ fontSize: '12px', marginBottom: '6px' }}>
                    Recent customers ({customerMobs.length}):
                  </div>
                  {customerMobs.slice(0, 10).map((m) => (
                    <div
                      key={m}
                      className="row sp"
                      style={{
                        padding: '6px 8px',
                        borderRadius: '8px',
                        background: 'var(--bg)',
                        marginBottom: '6px',
                      }}
                    >
                      <span style={{ fontSize: '13px' }}>📱 {m}</span>
                      <button
                        className="chip on"
                        style={{ fontSize: '11px' }}
                        onClick={() => {
                          const digits = m.replace(/\D/g, '');
                          window.open(
                            `https://wa.me/${digits}?text=${encodeURIComponent(offerMsg)}`,
                            '_blank',
                            'noopener,noreferrer'
                          );
                          say(`Opening WhatsApp offer for ${m} ✅`);
                        }}
                      >
                        📲 Send WA
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mu" style={{ marginTop: '8px', fontSize: '12px' }}>
                  Customer mobile numbers from paid bills &amp; orders will appear
                  here for 1-tap WhatsApp offers.
                </p>
              )}
            </>
          );
        })()}
      </CollapsibleSection>
    </>
  );
}

function extractGoogleIdFromUrl(raw: string, kind: 'sheet' | 'folder'): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (kind === 'sheet') {
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (m?.[1]) return m[1];
  } else {
    const m = s.match(/\/folders\/([a-zA-Z0-9-_]+)/);
    if (m?.[1]) return m[1];
  }
  return s;
}

export function SuperAdminPortalView() {
  const {
    S,
    activeWorkspaceSlug,
    isSuperAdmin,
    unlockSuperAdmin,
    createAndProvisionWorkspace,
    updateWorkspaceRecord,
    removeWorkspaceRecord,
    syncToGoogleSheets,
    pullFromGoogleSheets,
    checkLogin,
    resetDemoState,
    say,
  } = useTadka();

  const [pinInput, setPinInput] = useState('');
  const [searchClient, setSearchClient] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [wsDefaultStyle, setWsDefaultStyle] = useState<
    'style1' | 'style2' | 'style3' | 'style4' | 'style5' | 'style6'
  >('style2');
  const [wsPlanName, setWsPlanName] = useState<'Starter' | 'Growth' | 'Pro'>('Growth');
  const [wsMonthlyFee, setWsMonthlyFee] = useState('999');
  const [wsOwnerName, setWsOwnerName] = useState('');
  const [wsOwnerMob, setWsOwnerMob] = useState('');
  const [wsSheetRaw, setWsSheetRaw] = useState('');
  const [wsDriveRaw, setWsDriveRaw] = useState('');
  const [wsScriptUrl, setWsScriptUrl] = useState(
    S.googleConfig.appsScriptWebAppUrl || ''
  );
  const [provisioning, setProvisioning] = useState(false);
  const [lastHandoverUrl, setLastHandoverUrl] = useState('');
  const [checkMob, setCheckMob] = useState('');

  const [openSaSections, setOpenSaSections] = useState<Record<string, boolean>>({
    pendingRoadmap: true,
    saGuide: false,
    clients: true,
    addClient: false,
    standalonePack: false,
    storage: false,
    loginTest: false,
    resetDemo: false,
  });
  const [selectedPackSlug, setSelectedPackSlug] = useState<string>('');

  const toggleSaSection = (key: string) =>
    setOpenSaSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const setAllSa = (val: boolean) =>
    setOpenSaSections({
      saGuide: val,
      clients: val,
      addClient: val,
      standalonePack: val,
      storage: val,
      loginTest: val,
      resetDemo: val,
    });

  const registry = S.googleConfig.workspacesRegistry || [];
  const activeCount = registry.filter((w) => (w.status || 'ACTIVE') === 'ACTIVE').length;
  const trialCount = registry.filter((w) => w.status === 'TRIAL').length;
  const suspendedCount = registry.filter((w) => w.status === 'SUSPENDED').length;
  const totalMrr = registry
    .filter((w) => (w.status || 'ACTIVE') === 'ACTIVE')
    .reduce((sum, w) => sum + (Number(w.monthlyFeeInr) || 999), 0);

  const filteredRegistry = registry.filter((w) => {
    if (!searchClient.trim()) return true;
    const q = searchClient.trim().toLowerCase();
    return (
      w.restaurantName.toLowerCase().includes(q) ||
      w.slug.toLowerCase().includes(q) ||
      (w.ownerName || '').toLowerCase().includes(q) ||
      (w.ownerMobile || '').toLowerCase().includes(q)
    );
  });

  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${
          window.location.pathname.includes('/My_Restaurants')
            ? '/My_Restaurants'
            : ''
        }`
      : 'https://pradeepparmar902.github.io/My_Restaurants';

  const masterSheetUrl = S.googleConfig.spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${S.googleConfig.spreadsheetId}/edit`
    : '';

  if (activeWorkspaceSlug !== 'tadka-truck') {
    return (
      <div className="card">
        <h3>🏢 Super Admin Not Available</h3>
        <p className="mu" style={{ margin: '6px 0 10px' }}>
          Super Admin is only accessible on the Master SaaS Platform, not inside individual client restaurant workspaces.
        </p>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="card">
        <h3>🏢 Super Admin Dashboard</h3>
        <p className="mu" style={{ margin: '6px 0 10px' }}>
          Enter your Super Admin PIN (<code>SUPER123</code>) or log in with your
          Super Admin mobile number (<code>+919800000001</code>) to manage all
          restaurant clients.
        </p>
        <div className="row" style={{ gap: '6px' }}>
          <input
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="Super Admin PIN (SUPER123)"
            className="inp"
            style={{ flex: 1 }}
          />
          <button
            type="button"
            className="chip on"
            onClick={() => unlockSuperAdmin(pinInput)}
          >
            🔓 Unlock
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Super Admin Summary Banner */}
      <div
        className="hero"
        style={{
          background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 45%, #4f46e5 100%)',
          color: '#ffffff',
        }}
      >
        <div className="row sp" style={{ alignItems: 'flex-start' }}>
          <div>
            <span
              style={{
                display: 'inline-block',
                background: 'rgba(255,255,255,0.18)',
                padding: '3px 10px',
                borderRadius: '999px',
                fontSize: '11px',
                fontWeight: 700,
                marginBottom: '6px',
              }}
            >
              🏢 Super Admin · Master Business Dashboard
            </span>
            <h1 style={{ color: '#ffffff' }}>
              {registry.length} {registry.length === 1 ? 'Restaurant' : 'Restaurants'}
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.88)' }}>
              🟢 {activeCount} Active · 🟡 {trialCount} Trial · 🔴 {suspendedCount} Paused · Monthly Income ₹{totalMrr.toLocaleString('en-IN')}/mo
            </p>
          </div>
          <button
            type="button"
            className="chip"
            style={{
              background: 'rgba(255,255,255,0.18)',
              color: '#fff',
              borderColor: 'rgba(255,255,255,0.35)',
              fontSize: '11px',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            onClick={() => pullFromGoogleSheets()}
          >
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* KPI Metric Cards */}
      <div className="pts" style={{ marginBottom: '10px' }}>
        <div>
          <div className="mu">Total Restaurants</div>
          <div className="big">{registry.length}</div>
          <div className="mu" style={{ fontSize: '11px' }}>
            {activeCount} currently active
          </div>
        </div>
        <div>
          <div className="mu">Monthly Income</div>
          <div className="big">₹{totalMrr.toLocaleString('en-IN')}</div>
          <div className="mu" style={{ fontSize: '11px' }}>
            From active plans
          </div>
        </div>
      </div>

      {/* Expand / Collapse All Row */}
      <div className="row sp" style={{ marginBottom: '10px' }}>
        <span className="mu" style={{ fontSize: '12px' }}>
          Tap any section below to expand or collapse
        </span>
        <div className="row" style={{ gap: '6px' }}>
          <button
            type="button"
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => setAllSa(true)}
          >
            Expand All
          </button>
          <button
            type="button"
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => setAllSa(false)}
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Section: Pending Tasks & Integrations Roadmap */}
      <CollapsibleSection
        title="📋 Pending Tasks &amp; Integrations Roadmap"
        badge="Active Backlog &amp; Roadmap"
        isOpen={!!openSaSections.pendingRoadmap}
        onToggle={() => toggleSaSection('pendingRoadmap')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Card 1: Google Pay Console Review */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid #f59e0b',
            }}
          >
            <div className="row sp" style={{ alignItems: 'flex-start' }}>
              <div>
                <span className="tag" style={{ background: '#f59e0b', color: '#000', fontWeight: 'bold', fontSize: '11px' }}>
                  ⏳ AWAITING GOOGLE REVIEW (24–48 HRS)
                </span>
                <h4 style={{ margin: '6px 0 2px', fontSize: '15px' }}>
                  1. Google Pay Direct Merchant Console API
                </h4>
                <div style={{ fontSize: '12px', color: '#cbd5e1' }}>
                  Merchant / Console ID: <code>BCR2DN6DWLD3RXC3</code> · Payments Profile ID: <code>0957-5529-8719</code> · Region: India (IN)
                </div>
              </div>
            </div>
            <p style={{ fontSize: '12px', margin: '8px 0 4px', lineHeight: 1.5, color: '#e2e8f0' }}>
              Your Google Pay &amp; Wallet business profile has been submitted and is currently under review by Google.
            </p>
            <div style={{ fontSize: '12px', background: 'rgba(0,0,0,0.3)', padding: '8px 10px', borderRadius: '8px', margin: '6px 0' }}>
              <b>Next step when Google approves profile:</b>
              <ol style={{ margin: '4px 0 0 16px', padding: 0 }}>
                <li>Open Google Pay &amp; Wallet Console &rarr; <b>Integrations</b> tab.</li>
                <li>Add verified UPI ID: <code>info.exoticaholidays@oksbi</code></li>
                <li>Configure Callback / Webhook: <code>https://my-restaurants-zeta.vercel.app/api/payments/webhook</code></li>
              </ol>
            </div>
          </div>

          {/* Card 2: Post-Payment Mode Customer Bill Generation */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: 'rgba(168, 85, 247, 0.1)',
              border: '1px solid #a855f7',
            }}
          >
            <span className="tag" style={{ background: '#a855f7', color: '#ffffff', fontWeight: 'bold', fontSize: '11px' }}>
              📋 QUEUED FOR NEXT PHASE
            </span>
            <h4 style={{ margin: '6px 0 2px', fontSize: '15px' }}>
              2. Post-Payment Mode: Customer Bill Generation on Delivered Items
            </h4>
            <p style={{ fontSize: '12px', margin: '6px 0 4px', lineHeight: 1.5, color: '#e2e8f0' }}>
              Once food is delivered, customer can tap &quot;Generate Bill&quot; on delivered food to generate an instant dynamic UPI QR code and payment link.
            </p>
            <div style={{ fontSize: '11.5px', color: '#cbd5e1', background: 'rgba(0,0,0,0.25)', padding: '6px 10px', borderRadius: '6px' }}>
              🍲 <b>Kitchen Notice:</b> If some table items are still under preparation in the kitchen, customer receives an inline alert: <i>&quot;Item [Dish] is currently being cooked in the kitchen and is included in this bill.&quot;</i>
            </div>
          </div>

          {/* Card 3: Push Bill Payment Mode */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: 'rgba(14, 165, 233, 0.1)',
              border: '1px solid #0ea5e9',
            }}
          >
            <span className="tag" style={{ background: '#0ea5e9', color: '#ffffff', fontWeight: 'bold', fontSize: '11px' }}>
              📋 QUEUED FOR NEXT PHASE
            </span>
            <h4 style={{ margin: '6px 0 2px', fontSize: '15px' }}>
              3. Push Bill Payment Mode (Manager/Cashier &rarr; Customer)
            </h4>
            <p style={{ fontSize: '12px', margin: '6px 0 4px', lineHeight: 1.5, color: '#e2e8f0' }}>
              Cashier / Manager generates the final invoice at the desk and taps <b>&quot;Push Bill to Customer&quot;</b>.
              Customer scans QR or logs in, and their invoice pops up immediately with payment link and UPI QR.
            </p>
          </div>

          {/* Card 4: Table Activation Toggle (Anti-Fake Order Lock) */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid #10b981',
            }}
          >
            <span className="tag" style={{ background: '#10b981', color: '#000', fontWeight: 'bold', fontSize: '11px' }}>
              🟢 COMPLETED &amp; ACTIVE
            </span>
            <h4 style={{ margin: '6px 0 2px', fontSize: '15px' }}>
              4. Table Activation Toggle (Anti-Fake Order Lock)
            </h4>
            <p style={{ fontSize: '12px', margin: '6px 0 4px', lineHeight: 1.5, color: '#e2e8f0' }}>
              Staff toggle table Active / Inactive. Inactive tables allow browsing the menu and picking items, but block placing orders until staff activates. Automatically synchronizes in real-time every 3.5s.
            </p>
          </div>

          {/* Card 5: WhatsApp Standalone Linked Device (Baileys) */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: 'rgba(37, 211, 102, 0.1)',
              border: '1px solid #25d366',
            }}
          >
            <span className="tag" style={{ background: '#25d366', color: '#000', fontWeight: 'bold', fontSize: '11px' }}>
              🚀 INTEGRATED &amp; ACTIVE
            </span>
            <h4 style={{ margin: '6px 0 2px', fontSize: '15px' }}>
              5. WhatsApp Standalone Linked Device Gateway (Baileys)
            </h4>
            <p style={{ fontSize: '12px', margin: '6px 0 4px', lineHeight: 1.5, color: '#e2e8f0' }}>
              Located in <code>whatsapp-standalone-connector/</code>. Links directly via WhatsApp Multi-Device QR code (no Meta API fees).
              Sends order confirmations, prep updates, and final bills directly in background without opening WhatsApp app on staff devices.
            </p>
          </div>

          {/* Card 6: Option B SMS Bridge */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: 'rgba(59, 130, 246, 0.1)',
              border: '1px solid #3b82f6',
            }}
          >
            <span className="tag" style={{ background: '#3b82f6', color: '#ffffff', fontWeight: 'bold', fontSize: '11px' }}>
              📱 ANDROID SMS BRIDGE &amp; SOUNDBOX
            </span>
            <h4 style={{ margin: '6px 0 2px', fontSize: '15px' }}>
              6. Android Bank SMS-to-Webhook Bridge &amp; Counter Soundbox
            </h4>
            <p style={{ fontSize: '12px', margin: '4px 0 0', color: '#e2e8f0' }}>
              Works with any personal or business UPI account. Forwarding SMS to webhook automatically verifies payments in 1–2s. Guide available in <code>PENDING_ROADMAP.md</code>.
            </p>
          </div>
        </div>
      </CollapsibleSection>

      {/* Section 0: Super Admin Guide Notes */}
      <CollapsibleSection
        title="📘 Super Admin Business &amp; Handover Guide Notes"
        badge="Guide"
        isOpen={!!openSaSections.saGuide}
        onToggle={() => toggleSaSection('saGuide')}
      >
        <ol style={{ margin: '0', paddingLeft: '18px', fontSize: '12px', lineHeight: 1.6 }}>
          <li>
            <b>➕ Add New Restaurant Client (Multi-Workspace SaaS):</b> Create a
            blank Google Sheet (set Share → <i>Anyone with link → Editor</i>),
            enter the client&apos;s Restaurant Name, Default Theme Style (
            <code>Style 1–6</code>), Plan, Monthly Price, Owner Name, and Owner
            Mobile Number, paste their Google Sheet link, and tap{' '}
            <b>✅ Create Restaurant &amp; Get Owner Link</b>. All 9 tabs are
            created automatically in their sheet.
          </li>
          <li>
            <b>📲 Owner Handover &amp; Login:</b> In{' '}
            <b>🏪 All Restaurant Clients</b>, tap <b>📲 Send on WhatsApp</b> or{' '}
            <b>📋 Copy Owner Link</b>. When the restaurant owner logs in with
            their mobile number, they land directly on their{' '}
            <b>Owner Panel</b> and never see Super Admin or other clients.
          </li>
          <li>
            <b>📦 Standalone App Buyer Pack (ZIP Download):</b> If a buyer
            purchases a standalone single-restaurant app for their own domain,
            open <b>📦 Download Standalone App ZIP</b> (or tap it on their client
            card) to save <code>&lt;slug&gt;-standalone-app-pack.zip</code> into
            your <b>Downloads</b> folder.
          </li>
          <li>
            <b>☁️ Master Google Sheet Storage:</b> All client records and plans
            are stored in your Master Google Sheet under the{' '}
            <b>SuperAdmin_Workspaces</b> tab.
          </li>
        </ol>
      </CollapsibleSection>

      {/* Section 1: All Restaurant Clients */}
      <CollapsibleSection
        title="🏪 All Restaurant Clients"
        badge={`${registry.length}`}
        isOpen={!!openSaSections.clients}
        onToggle={() => toggleSaSection('clients')}
      >
        <input
          value={searchClient}
          onChange={(e) => setSearchClient(e.target.value)}
          placeholder="🔍 Search by restaurant name, owner name or mobile..."
          className="inp"
          style={{ width: '100%', marginBottom: '10px' }}
        />

        {filteredRegistry.length === 0 ? (
          <p className="mu">
            No restaurants added yet. Open <b>➕ Add New Restaurant Client</b>{' '}
            below to create your first client restaurant.
          </p>
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {filteredRegistry.map((w) => {
              const link = `${baseUrl}/?w=${encodeURIComponent(w.slug)}${
                w.spreadsheetId
                  ? `&s=${encodeURIComponent(w.spreadsheetId)}`
                  : ''
              }`;
              const clientSheetUrl = w.spreadsheetId
                ? `https://docs.google.com/spreadsheets/d/${w.spreadsheetId}/edit`
                : '';
              const clientDriveUrl = w.driveFolderId
                ? `https://drive.google.com/drive/folders/${w.driveFolderId}`
                : '';
              const waText =
                `🏪 *Welcome to ${w.restaurantName} Digital QR Ordering & Growth Platform!*\n\n` +
                `🔗 *Your Restaurant Link:*\n${link}\n\n` +
                `👤 *Owner Login Mobile:* ${w.ownerMobile || 'Your registered mobile'}\n` +
                `🔑 *Demo OTP:* 1234\n\n` +
                `Log in with your mobile number to open your *Owner Panel* & *Admin Settings* (Menu, GST, Brand Profile, Table QR Codes & Rewards).`;
              const waHref = `https://wa.me/${(w.ownerMobile || '').replace(
                /\D/g,
                ''
              )}?text=${encodeURIComponent(waText)}`;
              const statusVal = w.status || 'ACTIVE';

              return (
                <div
                  key={w.slug}
                  style={{
                    padding: '12px',
                    borderRadius: '14px',
                    background: 'var(--sf2)',
                    border: '1px solid rgba(148,163,184,0.28)',
                  }}
                >
                  <div
                    className="row sp"
                    style={{ alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}
                  >
                    <div>
                      <strong style={{ fontSize: '15px' }}>
                        🏪 {w.restaurantName}
                      </strong>
                      <div className="mu" style={{ fontSize: '12px', marginTop: '3px' }}>
                        👤 Owner: <b>{w.ownerName || '—'}</b> · 📱{' '}
                        {w.ownerMobile || '—'}
                      </div>
                      <div className="mu" style={{ fontSize: '11.5px', marginTop: '2px' }}>
                        📦 Plan: <b>{w.planName || 'Growth'}</b> · ₹
                        {w.monthlyFeeInr ?? 999}/month
                      </div>
                    </div>

                    <span
                      className={`tag ${
                        statusVal === 'ACTIVE'
                          ? 'ok'
                          : statusVal === 'TRIAL'
                            ? 'vip'
                            : 'hot'
                      }`}
                    >
                      {statusVal === 'ACTIVE'
                        ? '🟢 Active'
                        : statusVal === 'TRIAL'
                          ? '🟡 Trial'
                          : '🔴 Paused'}
                    </span>
                  </div>

                  {/* Quick Edit Controls: Default Style & Status */}
                  <div
                    className="row"
                    style={{
                      gap: '6px',
                      flexWrap: 'wrap',
                      marginTop: '8px',
                    }}
                  >
                    <select
                      aria-label={`Default style for ${w.restaurantName}`}
                      value={w.appStyle || 'style2'}
                      onChange={(e) =>
                        updateWorkspaceRecord(w.slug, {
                          appStyle: e.target.value as WorkspaceTenantRecord['appStyle'],
                        })
                      }
                      className="sel-cc"
                      style={{ fontSize: '11px', padding: '5px 8px' }}
                    >
                      <option value="style1">🌙 Style 1 · Classic Dark</option>
                      <option value="style2">☀️ Style 2 · Fresh Emerald</option>
                      <option value="style3">🥛 Style 3 · Milky White</option>
                      <option value="style4">⚡ Style 4 · DotPe Blue</option>
                      <option value="style5">🎁 Style 5 · Reelo Teal</option>
                      <option value="style6">👑 Style 6 · Royal Gold</option>
                    </select>

                    <select
                      aria-label={`Status for ${w.restaurantName}`}
                      value={statusVal}
                      onChange={(e) =>
                        updateWorkspaceRecord(w.slug, {
                          status: e.target.value as WorkspaceTenantRecord['status'],
                        })
                      }
                      className="sel-cc"
                      style={{ fontSize: '11px', padding: '5px 8px' }}
                    >
                      <option value="ACTIVE">🟢 Active</option>
                      <option value="TRIAL">🟡 Trial</option>
                      <option value="SUSPENDED">🔴 Paused</option>
                    </select>
                  </div>

                  {/* Action Links */}
                  <div
                    className="row"
                    style={{ gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}
                  >
                    <button
                      type="button"
                      className="chip on"
                      style={{ fontSize: '11px' }}
                      onClick={() => {
                        navigator.clipboard?.writeText(link);
                        say(`Copied Owner link for ${w.restaurantName} ✅`);
                      }}
                    >
                      📋 Copy Owner Link
                    </button>
                    <button
                      type="button"
                      className="chip on"
                      style={{ fontSize: '11px', background: '#3b82f6' }}
                      onClick={() => {
                        downloadStandaloneHtmlFile(w, baseUrl);
                        say(`Downloaded ${w.slug}-standalone.html 📄`);
                      }}
                    >
                      📄 Download HTML
                    </button>
                    <button
                      type="button"
                      className="chip on"
                      style={{ fontSize: '11px' }}
                      onClick={() => {
                        downloadStandaloneRestaurantZip(w, baseUrl);
                        say(
                          `Extracted & downloaded ${w.slug}-standalone-app-pack.zip to Downloads 📦`
                        );
                      }}
                    >
                      📦 Download Standalone ZIP
                    </button>
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noreferrer"
                      className="chip"
                      style={{ fontSize: '11px', textDecoration: 'none' }}
                    >
                      📲 Send on WhatsApp
                    </a>
                    <a
                      href={link}
                      target="_blank"
                      rel="noreferrer"
                      className="chip"
                      style={{ fontSize: '11px', textDecoration: 'none' }}
                    >
                      ↗️ Open Restaurant
                    </a>
                    {clientSheetUrl && (
                      <a
                        href={clientSheetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="chip"
                        style={{ fontSize: '11px', textDecoration: 'none' }}
                      >
                        📊 Open Google Sheet ↗
                      </a>
                    )}
                    {clientDriveUrl && (
                      <a
                        href={clientDriveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="chip"
                        style={{ fontSize: '11px', textDecoration: 'none' }}
                      >
                        📁 Open Drive Folder ↗
                      </a>
                    )}
                    <button
                      type="button"
                      className="chip"
                      style={{ fontSize: '11px', color: '#ef4444' }}
                      onClick={() => removeWorkspaceRecord(w.slug)}
                    >
                      🗑️ Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* Section 2: Add New Restaurant Client */}
      <CollapsibleSection
        title="➕ Add New Restaurant Client"
        isOpen={!!openSaSections.addClient}
        onToggle={() => toggleSaSection('addClient')}
      >
        <p className="mu" style={{ margin: '0 0 8px', fontSize: '12px' }}>
          Create a separate workspace for a new restaurant owner with their own
          menu, bills, GST, and Google Sheet.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div className="mu" style={{ fontSize: '11px' }}>
            🏪 Restaurant Name
          </div>
          <input
            value={wsName}
            onChange={(e) => {
              const v = e.target.value;
              setWsName(v);
              setWsSlug(
                v
                  .toLowerCase()
                  .trim()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-|-$/g, '')
              );
            }}
            placeholder="e.g. Royal Dhaba"
            className="inp"
          />

          <div className="mu" style={{ fontSize: '11px' }}>
            🔗 Short Web Link Name (auto-filled)
          </div>
          <input
            value={wsSlug}
            onChange={(e) =>
              setWsSlug(
                e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]/g, '-')
              )
            }
            placeholder="e.g. royal-dhaba"
            className="inp"
          />

          <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
            <div style={{ flex: 2, minWidth: '160px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                🎨 Default Theme Style
              </div>
              <select
                aria-label="Workspace Default App Style"
                value={wsDefaultStyle}
                onChange={(e) =>
                  setWsDefaultStyle(
                    e.target.value as
                      | 'style1'
                      | 'style2'
                      | 'style3'
                      | 'style4'
                      | 'style5'
                      | 'style6'
                  )
                }
                className="sel-cc"
                style={{ width: '100%' }}
              >
                <option value="style1">🌙 Style 1 · Classic Dark</option>
                <option value="style2">☀️ Style 2 · Fresh Emerald</option>
                <option value="style3">🥛 Style 3 · Milky White</option>
                <option value="style4">⚡ Style 4 · DotPe Blue</option>
                <option value="style5">🎁 Style 5 · Reelo Teal</option>
                <option value="style6">👑 Style 6 · Royal Gold</option>
              </select>
            </div>
            <div style={{ flex: 1, minWidth: '100px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                📦 Plan
              </div>
              <select
                aria-label="Subscription Plan"
                value={wsPlanName}
                onChange={(e) =>
                  setWsPlanName(e.target.value as 'Starter' | 'Growth' | 'Pro')
                }
                className="sel-cc"
                style={{ width: '100%' }}
              >
                <option value="Starter">Starter</option>
                <option value="Growth">Growth</option>
                <option value="Pro">Pro</option>
              </select>
            </div>
            <div style={{ flex: 1, minWidth: '90px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                💳 Monthly Price (₹)
              </div>
              <input
                value={wsMonthlyFee}
                onChange={(e) => setWsMonthlyFee(e.target.value)}
                placeholder="999"
                inputMode="numeric"
                className="inp"
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '140px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                👤 Owner Name
              </div>
              <input
                value={wsOwnerName}
                onChange={(e) => setWsOwnerName(e.target.value)}
                placeholder="e.g. Rajesh Patel"
                className="inp"
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ flex: 1, minWidth: '180px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                📱 Owner Mobile Number
              </div>
              <CountryCodeMobileInput
                id="sa-ws-owner-mob"
                value={wsOwnerMob}
                onChange={setWsOwnerMob}
              />
            </div>
          </div>

          <div className="mu" style={{ fontSize: '11px' }}>
            📊 Restaurant&apos;s Google Sheet Link (Share → Anyone with link → Editor)
          </div>
          <input
            value={wsSheetRaw}
            onChange={(e) => setWsSheetRaw(e.target.value)}
            placeholder="Paste their blank Google Sheet link"
            className="inp"
          />

          <div className="mu" style={{ fontSize: '11px' }}>
            📁 Restaurant&apos;s Google Drive Folder Link (optional, for photos &amp; reels)
          </div>
          <input
            value={wsDriveRaw}
            onChange={(e) => setWsDriveRaw(e.target.value)}
            placeholder="Paste their Google Drive folder link (optional)"
            className="inp"
          />

          <button
            type="button"
            className="btn alt"
            disabled={provisioning}
            onClick={async () => {
              const cleanName = wsName.trim();
              const cleanSlug = wsSlug
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9_-]/g, '-');
              const cleanSheetId = extractGoogleIdFromUrl(wsSheetRaw, 'sheet');
              const cleanDriveId = extractGoogleIdFromUrl(wsDriveRaw, 'folder');
              if (!cleanName || !cleanSlug) {
                say('Enter Restaurant Name first');
                return;
              }
              if (!cleanSheetId) {
                say('Paste a Google Sheet link for this restaurant');
                return;
              }
              const normOwnerMob = wsOwnerMob.trim()
                ? `${S.cc}${wsOwnerMob.replace(/\D/g, '')}`
                : '';
              setProvisioning(true);
              try {
                const url = await createAndProvisionWorkspace({
                  slug: cleanSlug,
                  restaurantName: cleanName,
                  appStyle: wsDefaultStyle,
                  status: 'ACTIVE',
                  planName: wsPlanName,
                  monthlyFeeInr: Number(wsMonthlyFee) || 999,
                  ownerName: wsOwnerName.trim() || 'Owner',
                  ownerMobile: normOwnerMob,
                  spreadsheetId: cleanSheetId,
                  driveFolderId: cleanDriveId,
                  appsScriptWebAppUrl:
                    wsScriptUrl.trim() ||
                    S.googleConfig.appsScriptWebAppUrl ||
                    '',
                });
                setLastHandoverUrl(url);
                setWsName('');
                setWsSlug('');
                setWsOwnerName('');
                setWsOwnerMob('');
                setWsSheetRaw('');
                setWsDriveRaw('');
              } finally {
                setProvisioning(false);
              }
            }}
          >
            {provisioning
              ? '⏳ Setting Up Restaurant Sheet...'
              : '✅ Create Restaurant & Get Owner Link'}
          </button>

          {lastHandoverUrl && (
            <div
              style={{
                padding: '10px',
                borderRadius: '10px',
                background: 'rgba(92,242,192,0.12)',
                border: '1px solid rgba(92,242,192,0.35)',
                fontSize: '12px',
              }}
            >
              <b>✅ Restaurant Ready! Share This Link with the Owner:</b>
              <div
                style={{
                  wordBreak: 'break-all',
                  margin: '4px 0 8px',
                  color: '#3b82f6',
                }}
              >
                {lastHandoverUrl}
              </div>
              <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="chip on"
                  onClick={() => {
                    navigator.clipboard?.writeText(lastHandoverUrl);
                    say('Owner link copied ✅');
                  }}
                >
                  📋 Copy Owner Link
                </button>
                <a
                  href={lastHandoverUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="chip"
                  style={{ textDecoration: 'none' }}
                >
                  ↗️ Open Restaurant
                </a>
              </div>
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* Section 2B: Extract & Download Standalone App ZIP Pack */}
      <CollapsibleSection
        title="📦 Download Standalone App ZIP (Single-Restaurant Buyer Pack)"
        badge="ZIP Download"
        isOpen={!!openSaSections.standalonePack}
        onToggle={() => toggleSaSection('standalonePack')}
      >
        <p className="mu" style={{ margin: '0 0 8px', fontSize: '12px' }}>
          If a restaurant owner buys a standalone app to host on their own
          domain (without multiple restaurant creation or Super Admin), select
          their restaurant below and click the button to extract and save their
          ready-to-host <b>.zip</b> package into your <b>Downloads</b> folder.
        </p>
        {(() => {
          const allPackOptions: WorkspaceTenantRecord[] = [
            ...registry,
            {
              slug: 'tadka-truck',
              restaurantName:
                S.googleConfig.restaurantName || 'Tadka Truck',
              appStyle: S.googleConfig.appStyle || 'style2',
              ownerName: S.googleConfig.ownerName || 'Owner',
              ownerMobile: S.googleConfig.ownerMobile || S.me.mob || '',
              spreadsheetId: S.googleConfig.spreadsheetId || '',
              driveFolderId: S.googleConfig.driveFolderId || '',
              appsScriptWebAppUrl:
                S.googleConfig.appsScriptWebAppUrl || '',
              createdAt: new Date().toISOString(),
            },
          ];
          const activePackSlug =
            selectedPackSlug &&
            allPackOptions.some((o) => o.slug === selectedPackSlug)
              ? selectedPackSlug
              : allPackOptions[0]?.slug || 'tadka-truck';
          const selectedClient =
            allPackOptions.find((o) => o.slug === activePackSlug) ||
            allPackOptions[0];

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="mu" style={{ fontSize: '11px' }}>
                🏪 Choose Restaurant to Package as Standalone App
              </div>
              <select
                aria-label="Choose restaurant for standalone ZIP download"
                value={activePackSlug}
                onChange={(e) => setSelectedPackSlug(e.target.value)}
                className="sel-cc"
                style={{ width: '100%' }}
              >
                {allPackOptions.map((o) => (
                  <option key={o.slug} value={o.slug}>
                    🏪 {o.restaurantName} ({o.slug}) · Owner:{' '}
                    {o.ownerName || '—'}
                  </option>
                ))}
              </select>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn"
                  style={{
                    background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                  }}
                  onClick={() => {
                    if (!selectedClient) return;
                    downloadStandaloneHtmlFile(selectedClient, baseUrl);
                    say(
                      `Saved ${selectedClient.slug}-standalone.html (Zero-Cost Free Deploy / Local Machine) 📄`
                    );
                  }}
                >
                  📄 Download Standalone HTML (Zero-Cost / Local Run)
                </button>

                <button
                  type="button"
                  className="btn alt"
                  onClick={() => {
                    if (!selectedClient) return;
                    downloadStandaloneRestaurantZip(selectedClient, baseUrl);
                    say(
                      `Saved ${selectedClient.slug}-standalone-app-pack.zip to your Downloads folder 📦`
                    );
                  }}
                >
                  📦 Extract &amp; Download Standalone App ZIP
                </button>
              </div>

              <div
                style={{
                  marginTop: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'rgba(59, 130, 246, 0.08)',
                  border: '1px dashed #3b82f6',
                  fontSize: '12px',
                }}
              >
                <b>💡 How Owner Deploys with ₹0 Hosting Cost / Locally:</b>
                <ul style={{ margin: '6px 0 0', paddingLeft: '18px', lineHeight: 1.5 }}>
                  <li>
                    <b>Run on Local Machine (PC / Laptop / Tablet):</b> Just double-click the <code>.html</code> file on any computer, POS terminal, or tablet — it opens immediately in Chrome/Edge without installing Node.js or any server!
                  </li>
                  <li>
                    <b>100% Free Cloudflare Pages / GitHub Pages / Netlify Drop:</b> Drag &amp; drop the HTML file to any free static host &rarr; live website with free SSL certificate at ₹0/month.
                  </li>
                  <li>
                    <b>Custom Domain on cPanel / Hostinger:</b> Upload the single <code>index.html</code> file into <code>public_html</code> on any basic shared hosting.
                  </li>
                </ul>
              </div>
            </div>
          );
        })()}
      </CollapsibleSection>

      {/* Section 3: Master Google Sheet & Drive Storage Setup */}
      <CollapsibleSection
        title="☁️ Google Sheet &amp; Drive Storage Setup"
        badge="Master Storage"
        isOpen={!!openSaSections.storage}
        onToggle={() => toggleSaSection('storage')}
      >
        <p className="mu" style={{ fontSize: '12px', margin: '0 0 8px' }}>
          All your restaurant clients, owner mobile numbers, and plans are saved
          automatically in your Master Google Sheet under the{' '}
          <b>SuperAdmin_Workspaces</b> tab.
        </p>
        <div className="row" style={{ gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
          {masterSheetUrl && (
            <a
              href={masterSheetUrl}
              target="_blank"
              rel="noreferrer"
              className="chip on"
              style={{ textDecoration: 'none', fontSize: '12px' }}
            >
              📊 Open Master Google Sheet ↗
            </a>
          )}
          <button
            type="button"
            className="chip"
            style={{ fontSize: '12px' }}
            onClick={() => syncToGoogleSheets()}
          >
            ☁️ Save All to Google Sheet Now
          </button>
        </div>
        <GoogleStorageAdminCard />
      </CollapsibleSection>

      {/* Section 4: Test Mobile Login Access */}
      <CollapsibleSection
        title="🔐 Check Mobile Login Access"
        isOpen={!!openSaSections.loginTest}
        onToggle={() => toggleSaSection('loginTest')}
      >
        <p className="mu" style={{ margin: '0 0 8px' }}>
          Enter any phone number to see which role and panel will open when they
          log in.
        </p>
        <CountryCodeMobileInput
          id="sa-alg"
          value={checkMob}
          onChange={setCheckMob}
        />
        <button className="btn ghost" onClick={() => checkLogin(checkMob)}>
          Check Access
        </button>
        {S.alr && <p style={{ marginTop: '8px' }}>{S.alr}</p>}
      </CollapsibleSection>

      {/* Section 5: Reset Demo Data */}
      <CollapsibleSection
        title="🔄 Reset Demo Data"
        isOpen={!!openSaSections.resetDemo}
        onToggle={() => toggleSaSection('resetDemo')}
      >
        <div className="row sp">
          <span className="mu">Reset current browser demo data</span>
          <button className="chip" onClick={resetDemoState}>
            Reset All
          </button>
        </div>
      </CollapsibleSection>
    </>
  );
}

function SuperAdminWorkspaceManagerSection({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: () => void;
}) {
  const {
    S,
    activeWorkspaceSlug,
    isSuperAdmin,
    unlockSuperAdmin,
    createAndProvisionWorkspace,
    say,
  } = useTadka();

  const [pinInput, setPinInput] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [wsDefaultStyle, setWsDefaultStyle] = useState<
    'style1' | 'style2' | 'style3' | 'style4' | 'style5' | 'style6'
  >('style2');
  const [wsOwnerName, setWsOwnerName] = useState('');
  const [wsOwnerMob, setWsOwnerMob] = useState('');
  const [wsSheetRaw, setWsSheetRaw] = useState('');
  const [wsDriveRaw, setWsDriveRaw] = useState('');
  const [wsScriptUrl, setWsScriptUrl] = useState(
    S.googleConfig.appsScriptWebAppUrl || ''
  );
  const [provisioning, setProvisioning] = useState(false);
  const [lastHandoverUrl, setLastHandoverUrl] = useState('');

  // In any client workspace (?w=client-slug), completely hide Super Admin
  if (activeWorkspaceSlug !== 'tadka-truck') {
    return null;
  }

  const registry = S.googleConfig.workspacesRegistry || [];
  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${
          window.location.pathname.includes('/My_Restaurants')
            ? '/My_Restaurants'
            : ''
        }`
      : 'https://pradeepparmar902.github.io/My_Restaurants';

  return (
    <CollapsibleSection
      title="🏢 Super Admin — Multi-Workspace &amp; Client Handover"
      badge={`${registry.length} clients`}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {!isSuperAdmin ? (
        <div>
          <p className="mu" style={{ margin: '0 0 8px', fontSize: '12px' }}>
            Enter Super Admin Master PIN (<code>SUPER123</code>) or log in with
            Super Admin mobile (<code>+919800000001</code>) to create &amp;
            hand over isolated restaurant workspaces.
          </p>
          <div className="row" style={{ gap: '6px' }}>
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Super Admin PIN (SUPER123)"
              className="inp"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="chip on"
              onClick={() => unlockSuperAdmin(pinInput)}
            >
              🔓 Unlock Super Admin
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div
            style={{
              padding: '8px 10px',
              borderRadius: '8px',
              background: 'rgba(92,242,192,0.1)',
              border: '1px solid rgba(92,242,192,0.3)',
              fontSize: '12px',
            }}
          >
            🟢 <b>Super Admin Active</b> · Current Workspace:{' '}
            <code>{activeWorkspaceSlug}</code>
            <div className="mu" style={{ fontSize: '11px', marginTop: '3px' }}>
              Each workspace has 100% isolated Google Sheet, Drive folder, Menu,
              GST, Brand Profile &amp; Orders. When the Restaurant Owner logs in
              with their mobile number, they land directly on their{' '}
              <b>Owner Panel</b>.
            </div>
          </div>

          <div className="mu" style={{ fontSize: '11px' }}>
            🏪 Client Restaurant / Brand Name
          </div>
          <input
            value={wsName}
            onChange={(e) => {
              const v = e.target.value;
              setWsName(v);
              setWsSlug(
                v
                  .toLowerCase()
                  .trim()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-|-$/g, '')
              );
            }}
            placeholder="e.g. Royal Dhaba"
            className="inp"
          />

          <div className="mu" style={{ fontSize: '11px' }}>
            🔗 Workspace Slug (URL identifier: <code>?w={wsSlug || 'royal-dhaba'}</code>)
          </div>
          <input
            value={wsSlug}
            onChange={(e) =>
              setWsSlug(
                e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9_-]/g, '-')
              )
            }
            placeholder="e.g. royal-dhaba"
            className="inp"
          />

          <div className="mu" style={{ fontSize: '11px' }}>
            🎨 Default App Style for this Workspace
          </div>
          <select
            aria-label="Workspace Default App Style"
            value={wsDefaultStyle}
            onChange={(e) =>
              setWsDefaultStyle(
                e.target.value as
                  | 'style1'
                  | 'style2'
                  | 'style3'
                  | 'style4'
                  | 'style5'
                  | 'style6'
              )
            }
            className="sel-cc"
          >
            <option value="style1">🌙 Style 1 · Classic Neon Dark</option>
            <option value="style2">☀️ Style 2 · Fresh Food-App (Emerald &amp; Saffron)</option>
            <option value="style3">🥛 Style 3 · Milky White &amp; Gourmet Crimson</option>
            <option value="style4">⚡ Style 4 · DotPe Commerce (Electric Blue &amp; Navy)</option>
            <option value="style5">🎁 Style 5 · Reelo Loyalty (Teal-Cyan &amp; Gold)</option>
            <option value="style6">👑 Style 6 · Royal Gold &amp; Maharaja Amber</option>
          </select>

          <div className="row" style={{ gap: '6px' }}>
            <div style={{ flex: 1 }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                👤 Owner Name
              </div>
              <input
                value={wsOwnerName}
                onChange={(e) => setWsOwnerName(e.target.value)}
                placeholder="e.g. Rajesh Patel"
                className="inp"
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                📱 Owner Login Mobile (lands on Owner Panel)
              </div>
              <CountryCodeMobileInput
                id="ws-owner-mob"
                value={wsOwnerMob}
                onChange={setWsOwnerMob}
              />
            </div>
          </div>

          <div className="mu" style={{ fontSize: '11px' }}>
            📊 Client&apos;s Google Sheet URL or Spreadsheet ID (Set Share → Anyone with link → Editor)
          </div>
          <input
            value={wsSheetRaw}
            onChange={(e) => setWsSheetRaw(e.target.value)}
            placeholder="Paste new Google Sheet link or ID"
            className="inp"
          />

          <div className="mu" style={{ fontSize: '11px' }}>
            📁 Client&apos;s Google Drive Folder URL or ID (optional, for Reels/Screenshots)
          </div>
          <input
            value={wsDriveRaw}
            onChange={(e) => setWsDriveRaw(e.target.value)}
            placeholder="Paste Google Drive folder link or ID"
            className="inp"
          />

          <div className="row sp">
            <span className="mu" style={{ fontSize: '11px' }}>
              ⚙️ Apps Script Web App URL (writes to client&apos;s Sheet ID)
            </span>
            {S.googleConfig.appsScriptWebAppUrl && (
              <button
                type="button"
                className="chip"
                style={{ fontSize: '10px', padding: '2px 7px' }}
                onClick={() =>
                  setWsScriptUrl(S.googleConfig.appsScriptWebAppUrl)
                }
              >
                ⚡ Use Master Script URL
              </button>
            )}
          </div>
          <input
            value={wsScriptUrl}
            onChange={(e) => setWsScriptUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="inp"
          />

          <button
            type="button"
            className="btn alt"
            disabled={provisioning}
            onClick={async () => {
              const cleanName = wsName.trim();
              const cleanSlug = wsSlug
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9_-]/g, '-');
              const cleanSheetId = extractGoogleIdFromUrl(wsSheetRaw, 'sheet');
              const cleanDriveId = extractGoogleIdFromUrl(wsDriveRaw, 'folder');
              if (!cleanName || !cleanSlug) {
                say('Enter Restaurant Name and Workspace Slug');
                return;
              }
              if (!cleanSheetId) {
                say('Paste a dedicated Google Sheet URL or ID for this workspace');
                return;
              }
              const normOwnerMob = wsOwnerMob.trim()
                ? `${S.cc}${wsOwnerMob.replace(/\D/g, '')}`
                : '';
              setProvisioning(true);
              try {
                const url = await createAndProvisionWorkspace({
                  slug: cleanSlug,
                  restaurantName: cleanName,
                  appStyle: wsDefaultStyle,
                  ownerName: wsOwnerName.trim() || 'Owner',
                  ownerMobile: normOwnerMob,
                  spreadsheetId: cleanSheetId,
                  driveFolderId: cleanDriveId,
                  appsScriptWebAppUrl:
                    wsScriptUrl.trim() ||
                    S.googleConfig.appsScriptWebAppUrl ||
                    '',
                });
                setLastHandoverUrl(url);
                setWsName('');
                setWsSlug('');
                setWsOwnerName('');
                setWsOwnerMob('');
                setWsSheetRaw('');
                setWsDriveRaw('');
              } finally {
                setProvisioning(false);
              }
            }}
          >
            {provisioning
              ? '⏳ Provisioning Client Sheet & Creating Workspace...'
              : '🚀 Create, Provision Sheet & Generate Owner Handover Link'}
          </button>

          {lastHandoverUrl && (
            <div
              style={{
                padding: '10px',
                borderRadius: '10px',
                background: 'rgba(92,242,192,0.12)',
                border: '1px solid rgba(92,242,192,0.35)',
                fontSize: '12px',
              }}
            >
              <b>✅ Workspace Provisioned! Handover Link:</b>
              <div
                style={{
                  wordBreak: 'break-all',
                  margin: '4px 0 8px',
                  color: '#93c5fd',
                }}
              >
                {lastHandoverUrl}
              </div>
              <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="chip on"
                  onClick={() => {
                    navigator.clipboard?.writeText(lastHandoverUrl);
                    say('Owner Handover Link copied ✅');
                  }}
                >
                  📋 Copy Handover Link
                </button>
                <a
                  href={lastHandoverUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="chip"
                  style={{ textDecoration: 'none' }}
                >
                  ↗️ Open Client Workspace
                </a>
              </div>
            </div>
          )}

          {registry.length > 0 && (
            <div style={{ marginTop: '6px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '6px' }}>
                📋 Provisioned Client Workspaces ({registry.length})
              </div>
              <div style={{ display: 'grid', gap: '8px' }}>
                {registry.map((w) => {
                  const link = `${baseUrl}/?w=${encodeURIComponent(w.slug)}${
                    w.spreadsheetId
                      ? `&s=${encodeURIComponent(w.spreadsheetId)}`
                      : ''
                  }`;
                  const waText =
                    `🏪 *Welcome to ${w.restaurantName} Digital QR Ordering & Growth Platform!*\n\n` +
                    `🔗 *Your Dedicated Workspace Link:*\n${link}\n\n` +
                    `👤 *Owner Login Mobile:* ${w.ownerMobile || 'Your registered mobile'}\n` +
                    `🔑 *Demo OTP:* 1234\n\n` +
                    `Log in with your mobile number to open your *Owner Panel* & *Admin Settings* (Menu, GST, Brand Profile, Table QR Codes & Rewards).`;
                  const waHref = `https://wa.me/${(w.ownerMobile || '').replace(
                    /\D/g,
                    ''
                  )}?text=${encodeURIComponent(waText)}`;
                  return (
                    <div
                      key={w.slug}
                      style={{
                        padding: '10px',
                        borderRadius: '10px',
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        fontSize: '12px',
                      }}
                    >
                      <div className="row sp" style={{ marginBottom: '4px' }}>
                        <strong>
                          🏪 {w.restaurantName}{' '}
                          <span className="mu" style={{ fontWeight: 400 }}>
                            (<code>?w={w.slug}</code>)
                          </span>
                        </strong>
                        <span className="mu" style={{ fontSize: '11px' }}>
                          Owner: {w.ownerName || '—'} ({w.ownerMobile || '—'})
                        </span>
                      </div>
                      <div
                        className="row"
                        style={{ gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}
                      >
                        <button
                          type="button"
                          className="chip on"
                          style={{ fontSize: '11px' }}
                          onClick={() => {
                            navigator.clipboard?.writeText(link);
                            say(`Copied handover link for ${w.restaurantName} ✅`);
                          }}
                        >
                          📋 Copy Owner Link
                        </button>
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noreferrer"
                          className="chip"
                          style={{ fontSize: '11px', textDecoration: 'none' }}
                        >
                          📲 WhatsApp Handover to Owner
                        </a>
                        <a
                          href={link}
                          target="_blank"
                          rel="noreferrer"
                          className="chip"
                          style={{ fontSize: '11px', textDecoration: 'none' }}
                        >
                          ↗️ Open Workspace
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </CollapsibleSection>
  );
}

const FOOD_IMAGE_PRESETS: { label: string; emoji: string; url: string }[] = [
  { label: 'Roll / Wrap', emoji: '🌯', url: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?w=400&auto=format&fit=crop&q=75' },
  { label: 'Burger', emoji: '🍔', url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&auto=format&fit=crop&q=75' },
  { label: 'Noodles', emoji: '🍜', url: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=400&auto=format&fit=crop&q=75' },
  { label: 'Pasta', emoji: '🍝', url: 'https://images.unsplash.com/photo-1621996346565-e3d5d6281699?w=400&auto=format&fit=crop&q=75' },
  { label: 'Pizza', emoji: '🍕', url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=400&auto=format&fit=crop&q=75' },
  { label: 'Fries', emoji: '🍟', url: 'https://images.unsplash.com/photo-1576107232684-1279f3908594?w=400&auto=format&fit=crop&q=75' },
  { label: 'Cooler / Drink', emoji: '🥤', url: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=400&auto=format&fit=crop&q=75' },
  { label: 'Dessert / Sweet', emoji: '🍮', url: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=400&auto=format&fit=crop&q=75' },
  { label: 'Curry / Thali', emoji: '🍛', url: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400&auto=format&fit=crop&q=75' },
  { label: 'Chaat / Bhel', emoji: '🍲', url: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&auto=format&fit=crop&q=75' },
  { label: 'Sandwich', emoji: '🥪', url: 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=400&auto=format&fit=crop&q=75' },
  { label: 'Coffee / Chai', emoji: '☕', url: 'https://images.unsplash.com/photo-1517256064527-09c73fc73e38?w=400&auto=format&fit=crop&q=75' },
];

const MENU_CATEGORY_PRESETS = [
  { id: '', label: 'Auto Detect (by item name / emoji)' },
  { id: 'rolls', label: '🌯 Rolls & Wraps' },
  { id: 'burgers', label: '🍔 Burgers & Snacks' },
  { id: 'mains', label: '🍜 Noodles & Bowls' },
  { id: 'drinks', label: '🥤 Drinks & Sweets' },
  { id: 'under100', label: '🏷️ Under ₹100' },
];

const BADGE_PRESETS = [
  '🏷️ Pocket Friendly',
  '🔥 Bestseller',
  '✨ Chef Special',
  '⭐ Must Try',
  '🌶️ Spicy Hot',
  '🎉 Today\'s Special',
];

export function WhatsAppGatewaySettingsSection() {
  const { S, saveGoogleConfig, activeWorkspaceSlug, updateState, say } = useTadka();
  const [gatewayUrl, setGatewayUrl] = useState(
    S.googleConfig.whatsappGatewayUrl || 'http://localhost:5050'
  );
  const [directEnabled, setDirectEnabled] = useState(
    S.googleConfig.whatsappDirectEnabled !== false
  );
  const [status, setStatus] = useState<string>('checking');
  const [phone, setPhone] = useState<string | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [testMob, setTestMob] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const res = await getWhatsAppStatus(gatewayUrl, activeWorkspaceSlug);
      if (!active) return;
      if (res.ok) {
        setStatus(res.status);
        setPhone(res.phone || null);
      } else {
        setStatus('offline');
        setPhone(null);
      }
    };
    check();
    const timer = setInterval(check, 6000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [gatewayUrl, activeWorkspaceSlug]);

  const handleStartService = async () => {
    setIsStarting(true);
    say('Attempting to start WhatsApp connector in background... ⏳');
    const res = await launchWhatsAppGatewayService();
    if (res.ok) {
      say('Connector service launched! Checking connection... 🔄');
      setTimeout(async () => {
        const s = await getWhatsAppStatus(gatewayUrl, activeWorkspaceSlug);
        if (s.ok) {
          setStatus(s.status);
          if (s.phone) setPhone(s.phone);
          say(`WhatsApp connector is active! (${s.status}) ✅`);
        }
        setIsStarting(false);
      }, 3000);
    } else {
      say('To start: double-click "start-whatsapp-connector.bat" on your PC, or run "setup-auto-start.bat" once so it auto-starts whenever your PC boots! 🚀');
      setIsStarting(false);
    }
  };

  const handleConnect = async () => {
    setIsStarting(true);
    setQrCodeUrl(null);
    try {
      const initRes = await startWhatsAppSession(gatewayUrl, activeWorkspaceSlug);
      if (!initRes.ok) {
        setStatus('offline');
        say(`⚠️ WhatsApp connector is offline on ${gatewayUrl}. Please run start-whatsapp-connector.bat to start it.`);
        setIsStarting(false);
        return;
      }
      say('Connecting to WhatsApp gateway... QR code will appear below 📲');

      // Polling fallback to ensure QR code appears even if EventSource / SSE is blocked
      let pollCount = 0;
      const pollTimer = setInterval(async () => {
        pollCount++;
        try {
          const s = await getWhatsAppStatus(gatewayUrl, activeWorkspaceSlug);
          if (s.qr) {
            setQrCodeUrl(s.qr);
            setStatus(s.status || 'qr');
          }
          if (s.status === 'connected') {
            setStatus('connected');
            if (s.phone) setPhone(s.phone);
            setQrCodeUrl(null);
            clearInterval(pollTimer);
            say(`Linked to WhatsApp +${s.phone} ✅`);
          }
        } catch {
          // ignore
        }
        if (pollCount > 40) {
          clearInterval(pollTimer);
        }
      }, 1500);

      const sseUrl = `${gatewayUrl.replace(/\/$/, '')}/api/qr-stream?sessionId=${encodeURIComponent(activeWorkspaceSlug)}`;
      if (typeof window !== 'undefined' && 'EventSource' in window) {
        const es = new EventSource(sseUrl);
        es.onmessage = (ev) => {
          try {
            const data = JSON.parse(ev.data);
            if (data.type === 'qr' && data.qr) {
              setQrCodeUrl(data.qr);
              setStatus('qr');
            }
            if (data.type === 'status') {
              setStatus(data.status);
              if (data.phone) setPhone(data.phone);
              if (data.status === 'connected') {
                setQrCodeUrl(null);
                clearInterval(pollTimer);
                es.close();
                say(`Linked to WhatsApp +${data.phone} ✅`);
              }
            }
          } catch {
            // ignore
          }
        };
        es.onerror = () => {
          es.close();
        };
      }
    } catch (err: any) {
      say(`Failed to start session: ${err?.message || 'Error'}`);
    } finally {
      setIsStarting(false);
    }
  };

  const handleDisconnect = async () => {
    const res = await disconnectWhatsAppSession(gatewayUrl, activeWorkspaceSlug);
    if (res.ok) {
      setStatus('disconnected');
      setPhone(null);
      setQrCodeUrl(null);
      say('Disconnected WhatsApp session');
    }
  };

  const handleSave = () => {
    saveGoogleConfig({
      whatsappGatewayUrl: gatewayUrl.trim(),
      whatsappDirectEnabled: directEnabled,
    });
    say('WhatsApp Gateway settings saved ✅');
  };

  const handleSendTest = async () => {
    if (!testMob.trim()) {
      say('Enter a mobile number to test');
      return;
    }
    setIsSendingTest(true);
    try {
      const res = await sendDirectWhatsAppMessage({
        to: testMob,
        text: `🍽️ *${(S.googleConfig.restaurantName || '').trim() || 'Tadka Restaurant'}*\n✅ *Test WhatsApp Message*\nYour automated WhatsApp Linked Device messaging is connected and working perfectly!`,
        gatewayUrl,
        sessionId: activeWorkspaceSlug,
        defaultCountryCode: S.cc,
      });
      if (res.ok) {
        say(`Test WhatsApp message sent successfully to ${testMob} 📲✅`);
      } else {
        say(`Send failed: ${res.error || 'Check gateway logs'}`);
      }
    } finally {
      setIsSendingTest(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '6px' }}>
      {/* 1. Final Bill toggle */}
      <div>
        <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>
          Customer Final Bill Dispatch:
        </div>
        <div className="row" style={{ gap: '6px' }}>
          <button
            className={`chip ${S.wab ? 'on' : ''}`}
            onClick={() => updateState((p) => ({ ...p, wab: true }))}
          >
            Yes, send bill
          </button>
          <button
            className={`chip ${!S.wab ? 'on' : ''}`}
            onClick={() => updateState((p) => ({ ...p, wab: false }))}
          >
            No, don’t send
          </button>
        </div>
      </div>

      {/* 2. Direct Background Sending Mode Toggle */}
      <div style={{ borderTop: '1px dashed #5a4690', paddingTop: '10px' }}>
        <div className="row sp">
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700 }}>
              🚀 Silent Background Sending (Linked Device)
            </div>
            <div className="mu" style={{ fontSize: '11px' }}>
              Sends orders &amp; bills directly to customer WhatsApp without opening WhatsApp web/app
            </div>
          </div>
          <button
            className={`chip ${directEnabled ? 'on' : ''}`}
            style={{ fontWeight: 700 }}
            onClick={() => {
              const next = !directEnabled;
              setDirectEnabled(next);
              saveGoogleConfig({ whatsappDirectEnabled: next });
              say(next ? 'Silent background WhatsApp dispatch enabled 🟢' : 'Silent WhatsApp dispatch disabled ⚪');
            }}
          >
            {directEnabled ? '🟢 Enabled' : '⚪ Disabled'}
          </button>
        </div>
      </div>

      {/* 3. Standalone Gateway Status & Linking */}
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.25)',
          borderRadius: '12px',
          padding: '12px',
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div className="row sp" style={{ marginBottom: '8px' }}>
          <div>
            <b style={{ fontSize: '13px' }}>WhatsApp Linked Device Connection</b>
            <div className="mu" style={{ fontSize: '11px' }}>
              Service: <code>whatsapp-standalone-connector</code>
            </div>
          </div>
          <div>
            {status === 'connected' ? (
              <span className="tag ok" style={{ background: '#dcfce7', color: '#15803d', fontWeight: 'bold' }}>
                🟢 Linked {phone ? `(+${phone})` : ''}
              </span>
            ) : (status === 'connecting' || status === 'qr' || Boolean(qrCodeUrl)) ? (
              <span className="tag" style={{ background: '#fef08a', color: '#854d0e', fontWeight: 'bold' }}>
                🟡 Scan QR Code
              </span>
            ) : status === 'offline' ? (
              <span className="tag" style={{ background: '#fee2e2', color: '#b91c1c', fontWeight: 'bold' }}>
                ⚪ Gateway Offline
              </span>
            ) : (
              <span className="tag" style={{ background: '#fee2e2', color: '#b91c1c', fontWeight: 'bold' }}>
                🔴 Disconnected
              </span>
            )}
          </div>
        </div>

        {status === 'offline' && (
          <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #ef4444', borderRadius: '10px', padding: '12px', fontSize: '12px', color: '#fca5a5', marginBottom: '12px' }}>
            <div style={{ fontWeight: 'bold', color: '#ef4444', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>⚠️ WhatsApp Connector is Offline</span>
            </div>
            <p style={{ margin: '0 0 10px 0', lineHeight: 1.4, color: '#fecaca' }}>
              The local WhatsApp background sender is not currently running on <code>{gatewayUrl}</code>.
            </p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="chip on"
                style={{ background: '#10b981', color: '#fff', border: 'none', padding: '6px 12px', fontWeight: 'bold' }}
                disabled={isStarting}
                onClick={handleStartService}
              >
                {isStarting ? 'Starting... ⏳' : '⚡ Start Connector in Background'}
              </button>
              <button
                type="button"
                className="chip"
                style={{ background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: '11px' }}
                onClick={() => {
                  say('💡 Permanent Solution: Double-click "setup-auto-start.bat" once in your project folder! It will automatically start WhatsApp in the background whenever your PC boots up.');
                }}
              >
                ⚙️ Auto-Start on PC Boot
              </button>
            </div>
          </div>
        )}

        {/* QR Code Container */}
        {qrCodeUrl && (
          <div style={{ textAlign: 'center', background: '#fff', borderRadius: '12px', padding: '14px', margin: '10px 0', color: '#0f172a' }}>
            <b style={{ fontSize: '14px', color: '#0f172a' }}>📲 Scan to Link WhatsApp</b>
            <p style={{ fontSize: '11.5px', color: '#475569', margin: '4px 0 10px' }}>
              Open WhatsApp on your restaurant phone &rarr; <b>Settings / 3-dots &rarr; Linked Devices &rarr; Link a Device</b> &rarr; Point camera at this QR code.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrCodeUrl}
              alt="WhatsApp Linked Device QR"
              width={200}
              height={200}
              style={{ display: 'block', margin: '0 auto', borderRadius: '8px' }}
            />
          </div>
        )}

        <div className="row" style={{ gap: '8px', flexWrap: 'wrap' }}>
          {status !== 'connected' ? (
            <button
              type="button"
              className="chip on"
              disabled={isStarting}
              onClick={handleConnect}
            >
              {isStarting ? 'Connecting... ⏳' : '🔗 Link WhatsApp Device (Show QR)'}
            </button>
          ) : (
            <button
              type="button"
              className="chip"
              style={{ color: '#ef4444', borderColor: '#ef4444' }}
              onClick={handleDisconnect}
            >
              ❌ Disconnect Session
            </button>
          )}

          <button
            type="button"
            className="chip"
            onClick={async () => {
              const res = await getWhatsAppStatus(gatewayUrl, activeWorkspaceSlug);
              setStatus(res.ok ? res.status : 'offline');
              setPhone(res.phone || null);
              say(res.ok ? `Gateway status: ${res.status}` : 'Gateway offline');
            }}
          >
            🔄 Check Status
          </button>

          <a
            href={gatewayUrl}
            target="_blank"
            rel="noreferrer"
            className="chip"
            style={{ textDecoration: 'none', color: '#38bdf8', borderColor: '#38bdf8' }}
          >
            🌐 Open Standalone Connector ({gatewayUrl})
          </a>
        </div>

        <div style={{ marginTop: '10px', fontSize: '11.5px', color: '#94a3b8', lineHeight: 1.5 }}>
          💡 <b>Tip:</b> You can also open{' '}
          <a href="http://localhost:5050" target="_blank" rel="noreferrer" style={{ color: '#38bdf8', fontWeight: 600 }}>
            http://localhost:5050
          </a>{' '}
          directly in your browser to view the dedicated connector UI, scan the QR code, and monitor live WhatsApp socket events.
        </div>
      </div>

      {/* 4. Gateway URL Configuration */}
      <div>
        <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
          Gateway URL (Default: <code>http://localhost:5050</code> or your cloud VPS URL)
        </div>
        <input
          value={gatewayUrl}
          onChange={(e) => setGatewayUrl(e.target.value)}
          placeholder="http://localhost:5050"
          className="inp"
          style={{ width: '100%', marginBottom: '8px' }}
        />
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <button
            type="button"
            className="chip on"
            onClick={handleSave}
          >
            💾 Save WhatsApp Gateway Settings
          </button>
          <button
            type="button"
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => {
              setGatewayUrl('http://192.168.29.101:5050');
              saveGoogleConfig({ whatsappGatewayUrl: 'http://192.168.29.101:5050' });
              say('Gateway URL set to Local Wi-Fi IP: http://192.168.29.101:5050 📶');
            }}
          >
            📶 Use Local Wi-Fi IP (192.168.29.101:5050)
          </button>
        </div>
      </div>

      {/* 5. Live Test Message Dispatch */}
      {status === 'connected' && (
        <div style={{ borderTop: '1px dashed #5a4690', paddingTop: '10px' }}>
          <b style={{ fontSize: '12px' }}>🧪 Test Background WhatsApp Message</b>
          <p className="mu" style={{ fontSize: '11px', margin: '2px 0 6px' }}>
            Send an instant test message to verify background delivery to any phone number
          </p>
          <div className="row" style={{ gap: '6px' }}>
            <input
              value={testMob}
              onChange={(e) => setTestMob(e.target.value)}
              placeholder="10-digit mobile number"
              className="inp"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="chip on"
              disabled={isSendingTest}
              onClick={handleSendTest}
            >
              {isSendingTest ? 'Sending... ⏳' : '📲 Send Test'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function WhatsAppTemplatesManagerSection() {
  const { S, saveGoogleConfig, activeWorkspaceSlug, say } = useTadka();

  // Initialize templates from config or defaults
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>(() => {
    const existing = S.googleConfig.whatsappTemplates;
    if (existing && Array.isArray(existing) && existing.length > 0) {
      return existing;
    }
    return DEFAULT_WHATSAPP_TEMPLATES;
  });

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => templates[0]?.id || 'tpl-stage1-prepaid'
  );

  const [headerBannerUrl, setHeaderBannerUrl] = useState<string>(
    S.googleConfig.whatsappHeaderBannerUrl || ''
  );

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [testMobile, setTestMobile] = useState<string>('');
  const [isSendingTest, setIsSendingTest] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // Sync when S.googleConfig changes externally
  useEffect(() => {
    if (S.googleConfig.whatsappTemplates && Array.isArray(S.googleConfig.whatsappTemplates)) {
      setTemplates(S.googleConfig.whatsappTemplates);
    }
    if (typeof S.googleConfig.whatsappHeaderBannerUrl === 'string') {
      setHeaderBannerUrl(S.googleConfig.whatsappHeaderBannerUrl);
    }
  }, [S.googleConfig.whatsappTemplates, S.googleConfig.whatsappHeaderBannerUrl]);

  const currentTemplate = useMemo(() => {
    return templates.find((t) => t.id === selectedTemplateId) || templates[0] || DEFAULT_WHATSAPP_TEMPLATES[0];
  }, [templates, selectedTemplateId]);

  const updateCurrentTemplate = (patch: Partial<WhatsAppTemplate>) => {
    setTemplates((prev) =>
      prev.map((t) => (t.id === currentTemplate.id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t))
    );
  };

  const handleBannerUpload = (file: File | null) => {
    if (!file || !file.type.startsWith('image/')) {
      say('Please choose a valid image file (PNG, JPG, WebP)');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const src = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 800;
        let w = img.width;
        let h = img.height;
        if (w > maxW) {
          h = Math.round((h * maxW) / w);
          w = maxW;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL('image/jpeg', 0.85);
          setHeaderBannerUrl(compressed);
          say('Restaurant banner image loaded & compressed! 🖼️✅');
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const insertVariableAtCursor = (varKey: string) => {
    const textarea = textareaRef.current;
    const insertion = `{{${varKey}}}`;
    if (!textarea) {
      updateCurrentTemplate({
        templateText: (currentTemplate.templateText || '') + ' ' + insertion,
      });
      return;
    }
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const oldText = currentTemplate.templateText || '';
    const newText = oldText.substring(0, start) + insertion + oldText.substring(end);
    updateCurrentTemplate({ templateText: newText });

    setTimeout(() => {
      textarea.focus();
      const pos = start + insertion.length;
      textarea.setSelectionRange(pos, pos);
    }, 20);
  };

  const wrapSelectionWith = (prefix: string, suffix: string = prefix) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? 0;
    const text = currentTemplate.templateText || '';
    const selected = text.substring(start, end) || 'text';
    const wrapped = `${prefix}${selected}${suffix}`;
    const newText = text.substring(0, start) + wrapped + text.substring(end);
    updateCurrentTemplate({ templateText: newText });

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    }, 20);
  };

  const handleResetStageToDefault = () => {
    const def = DEFAULT_WHATSAPP_TEMPLATES.find((t) => t.id === currentTemplate.id);
    if (!def) {
      say('No default found for this stage');
      return;
    }
    updateCurrentTemplate({
      name: def.name,
      mode: def.mode,
      templateText: def.templateText,
      enabled: def.enabled,
    });
    say(`Reset "${currentTemplate.name}" to default template 🔄`);
  };

  const handleResetAllToDefault = () => {
    if (typeof window !== 'undefined' && !window.confirm('Reset ALL WhatsApp templates to initial default system templates?')) {
      return;
    }
    setTemplates(DEFAULT_WHATSAPP_TEMPLATES);
    say('All WhatsApp templates reset to default 🔄');
  };

  const handleSaveAll = () => {
    setIsSaving(true);
    saveGoogleConfig({
      whatsappTemplates: templates,
      whatsappHeaderBannerUrl: headerBannerUrl.trim(),
    });
    say('WhatsApp templates & restaurant banner saved to Google Sheets! 💾✅');
    setTimeout(() => setIsSaving(false), 600);
  };

  // Sample data dictionary for live preview (100% dynamic per restaurant)
  const sampleData = useMemo(() => {
    const restName = (S.googleConfig.restaurantName || '').trim() || 'Your Restaurant';
    const upiId = (S.googleConfig.upiId || '').trim() || 'yourbusiness@upi';
    const gstRate = S.googleConfig.gstRate ?? 5;
    const subtotal = 240;
    const discount = 50;
    const taxable = Math.max(0, subtotal - discount);
    const gstAmt = Math.round((taxable * gstRate) / 100);
    const total = taxable + gstAmt;
    const invNo = generateTaxInvoiceNumber({ counterNo: 'C7', orderId: 'ORD-8437' });
    const payLink = buildUpiUri({
      upiId,
      payeeName: restName.replace(/\s+/g, '-'),
      amount: total,
      note: invNo,
    });

    const socialParts: string[] = [];
    if (S.googleConfig.googleReviewUrl) socialParts.push(`⭐ Google Review: ${S.googleConfig.googleReviewUrl}`);
    if (S.googleConfig.instagramHandle) socialParts.push(`📸 Instagram: @${S.googleConfig.instagramHandle.replace(/^@/, '')}`);
    if (S.googleConfig.facebookUrl) socialParts.push(`👍 Facebook: ${S.googleConfig.facebookUrl}`);
    if (socialParts.length === 0) {
      socialParts.push('⭐ Google Review: https://g.page/r/your-restaurant-review', '📸 Instagram: @yourrestaurant');
    }

    const offerParts: string[] = [];
    if (S.googleConfig.rewardRules?.couponCode) {
      offerParts.push(`🎉 Use code *${S.googleConfig.rewardRules.couponCode}* for ₹${S.googleConfig.rewardRules.couponValue || 50} OFF`);
    }
    offerParts.push('🌟 Collect 5 stars to unlock a Free Welcome Dessert on your next visit!');

    const { dateFormatted, timeFormatted } = formatIndianDateTime(new Date().toISOString());

    return {
      restaurantName: restName,
      restaurantTagline: S.googleConfig.restaurantTagline || 'Authentic Flavors, Fresh Every Day',
      greetings: `Namaste! Welcome to ${restName} 🙏`,
      customerName: 'Pradeep',
      customerMobile: '+919819984437',
      counterNo: 'C7',
      tableNo: 'Table 3',
      orderId: 'ORD-8437',
      orderStatusText: '👨‍🍳 Your order has been sent to the kitchen and is under preparation!',
      itemsSummaryText: '• 1× Paneer Kathi Roll = ₹100\n• 2× Mango Masala Cooler = ₹140',
      invoiceNo: invNo,
      invoiceDate: `${dateFormatted}, ${timeFormatted}`,
      gstin: S.googleConfig.gstin ? `🏛️ GSTIN: ${S.googleConfig.gstin}` : '🏛️ GSTIN: 27AABCU9603R1ZM',
      subtotal,
      discountAmount: discount,
      gstRate,
      gstAmount: gstAmt,
      totalAmount: total,
      paymentLink: payLink,
      socialLinksText: socialParts.join('\n'),
      currentOffersText: offerParts.join('\n'),
    };
  }, [S.googleConfig]);

  const livePreviewText = useMemo(() => {
    return renderWhatsAppTemplate(currentTemplate.templateText || '', sampleData);
  }, [currentTemplate.templateText, sampleData]);

  const handleSendTestMessage = async () => {
    const rawMob = testMobile.trim().replace(/\D/g, '');
    if (rawMob.length < 10) {
      say('Please enter a 10-digit mobile number for WhatsApp test');
      return;
    }
    setIsSendingTest(true);
    try {
      const gatewayUrl = S.googleConfig.whatsappGatewayUrl || 'http://localhost:5050';
      const res = await sendDirectWhatsAppMessage({
        to: rawMob,
        text: livePreviewText,
        imageUrl: headerBannerUrl.trim() || undefined,
        gatewayUrl,
        sessionId: activeWorkspaceSlug,
      });
      if (res.ok) {
        say(`Test WhatsApp template delivered to ${rawMob}! 📲✅`);
      } else {
        say(`Failed to send test: ${res.error || 'Check gateway connection'}`);
      }
    } catch (err: any) {
      say(`Error: ${err?.message || 'Failed to dispatch test message'}`);
    } finally {
      setIsSendingTest(false);
    }
  };

  const filteredVariables = useMemo(() => {
    if (activeCategory === 'all') return TEMPLATE_VARIABLES;
    return TEMPLATE_VARIABLES.filter((v) => v.category === activeCategory);
  }, [activeCategory]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <p className="mu" style={{ margin: '0', fontSize: '12px', lineHeight: 1.5 }}>
        Customize WhatsApp messages for every stage of your restaurant. Drag &amp; drop or click variables like{' '}
        <code>{'{{invoice_no}}'}</code>, <code>{'{{payment_link}}'}</code>, <code>{'{{gst_amount}}'}</code>,{' '}
        <code>{'{{current_offers}}'}</code>, and upload a header banner. All changes sync directly to Google Sheets!
      </p>

      {/* 1. Restaurant Header Banner Manager */}
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.22)',
          borderRadius: '12px',
          padding: '12px',
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div className="row sp" style={{ marginBottom: '8px' }}>
          <div>
            <b style={{ fontSize: '13px' }}>🖼️ Restaurant Header Banner (All Templates)</b>
            <div className="mu" style={{ fontSize: '11px' }}>
              Sent as the top visual header image with every WhatsApp message
            </div>
          </div>
          {headerBannerUrl && (
            <button
              type="button"
              className="chip"
              style={{ fontSize: '11px', color: '#f87171', borderColor: '#f87171' }}
              onClick={() => {
                setHeaderBannerUrl('');
                say('Header banner cleared');
              }}
            >
              🗑️ Clear Banner
            </button>
          )}
        </div>

        {/* Banner Preview & Controls */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          {headerBannerUrl ? (
            <div
              style={{
                width: '180px',
                height: '90px',
                borderRadius: '8px',
                overflow: 'hidden',
                background: '#111',
                border: '1px solid #444',
                position: 'relative',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={headerBannerUrl}
                alt="Restaurant Banner Preview"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          ) : (
            <div
              style={{
                width: '180px',
                height: '90px',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px dashed #666',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                color: '#888',
                textAlign: 'center',
                padding: '6px',
              }}
            >
              No Banner Image
            </div>
          )}

          <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div className="row" style={{ gap: '6px' }}>
              <input
                ref={bannerInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files?.[0]) {
                    handleBannerUpload(e.target.files[0]);
                  }
                }}
              />
              <button
                type="button"
                className="chip on"
                style={{ fontSize: '11.5px' }}
                onClick={() => bannerInputRef.current?.click()}
              >
                📁 Upload Banner File
              </button>
            </div>
            <div style={{ fontSize: '11px', color: '#aaa' }}>Or paste an image web URL:</div>
            <input
              value={headerBannerUrl}
              onChange={(e) => setHeaderBannerUrl(e.target.value)}
              placeholder="https://example.com/restaurant-banner.jpg"
              className="inp"
              style={{ width: '100%', fontSize: '11.5px' }}
            />
          </div>
        </div>
      </div>

      {/* 2. Stage Switcher Tabs */}
      <div>
        <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>
          Select Message Stage to Edit:
        </div>
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
          {templates.map((tpl) => {
            const isSelected = tpl.id === currentTemplate.id;
            let icon = '💬';
            if (tpl.stage === 'order_prepaid') icon = '💳';
            else if (tpl.stage === 'order_postpaid') icon = '👨‍🍳';
            else if (tpl.stage === 'order_delivered') icon = '🍱';
            else if (tpl.stage === 'bill_dispatch') icon = '🧾';
            else if (tpl.stage === 'feedback') icon = '⭐';
            else if (tpl.stage === 'special_offer') icon = '🎉';

            return (
              <button
                key={tpl.id}
                type="button"
                className={`chip ${isSelected ? 'on' : ''}`}
                style={{
                  fontSize: '11.5px',
                  whiteSpace: 'nowrap',
                  fontWeight: isSelected ? 700 : 500,
                  border: isSelected ? '1px solid #10b981' : undefined,
                  opacity: tpl.enabled ? 1 : 0.6,
                }}
                onClick={() => setSelectedTemplateId(tpl.id)}
              >
                <span>{icon}</span>
                <span>{tpl.name.split(':')[0] || tpl.name}</span>
                {!tpl.enabled && <span style={{ fontSize: '10px', color: '#f87171' }}>(Off)</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Stage Configuration & Mode Selector */}
      <div
        style={{
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '10px',
          padding: '10px 12px',
        }}
      >
        <div className="row sp" style={{ flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
          <div style={{ flex: 1, minWidth: '200px' }}>
            <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '2px' }}>Template Title:</div>
            <input
              value={currentTemplate.name}
              onChange={(e) => updateCurrentTemplate({ name: e.target.value })}
              className="inp"
              style={{ width: '100%', fontWeight: 600, fontSize: '12.5px' }}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {/* Mode Selector */}
            <div>
              <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '2px' }}>Applies To:</div>
              <div className="row" style={{ gap: '4px' }}>
                <button
                  type="button"
                  className={`chip ${currentTemplate.mode === 'prepaid' ? 'on' : ''}`}
                  style={{ fontSize: '11px', padding: '3px 8px' }}
                  onClick={() => updateCurrentTemplate({ mode: 'prepaid' })}
                >
                  💳 Prepaid
                </button>
                <button
                  type="button"
                  className={`chip ${currentTemplate.mode === 'postpaid' ? 'on' : ''}`}
                  style={{ fontSize: '11px', padding: '3px 8px' }}
                  onClick={() => updateCurrentTemplate({ mode: 'postpaid' })}
                >
                  👨‍🍳 Postpaid
                </button>
                <button
                  type="button"
                  className={`chip ${currentTemplate.mode === 'both' ? 'on' : ''}`}
                  style={{ fontSize: '11px', padding: '3px 8px' }}
                  onClick={() => updateCurrentTemplate({ mode: 'both' })}
                >
                  🌐 Both
                </button>
              </div>
            </div>

            {/* Active Toggle */}
            <div>
              <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '2px' }}>Status:</div>
              <button
                type="button"
                className={`chip ${currentTemplate.enabled ? 'on' : ''}`}
                style={{ fontSize: '11px', padding: '3px 8px' }}
                onClick={() => updateCurrentTemplate({ enabled: !currentTemplate.enabled })}
              >
                {currentTemplate.enabled ? '🟢 Active' : '⚪ Disabled'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Drag & Drop / Clickable Variable Chips Toolbar */}
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.28)',
          borderRadius: '10px',
          padding: '10px',
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div className="row sp" style={{ marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
          <b style={{ fontSize: '12px' }}>✨ Drag &amp; Drop or Click Variables to Insert:</b>
          <div className="row" style={{ gap: '4px' }}>
            {(['all', 'core', 'order', 'billing', 'links'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip ${activeCategory === cat ? 'on' : ''}`}
                style={{ fontSize: '10.5px', padding: '2px 7px' }}
                onClick={() => setActiveCategory(cat)}
              >
                {cat === 'all'
                  ? 'All'
                  : cat === 'core'
                    ? 'Brand'
                    : cat === 'order'
                      ? 'Order/Kitchen'
                      : cat === 'billing'
                        ? 'Bill/GST'
                        : 'Links/Offers'}
              </button>
            ))}
          </div>
        </div>

        {/* Chips list */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '130px', overflowY: 'auto' }}>
          {filteredVariables.map((v) => (
            <button
              key={v.key}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', `{{${v.key}}}`);
              }}
              onClick={() => insertVariableAtCursor(v.key)}
              title={`${v.description} (e.g. ${v.example})`}
              className="chip"
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                cursor: 'pointer',
                background: 'rgba(16, 185, 129, 0.1)',
                borderColor: '#10b981',
                color: '#6ee7b7',
              }}
            >
              + {`{{${v.key}}}`}
            </button>
          ))}
        </div>
        <div style={{ fontSize: '10.5px', color: '#94a3b8', marginTop: '6px' }}>
          💡 <i>Tip: Click any variable chip to insert at current cursor position, or drag into the text editor.</i>
        </div>
      </div>

      {/* 5. Editor & Live WhatsApp Bubble Simulation Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
        {/* Left: Template Text Editor */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div className="row sp">
            <b style={{ fontSize: '12px' }}>✏️ Template Text Editor:</b>
            <div className="row" style={{ gap: '4px' }}>
              <button
                type="button"
                className="chip"
                style={{ fontSize: '10.5px', padding: '2px 6px' }}
                onClick={() => wrapSelectionWith('*')}
                title="Bold (*text*)"
              >
                <b>B</b>
              </button>
              <button
                type="button"
                className="chip"
                style={{ fontSize: '10.5px', padding: '2px 6px' }}
                onClick={() => wrapSelectionWith('_')}
                title="Italic (_text_)"
              >
                <i>I</i>
              </button>
              <button
                type="button"
                className="chip"
                style={{ fontSize: '10.5px', padding: '2px 6px' }}
                onClick={() => wrapSelectionWith('~')}
                title="Strikethrough (~text~)"
              >
                <s>S</s>
              </button>
              <button
                type="button"
                className="chip"
                style={{ fontSize: '10.5px', padding: '2px 6px' }}
                onClick={() => insertVariableAtCursor('payment_link')}
                title="Insert Payment Link"
              >
                🔗 Pay Link
              </button>
              <button
                type="button"
                className="chip"
                style={{ fontSize: '10.5px', padding: '2px 6px' }}
                onClick={handleResetStageToDefault}
                title="Reset this stage to default"
              >
                🔄 Reset
              </button>
            </div>
          </div>

          <textarea
            ref={textareaRef}
            value={currentTemplate.templateText}
            onChange={(e) => updateCurrentTemplate({ templateText: e.target.value })}
            onDrop={(e) => {
              e.preventDefault();
              const droppedData = e.dataTransfer.getData('text/plain');
              if (droppedData) {
                const textarea = textareaRef.current;
                if (!textarea) return;
                const start = textarea.selectionStart ?? textarea.value.length;
                const end = textarea.selectionEnd ?? textarea.value.length;
                const oldText = currentTemplate.templateText || '';
                const newText = oldText.substring(0, start) + droppedData + oldText.substring(end);
                updateCurrentTemplate({ templateText: newText });
              }
            }}
            placeholder="Type your WhatsApp template here..."
            className="inp"
            style={{
              width: '100%',
              minHeight: '280px',
              fontFamily: 'monospace',
              fontSize: '12px',
              lineHeight: 1.5,
              resize: 'vertical',
              padding: '10px',
              background: '#0d1117',
              color: '#f0f6fc',
              border: '1px solid #30363d',
              borderRadius: '8px',
            }}
          />
        </div>

        {/* Right: Live WhatsApp Chat Simulation Bubble */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div className="row sp">
            <b style={{ fontSize: '12px' }}>📱 Live Customer WhatsApp Preview:</b>
            <span style={{ fontSize: '11px', color: '#10b981' }}>● Real-time Simulation</span>
          </div>

          {/* WhatsApp Window Shell */}
          <div
            style={{
              background: '#0b141a',
              borderRadius: '12px',
              overflow: 'hidden',
              border: '1px solid #222d34',
              display: 'flex',
              flexDirection: 'column',
              minHeight: '280px',
            }}
          >
            {/* WhatsApp Header Bar */}
            <div
              style={{
                background: '#202c33',
                padding: '8px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  background: '#128c7e',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '13px',
                  color: '#fff',
                }}
              >
                {(S.googleConfig.restaurantName || 'R')[0]}
              </div>
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#e9edef' }}>
                  {S.googleConfig.restaurantName || 'Your Restaurant'}
                </div>
                <div style={{ fontSize: '10.5px', color: '#8696a0' }}>Online · Business Account</div>
              </div>
            </div>

            {/* Chat Body */}
            <div
              style={{
                padding: '12px',
                background: 'linear-gradient(rgba(11, 20, 26, 0.96), rgba(11, 20, 26, 0.96)), repeating-linear-gradient(45deg, #0b141a, #0b141a 10px, #111b21 10px, #111b21 20px)',
                flex: 1,
                overflowY: 'auto',
                maxHeight: '380px',
              }}
            >
              {/* WhatsApp Message Bubble */}
              <div
                style={{
                  background: '#005c4b',
                  color: '#e9edef',
                  borderRadius: '8px 8px 2px 8px',
                  padding: headerBannerUrl ? '0' : '8px 10px',
                  maxWidth: '92%',
                  marginLeft: 'auto',
                  boxShadow: '0 1px 2px rgba(0, 0, 0, 0.3)',
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                {/* Header Banner Preview in Bubble */}
                {headerBannerUrl && (
                  <div style={{ width: '100%', maxHeight: '140px', overflow: 'hidden', background: '#000' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={headerBannerUrl}
                      alt="WhatsApp Header Banner"
                      style={{ width: '100%', height: 'auto', display: 'block', objectFit: 'cover' }}
                    />
                  </div>
                )}

                <div style={{ padding: headerBannerUrl ? '8px 10px' : '0' }}>
                  <div
                    style={{
                      whiteSpace: 'pre-wrap',
                      fontSize: '11.5px',
                      lineHeight: 1.45,
                      wordBreak: 'break-word',
                    }}
                  >
                    {livePreviewText}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      gap: '3px',
                      fontSize: '10px',
                      color: '#8696a0',
                      marginTop: '4px',
                    }}
                  >
                    <span>08:30 AM</span>
                    <span style={{ color: '#53bdeb', fontWeight: 'bold' }}>✓✓</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 6. Action Bar: Save & Test Dispatch */}
      <div
        style={{
          borderTop: '1px dashed #5a4690',
          paddingTop: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div className="row" style={{ gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="chip on"
            style={{ fontWeight: 700 }}
            disabled={isSaving}
            onClick={handleSaveAll}
          >
            {isSaving ? 'Saving... ⏳' : '💾 Save & Sync WhatsApp Templates'}
          </button>

          <button
            type="button"
            className="chip"
            style={{ fontSize: '11px', color: '#f87171' }}
            onClick={handleResetAllToDefault}
          >
            ⚠️ Reset All Templates to Default
          </button>
        </div>

        {/* Live Test Send */}
        <div className="row" style={{ gap: '6px', flex: 1, maxWidth: '340px' }}>
          <input
            value={testMobile}
            onChange={(e) => setTestMobile(e.target.value)}
            placeholder="10-digit mobile number"
            className="inp"
            style={{ flex: 1, fontSize: '11.5px' }}
          />
          <button
            type="button"
            className="chip on"
            style={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}
            disabled={isSendingTest}
            onClick={handleSendTestMessage}
          >
            {isSendingTest ? 'Sending... ⏳' : '📲 Send Test'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminPortalView() {
  const {
    S,
    activeWorkspaceSlug,
    isStandaloneMode,
    updateState,
    addStaff,
    toggleManagerAccess,
    toggleStaffActive,
    checkLogin,
    saveMenuDish,
    deleteMenuDish,
    addTable,
    updateTable,
    removeTable,
    resetTables,
    regenerateTableQr,
    setActiveTable,
    toggleTableActive,
    setTableActive,
    resetDemoState,
    saveGoogleConfig,
    syncToGoogleSheets,
    say,
    uploadMediaToDrive,
  } = useTadka();

  const isBhartDhab =
    activeWorkspaceSlug === 'bhart-dhab' ||
    activeWorkspaceSlug === 'bharat-dhaba' ||
    activeWorkspaceSlug === 'bharat-dhab';
  const defaultRestaurantName = isBhartDhab ? 'Bharat Dhaba' : 'Tadka Truck';
  const defaultUpiName = isBhartDhab ? 'EXOTICA HOLIDAYS' : 'Tadka Truck';
  const defaultUpiId = isBhartDhab ? 'info.exoticaholidays@oksbi' : '';
  const defaultIgHandle = isBhartDhab ? '@bharatdhaba' : '@tadkatruck';
  const defaultSocTag = isBhartDhab ? '#BharatDhaba @bharatdhaba' : '#TadkaTruck @tadkatruck';

  const [staffName, setStaffName] = useState('');
  const [staffMob, setStaffMob] = useState('');
  const [checkMob, setCheckMob] = useState('');
  const [appStyleInput, setAppStyleInput] = useState<
    'style1' | 'style2' | 'style3' | 'style4' | 'style5' | 'style6'
  >(
    S.googleConfig.appStyle === 'style6'
      ? 'style6'
      : S.googleConfig.appStyle === 'style5'
        ? 'style5'
        : S.googleConfig.appStyle === 'style4'
          ? 'style4'
          : S.googleConfig.appStyle === 'style3'
            ? 'style3'
            : S.googleConfig.appStyle === 'style2'
              ? 'style2'
              : 'style1'
  );
  const [restaurantNameInput, setRestaurantNameInput] = useState(() => {
    const rName = S.googleConfig.restaurantName;
    if (isBhartDhab && (!rName || rName === 'Tadka Truck')) return 'Bharat Dhaba';
    return rName || defaultRestaurantName;
  });
  const [restaurantTaglineInput, setRestaurantTaglineInput] = useState(
    S.googleConfig.restaurantTagline || ''
  );
  const [menuLanguagesInput, setMenuLanguagesInput] = useState<MenuLanguageOption[]>(
    S.googleConfig.menuLanguages?.length
      ? S.googleConfig.menuLanguages
      : DEFAULT_MENU_LANGUAGES
  );
  const [newLangLabel, setNewLangLabel] = useState('');
  const [editingLangCode, setEditingLangCode] = useState<string | null>(null);
  const [editingLangLabel, setEditingLangLabel] = useState('');
  const [dietaryFiltersInput, setDietaryFiltersInput] = useState<DietaryFilterOption[]>(
    S.googleConfig.dietaryFilters
      ? S.googleConfig.dietaryFilters
      : DEFAULT_DIETARY_FILTERS
  );
  const [newDietaryEmoji, setNewDietaryEmoji] = useState('🍗');
  const [newDietaryLabel, setNewDietaryLabel] = useState('');
  const [editingDietaryId, setEditingDietaryId] = useState<string | null>(null);
  const [editingDietaryEmoji, setEditingDietaryEmoji] = useState('');
  const [editingDietaryLabel, setEditingDietaryLabel] = useState('');
  const [revUrlInput, setRevUrlInput] = useState(
    S.googleConfig.googleReviewUrl || ''
  );
  const [igHandleInput, setIgHandleInput] = useState(() => {
    const ig = S.googleConfig.instagramHandle;
    if (isBhartDhab && (!ig || ig === '@tadkatruck')) return '@bharatdhaba';
    return ig || defaultIgHandle;
  });
  const [fbUrlInput, setFbUrlInput] = useState(S.googleConfig.facebookUrl || '');
  const [socTagInput, setSocTagInput] = useState(() => {
    const st = S.googleConfig.socialTag;
    if (isBhartDhab && (!st || st.includes('TadkaTruck'))) return '#BharatDhaba @bharatdhaba';
    return st || defaultSocTag;
  });
  const [upiIdInput, setUpiIdInput] = useState(() => {
    const raw = S.googleConfig.upiId;
    if (isBhartDhab && (!raw || raw === 'pradeepparmar9022@okaxis')) return 'info.exoticaholidays@oksbi';
    return raw || defaultUpiId;
  });
  const [upiNameInput, setUpiNameInput] = useState(() => {
    const uName = S.googleConfig.upiName;
    if (isBhartDhab && (!uName || uName === 'Tadka Truck' || uName === 'PRADEEP PARMAR')) return 'EXOTICA HOLIDAYS';
    return uName || defaultUpiName;
  });
  const [upiQrImageUrlInput, setUpiQrImageUrlInput] = useState(
    S.googleConfig.upiQrImageUrl || ''
  );
  const [gstEnabledInput, setGstEnabledInput] = useState(
    S.googleConfig.gstEnabled !== false
  );
  const [gstRateInput, setGstRateInput] = useState(
    String(S.googleConfig.gstRate ?? 5)
  );
  const [gstModeInput, setGstModeInput] = useState<'bill' | 'item'>(
    S.googleConfig.gstMode === 'item' ? 'item' : 'bill'
  );
  const [gstinInput, setGstinInput] = useState(S.googleConfig.gstin || '');
  const [billingModelInput, setBillingModelInput] = useState<'prepaid' | 'postpaid'>(
    S.googleConfig.billingModel || 'postpaid'
  );
  const [postpaidWaiterApprovalInput, setPostpaidWaiterApprovalInput] = useState<boolean>(
    Boolean(S.googleConfig.postpaidWaiterApproval)
  );
  const [paymentHubTab, setPaymentHubTab] = useState<'qr_upi' | 'recon' | 'webhook'>('qr_upi');

  // Track fields being actively edited so background Google Sheets polling never overwrites user's typing
  const dirtyFieldsRef = useRef<Set<string>>(new Set());
  const prevSlugRef = useRef(activeWorkspaceSlug);

  useEffect(() => {
    if (prevSlugRef.current !== activeWorkspaceSlug) {
      prevSlugRef.current = activeWorkspaceSlug;
      dirtyFieldsRef.current.clear();
    }
  }, [activeWorkspaceSlug]);

  // Keep Admin form inputs synced when Google Sheets finishes pulling S.googleConfig (without overwriting dirty fields)
  useEffect(() => {
    if (!dirtyFieldsRef.current.has('appStyle')) {
      setAppStyleInput(
        S.googleConfig.appStyle === 'style6'
          ? 'style6'
          : S.googleConfig.appStyle === 'style5'
            ? 'style5'
            : S.googleConfig.appStyle === 'style4'
              ? 'style4'
              : S.googleConfig.appStyle === 'style3'
                ? 'style3'
                : S.googleConfig.appStyle === 'style2'
                  ? 'style2'
                  : 'style1'
      );
    }
    if (!dirtyFieldsRef.current.has('restaurantName')) {
      const rName = S.googleConfig.restaurantName;
      setRestaurantNameInput(
        isBhartDhab && (!rName || rName === 'Tadka Truck')
          ? 'Bharat Dhaba'
          : rName || defaultRestaurantName
      );
    }
    if (!dirtyFieldsRef.current.has('restaurantTagline')) {
      setRestaurantTaglineInput(S.googleConfig.restaurantTagline || '');
    }
    if (!dirtyFieldsRef.current.has('menuLanguages')) {
      if (S.googleConfig.menuLanguages?.length) {
        setMenuLanguagesInput(S.googleConfig.menuLanguages);
      } else if (S.googleConfig.enabledLanguages?.length) {
        setMenuLanguagesInput(
          DEFAULT_MENU_LANGUAGES.map((l) => ({
            ...l,
            enabled: S.googleConfig.enabledLanguages!.includes(l.code),
          }))
        );
      }
    }
    if (!dirtyFieldsRef.current.has('dietaryFilters')) {
      if (S.googleConfig.dietaryFilters) {
        setDietaryFiltersInput(S.googleConfig.dietaryFilters);
      } else {
        setDietaryFiltersInput(
          DEFAULT_DIETARY_FILTERS.map((f) => ({
            ...f,
            enabled:
              f.id === 'veg'
                ? S.googleConfig.showVegFilter !== false
                : f.id === 'jain'
                  ? S.googleConfig.showJainFilter !== false
                  : f.enabled,
          }))
        );
      }
    }
    if (!dirtyFieldsRef.current.has('googleReviewUrl')) {
      setRevUrlInput(S.googleConfig.googleReviewUrl || '');
    }
    if (!dirtyFieldsRef.current.has('instagramHandle')) {
      const ig = S.googleConfig.instagramHandle;
      setIgHandleInput(
        isBhartDhab && (!ig || ig === '@tadkatruck')
          ? '@bharatdhaba'
          : ig || defaultIgHandle
      );
    }
    if (!dirtyFieldsRef.current.has('facebookUrl')) {
      setFbUrlInput(S.googleConfig.facebookUrl || '');
    }
    if (!dirtyFieldsRef.current.has('socialTag')) {
      const st = S.googleConfig.socialTag;
      setSocTagInput(
        isBhartDhab && (!st || st.includes('TadkaTruck'))
          ? '#BharatDhaba @bharatdhaba'
          : st || defaultSocTag
      );
    }
    if (!dirtyFieldsRef.current.has('upiId')) {
      const uId = S.googleConfig.upiId;
      setUpiIdInput(
        isBhartDhab && (!uId || uId === 'pradeepparmar9022@okaxis')
          ? 'info.exoticaholidays@oksbi'
          : uId || defaultUpiId
      );
    }
    if (!dirtyFieldsRef.current.has('upiName')) {
      const uName = S.googleConfig.upiName;
      setUpiNameInput(
        isBhartDhab && (!uName || uName === 'Tadka Truck' || uName === 'PRADEEP PARMAR')
          ? 'EXOTICA HOLIDAYS'
          : uName || defaultUpiName
      );
    }
    if (!dirtyFieldsRef.current.has('upiQrImageUrl')) {
      setUpiQrImageUrlInput(S.googleConfig.upiQrImageUrl || '');
    }
    if (!dirtyFieldsRef.current.has('gstEnabled')) {
      setGstEnabledInput(S.googleConfig.gstEnabled !== false);
    }
    if (!dirtyFieldsRef.current.has('gstRate')) {
      setGstRateInput(String(S.googleConfig.gstRate ?? 5));
    }
    if (!dirtyFieldsRef.current.has('gstMode')) {
      setGstModeInput(S.googleConfig.gstMode === 'item' ? 'item' : 'bill');
    }
    if (!dirtyFieldsRef.current.has('gstin')) {
      setGstinInput(S.googleConfig.gstin || '');
    }
    if (!dirtyFieldsRef.current.has('billingModel')) {
      setBillingModelInput(S.googleConfig.billingModel || 'postpaid');
    }
    if (!dirtyFieldsRef.current.has('postpaidWaiterApproval')) {
      setPostpaidWaiterApprovalInput(Boolean(S.googleConfig.postpaidWaiterApproval));
    }
  }, [S.googleConfig]);

  const [openAdminSections, setOpenAdminSections] = useState<
    Record<string, boolean>
  >({
    adminGuide: false,
    customerGuide: false,
    team: true,
    giveAccess: false,
    whatsappBill: false,
    whatsappTemplates: false,
    billingWorkflow: true,
    gstSettings: false,
    rewardMaster: false,
    loginTest: false,
    menuAdmin: false,
    tablesQr: false,
    socialLinks: false,
    storage: false,
    resetDemo: false,
  });

  const toggleAdminSection = (key: string) =>
    setOpenAdminSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const setAllAdmin = (val: boolean) => {
    setOpenAdminSections({
      adminGuide: val,
      customerGuide: val,
      team: val,
      giveAccess: val,
      whatsappBill: val,
      whatsappTemplates: val,
      brandProfile: val,
      billingWorkflow: val,
      gstSettings: val,
      rewardMaster: val,
      loginTest: val,
      menuAdmin: val,
      tablesQr: val,
      socialLinks: val,
      storage: val,
      resetDemo: val,
    });
    setShowMenuAdmin(val);
    setShowQrAdmin(val);
  };

  const [adminSearchQuery, setAdminSearchQuery] = useState('');

  const SECTION_KEYWORDS: Record<string, string> = {
    adminGuide: 'admin setup guide configuration notes role access',
    customerGuide: 'customer ordering app guide notes flow ordering steps',
    team: 'team staff manager chef waiter reception roles members mobile phone',
    giveAccess: 'give access permissions assign role staff invite mobile',
    whatsappBill: 'whatsapp messaging linked device gateway baileys qr code status connection',
    whatsappTemplates: 'whatsapp message templates stage builder prepaid postpaid order delivery invoice bill receipt feedback current offers greetings header banner',
    brandProfile: 'restaurant brand profile name tagline app style theme languages dietary filters veg jain options',
    billingWorkflow: 'qr codes upi payments hub gpay google pay phonepe paytm soundbox prepaid postpaid bank reconciliation webhook standee vpa payment link payment qr',
    gstSettings: 'gst gstin master tax billing percentage single item exempt tax receipt',
    rewards: 'reward approvals customer vouchers stars free dish review claims',
    rewardMaster: 'rewards discounts coupons stars master referral code loyalty points reel discount',
    menuAdmin: 'menu studio dishes add dish price photo category badge ribbon vegetarian jain food items stock',
    tablesQr: 'tables dining qr code generator table token print qr scan table 1 table 2 table 3 patio table stickers active',
    socialLinks: 'social media google review links instagram facebook reels snaps hashtag caption',
    storage: 'google sheet drive storage cloud backup gviz setup apps script sync',
  };

  const isSectionVisible = (key: string): boolean => {
    if (!adminSearchQuery.trim()) return true;
    const q = adminSearchQuery.trim().toLowerCase();
    const keywords = (SECTION_KEYWORDS[key] || '').toLowerCase();
    return keywords.includes(q) || key.toLowerCase().includes(q);
  };

  const handleAdminSearch = (query: string) => {
    setAdminSearchQuery(query);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      setOpenAdminSections((prev) => {
        const next = { ...prev };
        Object.keys(SECTION_KEYWORDS).forEach((key) => {
          const match = (SECTION_KEYWORDS[key] || '').toLowerCase().includes(q) || key.toLowerCase().includes(q);
          if (match) {
            next[key] = true;
          }
        });
        return next;
      });
      if (q.includes('table') || q.includes('qr')) {
        setShowQrAdmin(true);
      }
      if (q.includes('menu') || q.includes('dish')) {
        setShowMenuAdmin(true);
      }
    }
  };

  // Menu editor collapsible state
  const [showMenuAdmin, setShowMenuAdmin] = useState(false);
  const [newDishEn, setNewDishEn] = useState('');
  const [newDishLangCode, setNewDishLangCode] = useState('hi');
  const [newDishTranslations, setNewDishTranslations] = useState<Record<string, string>>({});
  const [newDishPrice, setNewDishPrice] = useState('100');
  const [newDishEmoji, setNewDishEmoji] = useState('🍲');
  const [newDishDietaryId, setNewDishDietaryId] = useState('veg');
  const [newDishGst, setNewDishGst] = useState('');
  const [newDishImg, setNewDishImg] = useState('');
  const [newDishCategory, setNewDishCategory] = useState('');
  const [newDishBadge, setNewDishBadge] = useState('');
  const [newDishRating, setNewDishRating] = useState('');
  const [newDishPrepTime, setNewDishPrepTime] = useState('');
  const [newDishDesc, setNewDishDesc] = useState('');

  // Editing existing dish state
  const [editingDishId, setEditingDishId] = useState<number | null>(null);
  const [editDishEn, setEditDishEn] = useState('');
  const [editDishTranslations, setEditDishTranslations] = useState<Record<string, string>>({});
  const [editDishLangCode, setEditDishLangCode] = useState('hi');
  const [editDishPrice, setEditDishPrice] = useState('100');
  const [editDishEmoji, setEditDishEmoji] = useState('🍲');
  const [editDishDietaryId, setEditDishDietaryId] = useState('veg');
  const [editDishGst, setEditDishGst] = useState('');
  const [editDishImg, setEditDishImg] = useState('');
  const [editDishCategory, setEditDishCategory] = useState('');
  const [editDishBadge, setEditDishBadge] = useState('');
  const [editDishRating, setEditDishRating] = useState('');
  const [editDishPrepTime, setEditDishPrepTime] = useState('');
  const [editDishDesc, setEditDishDesc] = useState('');
  const [editDishAvailable, setEditDishAvailable] = useState(true);

  const handleCompressAndSetImage = (
    file: File,
    onSuccess: (dataUrl: string) => void
  ) => {
    if (!file || !file.type.startsWith('image/')) {
      say('Please select an image file (PNG, JPG, WebP)');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const src = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 480;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          onSuccess(dataUrl);
          say('Photo loaded & compressed ✅');
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const [showQrAdmin, setShowQrAdmin] = useState(false);
  const [newTableNo, setNewTableNo] = useState('');
  const [newTableLabel, setNewTableLabel] = useState('');
  const [editingTableId, setEditingTableId] = useState<number | null>(null);
  const [editTableNo, setEditTableNo] = useState('');
  const [editTableLabel, setEditTableLabel] = useState('');
  const [selectedQrTableId, setSelectedQrTableId] = useState<number>(
    S.activeTable || 1
  );

  const assignableRoles: StaffRoleName[] = [
    'Manager',
    'Chef',
    'Waiter',
    'Reception',
  ];

  return (
    <>
      <div
        className="hero"
        style={{ background: 'linear-gradient(135deg,#b86bff,#ff5c8a)' }}
      >
        <h1>Access control</h1>
        <p>
          Admin gives each person a role. Everyone else sees only the customer
          portal.
        </p>
      </div>

      <div className="row sp" style={{ marginBottom: '10px' }}>
        <span className="mu" style={{ fontSize: '12px' }}>
          Tap any section to expand or collapse
        </span>
        <div className="row" style={{ gap: '6px' }}>
          <button
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => setAllAdmin(true)}
          >
            Expand All
          </button>
          <button
            className="chip"
            style={{ fontSize: '11px' }}
            onClick={() => setAllAdmin(false)}
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* 🔍 Instant Admin Sections Search & Quick Filter Bar */}
      <div
        style={{
          background: 'rgba(255, 255, 255, 0.04)',
          borderRadius: '12px',
          padding: '10px 12px',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          marginBottom: '14px',
        }}
      >
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <span style={{ position: 'absolute', left: '10px', fontSize: '14px', color: '#94a3b8' }}>🔍</span>
          <input
            type="text"
            value={adminSearchQuery}
            onChange={(e) => handleAdminSearch(e.target.value)}
            placeholder="Search sections: table, qr, upi, gpay, gst, menu, whatsapp..."
            className="inp"
            style={{
              width: '100%',
              paddingLeft: '32px',
              paddingRight: adminSearchQuery ? '32px' : '10px',
              fontSize: '12.5px',
              borderRadius: '8px',
            }}
          />
          {adminSearchQuery && (
            <button
              type="button"
              onClick={() => handleAdminSearch('')}
              title="Clear Search"
              style={{
                position: 'absolute',
                right: '8px',
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                fontSize: '14px',
                cursor: 'pointer',
                padding: '4px',
              }}
            >
              ✕
            </button>
          )}
        </div>

        {/* Quick Filter Tag Chips */}
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', marginTop: '8px', paddingBottom: '2px' }}>
          {[
            { label: '🪑 Table QRs', q: 'table' },
            { label: '💳 Payment UPI & QR', q: 'upi' },
            { label: '💬 WhatsApp', q: 'whatsapp' },
            { label: '🍲 Menu Studio', q: 'menu' },
            { label: '🧾 GST Master', q: 'gst' },
            { label: '🎁 Rewards', q: 'reward' },
            { label: '👥 Team', q: 'team' },
          ].map((item) => (
            <button
              key={item.q}
              type="button"
              className={`chip ${adminSearchQuery.toLowerCase() === item.q ? 'on' : ''}`}
              style={{ fontSize: '11px', padding: '2px 8px', whiteSpace: 'nowrap' }}
              onClick={() => handleAdminSearch(adminSearchQuery.toLowerCase() === item.q ? '' : item.q)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {isSectionVisible('adminGuide') && (
        <CollapsibleSection
          title="📘 Admin Setup &amp; Configuration Guide Notes"
          badge="Guide"
          isOpen={!!openAdminSections.adminGuide}
          onToggle={() => toggleAdminSection('adminGuide')}
        >
          <ol style={{ margin: '0', paddingLeft: '18px', fontSize: '12px', lineHeight: 1.6 }}>
            <li>
              <b>👥 Team &amp; 🔑 Give Access:</b> Register mobile numbers for your{' '}
              <b>Manager</b>, <b>Chef</b>, <b>Waiter</b>, and <b>Reception</b>{' '}
              staff. When they log in with their mobile number, their assigned
              portal opens automatically.
            </li>
            <li>
              <b>🏪 Restaurant / Brand Profile:</b> Pick your app-wide visual theme
              (<b>Style 1 to Style 6</b>), set your <b>Restaurant Name</b> and{' '}
              <b>Hero Tagline</b>, and add/edit/delete <b>Menu Languages</b> and{' '}
              <b>Customer Dietary Filters</b>.
            </li>
            <li>
              <b>🧾 GST &amp; GSTIN Master:</b> Toggle GST on/off, choose between{' '}
              <b>Bottom of Bill (Single %)</b> or <b>Each Menu Item (Item-wise %)</b>,
              and save your 15-digit <b>GSTIN</b> for customer tax receipts.
            </li>
            <li>
              <b>🎬 Reward Approvals &amp; 🎁 Rewards Master:</b> Approve customer
              social/review proofs and configure star targets, coupon codes,
              referral codes, and discount rules.
            </li>
            <li>
              <b>🍽️ Menu Admin &amp; 📱 Tables &amp; QR Generator:</b> Add or edit
              dishes (with language translations, dietary dropdown, and item GST %)
              and print Table QR posters for dine-in tables.
            </li>
            <li>
              <b>⚡ Billing Model &amp; 🛎️ Waiter Approval Mode:</b> Under{' '}
              <b>Payment &amp; Billing Hub</b>, choose <b>Postpaid (Dine-in)</b>{' '}
              or <b>Prepaid (Pay First)</b>. In Postpaid mode, enable{' '}
              <b>🛎️ Waiter Approval Mode</b> to require waiter confirmation (
              <i>
                Customer Places Order → Waiter Approvals Tab → Approve &amp;
                Send to Chef → Chef KDS
              </i>
              ) and click <b>Save &amp; Sync</b>.
            </li>
            <li>
              <b>📣 Social Media, Google Review &amp; Direct UPI:</b> Save your
              Google Review link, Instagram handle, Facebook Page, caption tag, and{' '}
              <b>Direct UPI ID</b> for 0%-commission customer QR payments.
            </li>
          </ol>
        </CollapsibleSection>
      )}

      {isSectionVisible('customerGuide') && (
        <CollapsibleSection
          title="📱 Customer Ordering &amp; App Guide Notes"
          badge="Customer Flow"
          isOpen={!!openAdminSections.customerGuide}
          onToggle={() => toggleAdminSection('customerGuide')}
        >
          <CustomerGuideNotesContent />
        </CollapsibleSection>
      )}

      {isSectionVisible('team') && (
        <CollapsibleSection
          title="👥 Team"
          badge={`${S.staff.length}`}
          isOpen={!!openAdminSections.team}
          onToggle={() => toggleAdminSection('team')}
        >
          {S.staff.map((x, i) => (
            <div
              key={x.id || x.ph}
              style={{ marginTop: i > 0 ? '12px' : 0, opacity: x.on ? 1 : 0.5 }}
            >
              <div className="row sp">
                <b>{x.n}</b>
                <span className={`tag ${x.r === 'Admin' ? 'hot' : ''}`}>
                  {x.r}
                </span>
              </div>
              <div className="mu">{x.ph}</div>
              <div className="mu">
                {x.r === 'Manager' && x.mg
                  ? ROLE_DESCRIPTIONS.Admin
                  : ROLE_DESCRIPTIONS[x.r]}
              </div>
              {x.r !== 'Admin' && (
                <div
                  className="row"
                  style={{ marginTop: '6px', flexWrap: 'wrap' }}
                >
                  {x.r === 'Manager' && (
                    <button
                      className={`chip ${x.mg ? 'on' : ''}`}
                      onClick={() => toggleManagerAccess(i)}
                    >
                      Can manage access: {x.mg ? 'On' : 'Off'}
                    </button>
                  )}
                  <button
                    className="chip"
                    onClick={() => toggleStaffActive(i)}
                  >
                    {x.on ? 'Remove access' : 'Restore access'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </CollapsibleSection>
      )}

      {isSectionVisible('giveAccess') && (
        <CollapsibleSection
          title="🔑 Give Access"
          isOpen={!!openAdminSections.giveAccess}
          onToggle={() => toggleAdminSection('giveAccess')}
        >
          <p className="mu" style={{ margin: '0 0 8px' }}>
            Enter their mobile number. They log in with it and see their portal.
          </p>
          <div className="row" style={{ marginBottom: '8px' }}>
            <input
              id="asn"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Name"
              className="inp"
            />
          </div>
          <CountryCodeMobileInput
            id="asph"
            value={staffMob}
            onChange={setStaffMob}
          />
          <div className="row" style={{ flexWrap: 'wrap', margin: '8px 0' }}>
            {assignableRoles.map((r) => (
              <button
                key={r}
                className={`chip ${S.sf === r ? 'on' : ''}`}
                onClick={() => updateState((p) => ({ ...p, sf: r }))}
              >
                {r}
              </button>
            ))}
          </div>
          <p className="mu">{ROLE_DESCRIPTIONS[S.sf]}</p>
          <button
            className="btn"
            onClick={() => {
              addStaff(staffName, staffMob);
              setStaffName('');
              setStaffMob('');
            }}
          >
            Give access
          </button>
        </CollapsibleSection>
      )}

      {isSectionVisible('whatsappBill') && (
        <CollapsibleSection
          title="💬 WhatsApp Messaging &amp; Linked Device Gateway"
          badge={S.googleConfig.whatsappDirectEnabled !== false ? 'Auto-Send' : (S.wab ? 'On' : 'Off')}
          isOpen={!!openAdminSections.whatsappBill}
          onToggle={() => toggleAdminSection('whatsappBill')}
        >
          <WhatsAppGatewaySettingsSection />
        </CollapsibleSection>
      )}

      {isSectionVisible('whatsappTemplates') && (
        <CollapsibleSection
          title="📝 WhatsApp Message Templates &amp; Stage Builder"
          badge={`${(S.googleConfig.whatsappTemplates || DEFAULT_WHATSAPP_TEMPLATES).filter((t) => t.enabled).length} Active`}
          isOpen={!!openAdminSections.whatsappTemplates}
          onToggle={() => toggleAdminSection('whatsappTemplates')}
        >
          <WhatsAppTemplatesManagerSection />
        </CollapsibleSection>
      )}

      {isSectionVisible('brandProfile') && (
        <CollapsibleSection
          title="🏪 Restaurant / Brand Profile"
        badge={`${S.googleConfig.restaurantName || defaultRestaurantName} · ${
          S.googleConfig.appStyle === 'style6'
            ? 'Style 6 (Royal Gold)'
            : S.googleConfig.appStyle === 'style5'
              ? 'Style 5 (Reelo)'
              : S.googleConfig.appStyle === 'style4'
                ? 'Style 4 (DotPe)'
                : S.googleConfig.appStyle === 'style3'
                  ? 'Style 3'
                  : S.googleConfig.appStyle === 'style2'
                    ? 'Style 2'
                    : 'Style 1'
        }`}
        isOpen={!!openAdminSections.brandProfile}
        onToggle={() => toggleAdminSection('brandProfile')}
      >
        <p className="mu" style={{ margin: '0 0 8px', fontSize: '12px' }}>
          Set your restaurant&apos;s app theme style, display name, tagline,
          menu languages, and dietary filter chips. Synced via Google Sheets
          (`Restaurant_Config`).
        </p>

        <div className="mu" style={{ fontSize: '11px', marginBottom: '4px' }}>
          🎨 App Visual Style &amp; Colour Combination (Applies to Entire App)
        </div>
        <div
          className="row"
          style={{ gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}
        >
          <button
            type="button"
            className={`chip ${appStyleInput === 'style1' ? 'on' : ''}`}
            style={{ flex: 1, minWidth: '150px', textAlign: 'center' }}
            onClick={() => {
              setAppStyleInput('style1');
              saveGoogleConfig({ appStyle: 'style1' });
            }}
          >
            {appStyleInput === 'style1' ? '✅ ' : ''}🌙 Style 1 · Classic Neon Dark
          </button>
          <button
            type="button"
            className={`chip ${appStyleInput === 'style2' ? 'on' : ''}`}
            style={{ flex: 1, minWidth: '150px', textAlign: 'center' }}
            onClick={() => {
              setAppStyleInput('style2');
              saveGoogleConfig({ appStyle: 'style2' });
            }}
          >
            {appStyleInput === 'style2' ? '✅ ' : ''}☀️ Style 2 · Fresh Food-App (Emerald &amp; Saffron)
          </button>
          <button
            type="button"
            className={`chip ${appStyleInput === 'style3' ? 'on' : ''}`}
            style={{ flex: 1, minWidth: '150px', textAlign: 'center' }}
            onClick={() => {
              setAppStyleInput('style3');
              saveGoogleConfig({ appStyle: 'style3' });
            }}
          >
            {appStyleInput === 'style3' ? '✅ ' : ''}🥛 Style 3 · Milky White &amp; Gourmet Crimson
          </button>
          <button
            type="button"
            className={`chip ${appStyleInput === 'style4' ? 'on' : ''}`}
            style={{ flex: 1, minWidth: '150px', textAlign: 'center' }}
            onClick={() => {
              setAppStyleInput('style4');
              saveGoogleConfig({ appStyle: 'style4' });
            }}
          >
            {appStyleInput === 'style4' ? '✅ ' : ''}⚡ Style 4 · DotPe Commerce (Electric Blue &amp; Navy)
          </button>
          <button
            type="button"
            className={`chip ${appStyleInput === 'style5' ? 'on' : ''}`}
            style={{ flex: 1, minWidth: '150px', textAlign: 'center' }}
            onClick={() => {
              setAppStyleInput('style5');
              saveGoogleConfig({ appStyle: 'style5' });
            }}
          >
            {appStyleInput === 'style5' ? '✅ ' : ''}🎁 Style 5 · Reelo Loyalty (Teal-Cyan &amp; Gold)
          </button>
          <button
            type="button"
            className={`chip ${appStyleInput === 'style6' ? 'on' : ''}`}
            style={{ flex: 1, minWidth: '150px', textAlign: 'center' }}
            onClick={() => {
              setAppStyleInput('style6');
              saveGoogleConfig({ appStyle: 'style6' });
            }}
          >
            {appStyleInput === 'style6' ? '✅ ' : ''}👑 Style 6 · Royal Gold &amp; Maharaja Amber
          </button>
        </div>

        <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
          🏪 Restaurant / Brand Name
        </div>
        <input
          value={restaurantNameInput}
          onChange={(e) => setRestaurantNameInput(e.target.value)}
          placeholder={defaultRestaurantName}
          className="inp"
          style={{ width: '100%', marginBottom: '8px' }}
        />
        <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
          💬 Hero Tagline / Subtitle (leave blank for default: &ldquo;Scan done. Pick your food, we cook it fresh.&rdquo;)
        </div>
        <input
          value={restaurantTaglineInput}
          onChange={(e) => setRestaurantTaglineInput(e.target.value)}
          placeholder="Scan done. Pick your food, we cook it fresh."
          className="inp"
          style={{ width: '100%', marginBottom: '10px' }}
        />

        <div className="mu" style={{ fontSize: '11px', marginBottom: '4px' }}>
          🌐 Customer Menu Languages (Toggle, Edit Label, Delete, or Add New)
        </div>
        <div className="row" style={{ gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
          {menuLanguagesInput.map((lang) =>
            editingLangCode === lang.code ? (
              <span
                key={lang.code}
                className="row"
                style={{
                  gap: '4px',
                  padding: '3px 6px',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.1)',
                }}
              >
                <input
                  value={editingLangLabel}
                  onChange={(e) => setEditingLangLabel(e.target.value)}
                  className="inp"
                  style={{ width: '110px', padding: '4px 8px', fontSize: '12px' }}
                  autoFocus
                />
                <button
                  type="button"
                  className="chip on"
                  style={{ margin: 0, padding: '3px 8px', fontSize: '11px' }}
                  onClick={() => {
                    const nextLabel = editingLangLabel.trim();
                    if (!nextLabel) return;
                    setMenuLanguagesInput((prev) =>
                      prev.map((l) =>
                        l.code === lang.code ? { ...l, label: nextLabel } : l
                      )
                    );
                    setEditingLangCode(null);
                  }}
                >
                  ✓
                </button>
                <button
                  type="button"
                  className="chip"
                  style={{ margin: 0, padding: '3px 7px', fontSize: '11px' }}
                  onClick={() => setEditingLangCode(null)}
                >
                  ✕
                </button>
              </span>
            ) : (
              <span
                key={lang.code}
                className="row"
                style={{
                  gap: '2px',
                  padding: '2px 6px 2px 2px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.06)',
                }}
              >
                <button
                  type="button"
                  className={`chip ${lang.enabled ? 'on' : ''}`}
                  style={{ margin: 0 }}
                  onClick={() => {
                    const enabledCount = menuLanguagesInput.filter((l) => l.enabled).length;
                    if (lang.enabled && enabledCount <= 1) {
                      say('Keep at least 1 language enabled');
                      return;
                    }
                    setMenuLanguagesInput((prev) =>
                      prev.map((l) =>
                        l.code === lang.code ? { ...l, enabled: !l.enabled } : l
                      )
                    );
                  }}
                >
                  {lang.enabled ? '✅ ' : ''}{lang.label}
                </button>
                <button
                  type="button"
                  title={`Rename ${lang.label}`}
                  onClick={() => {
                    setEditingLangCode(lang.code);
                    setEditingLangLabel(lang.label);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#93c5fd',
                    cursor: 'pointer',
                    fontSize: '11px',
                    padding: '0 4px',
                  }}
                >
                  ✏️
                </button>
                {menuLanguagesInput.length > 1 && (
                  <button
                    type="button"
                    title={`Delete ${lang.label}`}
                    onClick={() => {
                      const remaining = menuLanguagesInput.filter(
                        (l) => l.code !== lang.code
                      );
                      if (!remaining.some((l) => l.enabled) && remaining[0]) {
                        remaining[0] = { ...remaining[0], enabled: true };
                      }
                      setMenuLanguagesInput(remaining);
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#fca5a5',
                      cursor: 'pointer',
                      fontSize: '12px',
                      padding: '0 4px',
                    }}
                  >
                    ✕
                  </button>
                )}
              </span>
            )
          )}
        </div>
        <div className="row" style={{ gap: '6px', marginBottom: '10px' }}>
          <input
            value={newLangLabel}
            onChange={(e) => setNewLangLabel(e.target.value)}
            placeholder="Add language (e.g. मराठी, ਪੰਜਾਬੀ, Tamil)"
            className="inp"
            style={{ flex: 1 }}
          />
          <button
            type="button"
            className="chip on"
            onClick={() => {
              const label = newLangLabel.trim();
              if (!label) return;
              const code =
                label
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '_')
                  .replace(/^_|_$/g, '') || `lang_${Date.now().toString(36)}`;
              if (
                menuLanguagesInput.some(
                  (l) =>
                    l.code === code ||
                    l.label.toLowerCase() === label.toLowerCase()
                )
              ) {
                say('Language already exists');
                return;
              }
              setMenuLanguagesInput((prev) => [
                ...prev,
                { code, label, enabled: true },
              ]);
              setNewLangLabel('');
            }}
          >
            + Add Language
          </button>
        </div>

        <div className="mu" style={{ fontSize: '11px', marginBottom: '4px' }}>
          🥗 Customer Dietary Filter Chips (Toggle, Edit Label, Delete, or Add New)
        </div>
        <div className="row" style={{ gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
          {dietaryFiltersInput.map((f) =>
            editingDietaryId === f.id ? (
              <span
                key={f.id}
                className="row"
                style={{
                  gap: '4px',
                  padding: '3px 6px',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.1)',
                }}
              >
                <input
                  value={editingDietaryEmoji}
                  onChange={(e) => setEditingDietaryEmoji(e.target.value)}
                  className="inp"
                  style={{ width: '40px', padding: '4px', textAlign: 'center', fontSize: '12px' }}
                />
                <input
                  value={editingDietaryLabel}
                  onChange={(e) => setEditingDietaryLabel(e.target.value)}
                  className="inp"
                  style={{ width: '110px', padding: '4px 8px', fontSize: '12px' }}
                  autoFocus
                />
                <button
                  type="button"
                  className="chip on"
                  style={{ margin: 0, padding: '3px 8px', fontSize: '11px' }}
                  onClick={() => {
                    const nextLabel = editingDietaryLabel.trim();
                    if (!nextLabel) return;
                    setDietaryFiltersInput((prev) =>
                      prev.map((x) =>
                        x.id === f.id
                          ? {
                              ...x,
                              emoji: editingDietaryEmoji.trim(),
                              label: nextLabel,
                            }
                          : x
                      )
                    );
                    setEditingDietaryId(null);
                  }}
                >
                  ✓
                </button>
                <button
                  type="button"
                  className="chip"
                  style={{ margin: 0, padding: '3px 7px', fontSize: '11px' }}
                  onClick={() => setEditingDietaryId(null)}
                >
                  ✕
                </button>
              </span>
            ) : (
              <span
                key={f.id}
                className="row"
                style={{
                  gap: '2px',
                  padding: '2px 6px 2px 2px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.06)',
                }}
              >
                <button
                  type="button"
                  className={`chip ${f.enabled ? 'on' : ''}`}
                  style={{ margin: 0 }}
                  onClick={() =>
                    setDietaryFiltersInput((prev) =>
                      prev.map((x) =>
                        x.id === f.id ? { ...x, enabled: !x.enabled } : x
                      )
                    )
                  }
                >
                  {f.enabled ? '✅ ' : ''}{f.emoji ? `${f.emoji} ` : ''}{f.label}
                </button>
                <button
                  type="button"
                  title={`Rename ${f.label}`}
                  onClick={() => {
                    setEditingDietaryId(f.id);
                    setEditingDietaryEmoji(f.emoji || '');
                    setEditingDietaryLabel(f.label);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#93c5fd',
                    cursor: 'pointer',
                    fontSize: '11px',
                    padding: '0 4px',
                  }}
                >
                  ✏️
                </button>
                <button
                  type="button"
                  title={`Delete ${f.label}`}
                  onClick={() =>
                    setDietaryFiltersInput((prev) =>
                      prev.filter((x) => x.id !== f.id)
                    )
                  }
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#fca5a5',
                    cursor: 'pointer',
                    fontSize: '12px',
                    padding: '0 4px',
                  }}
                >
                  ✕
                </button>
              </span>
            )
          )}
        </div>
        <div className="row" style={{ gap: '6px', marginBottom: '10px' }}>
          <input
            value={newDietaryEmoji}
            onChange={(e) => setNewDietaryEmoji(e.target.value)}
            placeholder="🍗"
            className="inp"
            style={{ width: '52px', textAlign: 'center' }}
          />
          <input
            value={newDietaryLabel}
            onChange={(e) => setNewDietaryLabel(e.target.value)}
            placeholder="Add dietary filter (e.g. Non-Veg, Vegan, Spicy)"
            className="inp"
            style={{ flex: 1 }}
          />
          <button
            type="button"
            className="chip on"
            onClick={() => {
              const label = newDietaryLabel.trim();
              if (!label) return;
              const id =
                label
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '') || `diet_${Date.now().toString(36)}`;
              if (
                dietaryFiltersInput.some(
                  (x) =>
                    x.id === id ||
                    x.label.toLowerCase() === label.toLowerCase()
                )
              ) {
                say('Dietary filter already exists');
                return;
              }
              setDietaryFiltersInput((prev) => [
                ...prev,
                {
                  id,
                  label,
                  emoji: newDietaryEmoji.trim() || '🍽️',
                  enabled: true,
                },
              ]);
              setNewDietaryLabel('');
            }}
          >
            + Add Filter
          </button>
        </div>

        <button
          className="btn alt"
          onClick={async () => {
            const enabledLangs = menuLanguagesInput
              .filter((l) => l.enabled)
              .map((l) => l.code as Language);
            const vegItem = dietaryFiltersInput.find((f) => f.id === 'veg');
            const jainItem = dietaryFiltersInput.find((f) => f.id === 'jain');
            const nextBrand = {
              appStyle: appStyleInput,
              restaurantName: restaurantNameInput.trim() || defaultRestaurantName,
              restaurantTagline: restaurantTaglineInput.trim(),
              menuLanguages: menuLanguagesInput,
              enabledLanguages: enabledLangs.length
                ? enabledLangs
                : (['en'] as Language[]),
              dietaryFilters: dietaryFiltersInput,
              showVegFilter: vegItem ? vegItem.enabled : false,
              showJainFilter: jainItem ? jainItem.enabled : false,
            };
            saveGoogleConfig(nextBrand);
            await syncToGoogleSheets(nextBrand);
            say('Brand profile, languages & dietary filters saved & synced ✅');
          }}
        >
          Save &amp; Sync Brand Profile
        </button>
      </CollapsibleSection>
      )}

      {isSectionVisible('billingWorkflow') && (
        <CollapsibleSection
          title="💳 QR Codes, UPI & Payments Hub (GPay / PhonePe / Paytm / Soundbox)"
        badge={`${billingModelInput === 'prepaid' ? '⚡ Prepaid (Pay First)' : '🍽️ Postpaid (Dine-in)'} · ${
          upiIdInput ? 'UPI: ' + upiIdInput : '⚠️ Set UPI ID'
        }`}
        isOpen={!!openAdminSections.billingWorkflow}
        onToggle={() => toggleAdminSection('billingWorkflow')}
      >
        <p className="mu" style={{ margin: '0 0 10px', fontSize: '12px' }}>
          Unified payments center: Manage your restaurant&apos;s direct bank UPI ID, live auto-generated payment QR codes, 1-tap Google Pay / PhonePe payment links, prepaid billing workflow, live bank auto-reconciliation, and incoming payment webhooks.
        </p>

        {/* Unified Hub Sub-Tabs */}
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', marginBottom: '14px', paddingBottom: '4px' }}>
          <button
            type="button"
            className={`chip ${paymentHubTab === 'qr_upi' ? 'on' : ''}`}
            style={{ fontWeight: paymentHubTab === 'qr_upi' ? 700 : 500, fontSize: '12px', whiteSpace: 'nowrap' }}
            onClick={() => setPaymentHubTab('qr_upi')}
          >
            📱 Payment QR &amp; Direct UPI
          </button>
          <button
            type="button"
            className={`chip ${paymentHubTab === 'recon' ? 'on' : ''}`}
            style={{ fontWeight: paymentHubTab === 'recon' ? 700 : 500, fontSize: '12px', whiteSpace: 'nowrap' }}
            onClick={() => setPaymentHubTab('recon')}
          >
            ⚡ Live Bank Reconciliation &amp; Queue
          </button>
          <button
            type="button"
            className={`chip ${paymentHubTab === 'webhook' ? 'on' : ''}`}
            style={{ fontWeight: paymentHubTab === 'webhook' ? 700 : 500, fontSize: '12px', whiteSpace: 'nowrap' }}
            onClick={() => setPaymentHubTab('webhook')}
          >
            🔌 Webhooks &amp; Soundbox Setup
          </button>
          <button
            type="button"
            className="chip"
            style={{ fontSize: '12px', color: '#38bdf8', borderColor: '#38bdf8', whiteSpace: 'nowrap' }}
            onClick={() => {
              setOpenAdminSections((prev) => ({ ...prev, tablesQr: true }));
              setTimeout(() => {
                const el = document.getElementById('admin-tables-section');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
                else say('Opened Tables & QR Code Generator below! 🪑');
              }, 100);
            }}
          >
            🪑 Table Dining QRs &rarr;
          </button>
        </div>

        {/* TAB 1: Payment QR & Direct UPI ID */}
        {paymentHubTab === 'qr_upi' && (
          <div>
            <div
              style={{
                background: 'rgba(59, 130, 246, 0.12)',
                borderRadius: '10px',
                padding: '10px 12px',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                marginBottom: '12px',
                fontSize: '12px',
                lineHeight: 1.5,
              }}
            >
              <b>💡 Where Payment QR Code &amp; Payment Links appear for customers:</b>
              <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
                <li>
                  <b>⚡ In Prepaid Mode:</b> As soon as customers place an order on their phone, the <b>Payment QR Code</b> and <b>1-Tap Google Pay / PhonePe / Paytm links</b> appear immediately on screen so they pay before food preparation.
                </li>
                <li>
                  <b>🍽️ In Postpaid Mode:</b> Customers place orders without paying upfront. The <b>Payment QR Code</b> and <b>Payment Link</b> appear under their <b>Bill Tab</b> when ready to pay at exit, or when the waiter pushes the digital bill.
                </li>
              </ul>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
              <button
                type="button"
                className={`chip ${billingModelInput === 'postpaid' ? 'on' : ''}`}
                style={{
                  padding: '12px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  borderRadius: '12px',
                  cursor: 'pointer',
                  border: billingModelInput === 'postpaid' ? '2px solid #10b981' : '1px solid #444',
                  background: billingModelInput === 'postpaid' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255,255,255,0.03)',
                }}
                onClick={() => {
                  dirtyFieldsRef.current.add('billingModel');
                  setBillingModelInput('postpaid');
                }}
              >
                <span style={{ fontSize: '14px', fontWeight: 'bold' }}>🍽️ Postpaid (Dine-in)</span>
                <span style={{ fontSize: '11px', opacity: 0.85, textAlign: 'center' }}>
                  Order &rarr; Cook &amp; Serve &rarr; Pay at exit
                </span>
                <span style={{ fontSize: '10px', color: '#10b981', marginTop: '2px' }}>
                  Standard for restaurants &amp; dhabas
                </span>
              </button>

              <button
                type="button"
                className={`chip ${billingModelInput === 'prepaid' ? 'on' : ''}`}
                style={{
                  padding: '12px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  borderRadius: '12px',
                  cursor: 'pointer',
                  border: billingModelInput === 'prepaid' ? '2px solid #f59e0b' : '1px solid #444',
                  background: billingModelInput === 'prepaid' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(255,255,255,0.03)',
                }}
                onClick={() => {
                  dirtyFieldsRef.current.add('billingModel');
                  setBillingModelInput('prepaid');
                }}
              >
                <span style={{ fontSize: '14px', fontWeight: 'bold' }}>⚡ Prepaid (Pay First)</span>
                <span style={{ fontSize: '11px', opacity: 0.85, textAlign: 'center' }}>
                  Order &rarr; Pay &amp; Verify &rarr; Chef cooks
                </span>
                <span style={{ fontSize: '10px', color: '#f59e0b', marginTop: '2px' }}>
                  Ideal for food trucks, QSRs &amp; food courts
                </span>
              </button>
            </div>

            {billingModelInput === 'postpaid' && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px',
                  borderRadius: '12px',
                  background: postpaidWaiterApprovalInput
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(255,255,255,0.03)',
                  border: postpaidWaiterApprovalInput
                    ? '1.5px solid #10b981'
                    : '1px solid #444',
                  cursor: 'pointer',
                  marginBottom: '12px',
                }}
              >
                <input
                  type="checkbox"
                  checked={postpaidWaiterApprovalInput}
                  onChange={(e) => {
                    dirtyFieldsRef.current.add('postpaidWaiterApproval');
                    setPostpaidWaiterApprovalInput(e.target.checked);
                  }}
                  style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#10b981' }}
                />
                <div>
                  <div style={{ fontWeight: 'bold', fontSize: '13.5px' }}>
                    🛎️ Enable Waiter Approval Mode (Postpaid)
                  </div>
                  <div className="mu" style={{ fontSize: '11.5px', marginTop: '3px' }}>
                    Customer orders placed in Postpaid mode will first go to the <b>Waiter&apos;s Approvals</b> tab. Once the waiter approves, the order is released to the <b>Chef KDS</b>.
                  </div>
                </div>
              </label>
            )}

            <div
              style={{
                marginTop: '14px',
                padding: '12px',
                borderRadius: '12px',
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
              }}
            >
              <div style={{ fontWeight: 'bold', fontSize: '13px', marginBottom: '4px', color: '#60a5fa' }}>
                💳 Restaurant Direct UPI ID (Google Pay / PhonePe / Paytm / BHIM)
              </div>
              <p className="mu" style={{ fontSize: '11px', margin: '0 0 10px' }}>
                Enter your real bank VPA. When customers scan or tap to pay in Prepaid or Bill tabs, 100% of money lands directly in your bank account with 0% fee.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>
                  <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                    Your Real UPI ID (e.g. mobile@paytm, name@okhdfcbank, hotel@icici)
                  </div>
                  <input
                    type="text"
                    value={upiIdInput}
                    onFocus={() => dirtyFieldsRef.current.add('upiId')}
                    onChange={(e) => {
                      dirtyFieldsRef.current.add('upiId');
                      setUpiIdInput(e.target.value.trim());
                    }}
                    placeholder="e.g. 9820012345@paytm, yourname@okhdfcbank"
                    className="inp"
                    style={{ width: '100%', fontFamily: 'monospace', fontSize: '13px' }}
                  />
                  {!upiIdInput.includes('@') && upiIdInput.length > 0 && (
                    <span style={{ color: '#f87171', fontSize: '11px', marginTop: '2px', display: 'block' }}>
                      ⚠️ UPI ID must contain "@" (e.g. name@okaxis or 9820012345@paytm)
                    </span>
                  )}
                  {/(.)\1\1/.test(upiIdInput) && (
                    <span style={{ color: '#f59e0b', fontSize: '11px', marginTop: '2px', display: 'block' }}>
                      ⚠️ Typo Warning: Your UPI ID contains 3 identical letters together (&quot;{upiIdInput.match(/(.)\1\1/)?.[0]}&quot; in {upiIdInput}). Double-check your spelling!
                    </span>
                  )}
                  <div
                    style={{
                      marginTop: '6px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'rgba(59, 130, 246, 0.1)',
                      border: '1px dashed #3b82f6',
                      fontSize: '11px',
                      lineHeight: 1.5,
                    }}
                  >
                    <b>🔍 Where to find your real UPI ID on your phone:</b>
                    <ul style={{ margin: '4px 0 0', paddingLeft: '16px' }}>
                      <li>
                        <b>Google Pay:</b> Tap your profile picture (top-right) &rarr; your real UPI ID is displayed right under your mobile number (e.g. <code>yourname@okhdfcbank</code>, <code>yourmobile@okaxis</code>, <code>name@okicici</code>, or <code>name@oksbi</code>).
                      </li>
                      <li>
                        <b>PhonePe:</b> Tap profile picture &rarr; <b>UPI IDs</b> (e.g. <code>yourmobile@ybl</code> or <code>mobile@ibl</code>).
                      </li>
                      <li>
                        <b>Paytm:</b> Tap profile icon &rarr; UPI ID (e.g. <code>yourmobile@paytm</code>).
                      </li>
                    </ul>
                    <span style={{ color: '#fbbf24', display: 'block', marginTop: '4px' }}>
                      ⚠️ <b>Important:</b> Test or dummy numbers (such as <code>8989898989@upi</code>) have no bank account linked and will be rejected by Google Pay with <i>&quot;No Payment account registered&quot;</i>. Please enter your real bank UPI ID to receive payments.
                    </span>
                  </div>
                </div>

                <div>
                  <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                    Payee Business / Account Name (Shown on customer's Google Pay screen)
                  </div>
                  <input
                    type="text"
                    value={upiNameInput}
                    onFocus={() => dirtyFieldsRef.current.add('upiName')}
                    onChange={(e) => {
                      dirtyFieldsRef.current.add('upiName');
                      setUpiNameInput(e.target.value);
                    }}
                    placeholder="e.g. Bharat Dhaba or Rajesh Patel"
                    className="inp"
                    style={{ width: '100%', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
                    📸 Custom Official Standee QR Image Link (Optional 100% Reliable Backup)
                  </div>
                  <input
                    type="text"
                    value={upiQrImageUrlInput}
                    onFocus={() => dirtyFieldsRef.current.add('upiQrImageUrl')}
                    onChange={(e) => {
                      dirtyFieldsRef.current.add('upiQrImageUrl');
                      setUpiQrImageUrlInput(e.target.value);
                    }}
                    placeholder="Paste link to your official Google Pay / PhonePe merchant standee photo"
                    className="inp"
                    style={{ width: '100%', fontSize: '13px' }}
                  />
                  {upiQrImageUrlInput.includes('@') && (
                    <span style={{ color: '#f87171', fontSize: '11px', marginTop: '2px', display: 'block' }}>
                      ⚠️ This field is for an image web URL (e.g. https://.../standee.jpg), NOT a UPI ID. Leave this field empty if you want the app to auto-generate the QR code from your UPI ID above.
                    </span>
                  )}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '6px' }}>
                    <label
                      className="btn ghost"
                      style={{
                        fontSize: '11px',
                        padding: '4px 10px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        margin: 0,
                      }}
                    >
                      📁 Upload Standee QR Photo from Gallery
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = async () => {
                            const base64Data = (reader.result as string).split(',')[1];
                            say('Uploading QR photo to Google Drive... ⏳');
                            const uploaded = await uploadMediaToDrive({
                              fileName: `gpay_standee_qr_${Date.now()}.png`,
                              kind: 'dish_photo',
                              mimeType: file.type || 'image/png',
                              base64Data,
                            });
                            if (uploaded) {
                              dirtyFieldsRef.current.add('upiQrImageUrl');
                              setUpiQrImageUrlInput(uploaded);
                              say('Official Standee QR uploaded & saved! ✅');
                            } else {
                              say('Upload failed. Please try again.');
                            }
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                    {upiQrImageUrlInput && (
                      <button
                        type="button"
                        className="chip"
                        style={{ fontSize: '11px', padding: '2px 8px' }}
                        onClick={() => {
                          dirtyFieldsRef.current.add('upiQrImageUrl');
                          setUpiQrImageUrlInput('');
                          say('Cleared standee photo. Auto-generated QR restored.');
                        }}
                      >
                        ✕ Clear Photo
                      </button>
                    )}
                  </div>
                  <span className="mu" style={{ fontSize: '10px' }}>
                    If provided, customers will see your exact physical standee photo instead of the generated QR. Leave empty to use auto-generated QR.
                  </span>
                </div>

                {isValidUpiId(upiIdInput) && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '10px',
                      background: '#ffffff',
                      borderRadius: '10px',
                      textAlign: 'center',
                    }}
                  >
                    <span style={{ color: '#111827', fontSize: '12px', fontWeight: 'bold', display: 'block', marginBottom: '6px' }}>
                      🧪 Test Your Live UPI QR (Scan with your Google Pay now to verify):
                    </span>
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
                        buildUpiUri({
                          upiId: upiIdInput,
                          payeeName: upiNameInput || defaultUpiName,
                          amount: 1,
                          note: 'Test Payment',
                        })
                      )}`}
                      alt="Live Test QR"
                      style={{ width: '140px', height: '140px', display: 'block', margin: '0 auto' }}
                    />
                    <span style={{ color: '#16a34a', fontSize: '11px', fontWeight: 'bold', display: 'block', marginTop: '4px' }}>
                      ✅ Valid NPCI Format · Payee: {upiNameInput || defaultUpiName} ({upiIdInput})
                    </span>

                    <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <a
                        href={buildUpiUri({
                          upiId: upiIdInput,
                          payeeName: upiNameInput || defaultUpiName,
                          amount: 1,
                          note: 'Test Payment Link',
                        })}
                        className="chip on"
                        style={{ textDecoration: 'none', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        🔗 Test 1-Tap UPI Payment Link
                      </a>
                    </div>

                    <div
                      style={{
                        marginTop: '8px',
                        padding: '8px 10px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        textAlign: 'left',
                        fontSize: '11px',
                        color: '#334155',
                        lineHeight: '1.4',
                      }}
                    >
                      <strong style={{ color: '#b45309' }}>⚠️ Testing with Google Pay:</strong>
                      <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                        <li>
                          <b>Typo Check:</b> Ensure the UPI ID is spelled exactly as registered in Google Pay. If misspelled, Google Pay reports <i>&quot;No payment account registered&quot;</i>.
                        </li>
                        <li>
                          <b>Self-Pay Restriction:</b> Google Pay blocks scanning your own QR code from the same account. Scan from <b>another phone</b> or test with <b>PhonePe / Paytm / BHIM</b>.
                        </li>
                        <li>
                          <b>Bank Intent Security vs Camera QR:</b> Scanning this QR code with a phone camera allows in-person payments up to ₹1,00,000. For mobile browser 1-tap buttons, banks (ICICI/HDFC/Axis) block automated web debits to personal savings handles (<code>@okaxis</code>), so the app opens Google Pay directly to your name so customers confirm the amount without the bank error. To support prefilled amounts on web buttons, register a free <b>Google Pay for Business</b> merchant VPA.
                        </li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              className="btn alt"
              style={{ marginTop: '12px' }}
              onClick={async () => {
                const nextCfg = {
                  billingModel: billingModelInput,
                  postpaidWaiterApproval: billingModelInput === 'postpaid' ? postpaidWaiterApprovalInput : false,
                  upiId: upiIdInput.trim(),
                  upiName: upiNameInput.trim() || defaultUpiName,
                  upiQrImageUrl: upiQrImageUrlInput.trim(),
                };
                dirtyFieldsRef.current.delete('upiId');
                dirtyFieldsRef.current.delete('upiName');
                dirtyFieldsRef.current.delete('upiQrImageUrl');
                dirtyFieldsRef.current.delete('billingModel');
                dirtyFieldsRef.current.delete('postpaidWaiterApproval');
                saveGoogleConfig(nextCfg);
                await syncToGoogleSheets(nextCfg);
                say(`Billing model (${billingModelInput.toUpperCase()}${billingModelInput === 'postpaid' && postpaidWaiterApprovalInput ? ' + WAITER APPROVAL' : ''}) & UPI ID (${upiIdInput || 'Saved'}) synced ✅`);
              }}
            >
              💾 Save &amp; Sync Billing Model &amp; UPI ID
            </button>
          </div>
        )}

        {/* TAB 2: Live Bank Auto-Reconciliation */}
        {paymentHubTab === 'recon' && (
          <div style={{ marginTop: '6px' }}>
            <PendingPrepaidOrdersQueue title="💳 Prepaid Orders & Live Bank Auto-Reconciliation" />
          </div>
        )}

        {/* TAB 3: Webhooks & Soundbox Setup */}
        {paymentHubTab === 'webhook' && (
          <div style={{ fontSize: '12px', lineHeight: 1.6, color: '#e5e7eb', marginTop: '6px' }}>
            <div style={{ background: 'rgba(59, 130, 246, 0.1)', border: '1px dashed #3b82f6', borderRadius: '10px', padding: '10px 12px', marginBottom: '12px' }}>
              <b style={{ color: '#60a5fa', fontSize: '13px' }}>🌐 Hosting Architecture: GitHub Pages vs Vercel</b>
              <p style={{ margin: '4px 0 0', fontSize: '11px', color: '#cbd5e1' }}>
                • <b>GitHub Pages (pradeepparmar902.github.io):</b> Static client-side host. It serves HTML/JS and has no Node.js server to run incoming HTTP webhooks.<br />
                • <b>Vercel (Recommended 100% Free):</b> Full Next.js server hosting. 1-click deploy from your GitHub repo. Supports <code>/api/payments/webhook</code> 24/7 with zero cost.<br />
                • <b>Static Host Alternative (Option B):</b> If you host on GitHub Pages, use our <b>Option B (Android SMS-to-Sheet)</b> or <b>Customer Claimed UTR</b> which works 100% via Google Sheets without needing a server!
              </p>
            </div>

            <b style={{ color: '#10b981', display: 'block', marginBottom: '4px' }}>
              📡 Your Inbound Webhook Endpoint URL:
            </b>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap' }}>
              <code style={{ background: '#111827', padding: '6px 10px', borderRadius: '6px', fontSize: '11px', color: '#34d399', flex: 1, minWidth: '220px', overflowX: 'auto' }}>
                {typeof window !== 'undefined' ? `${window.location.origin}/api/payments/webhook` : 'https://your-domain.com/api/payments/webhook'}
              </code>
              <button
                type="button"
                className="chip on"
                style={{ fontSize: '11px', whiteSpace: 'nowrap' }}
                onClick={() => {
                  const url = `${window.location.origin}/api/payments/webhook`;
                  navigator.clipboard?.writeText?.(url);
                  say(`Copied Webhook URL: ${url} 📋`);
                }}
              >
                📋 Copy URL
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' }}>
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #374151', borderRadius: '8px', padding: '10px' }}>
                <b style={{ color: '#38bdf8', fontSize: '12px' }}>🔹 Paytm for Business Setup:</b>
                <ol style={{ margin: '6px 0 0', paddingLeft: '16px', fontSize: '11px', color: '#9ca3af' }}>
                  <li>Log in to <b>dashboard.paytm.com</b>.</li>
                  <li>Go to <b>Developer Settings</b> &gt; <b>Webhooks</b>.</li>
                  <li>Paste your webhook URL above.</li>
                  <li>Subscribe to <b>Payment Success (TXN_SUCCESS)</b> and Save.</li>
                </ol>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #374151', borderRadius: '8px', padding: '10px' }}>
                <b style={{ color: '#4ade80', fontSize: '12px' }}>🔹 Google Pay for Business Setup:</b>
                <ol style={{ margin: '6px 0 0', paddingLeft: '16px', fontSize: '11px', color: '#9ca3af' }}>
                  <li>Log in to <b>business.google.com/payments</b>.</li>
                  <li>Go to <b>Settings</b> &gt; <b>Integrations &amp; Callbacks</b>.</li>
                  <li>Paste your webhook URL into Notification Webhook.</li>
                  <li>Enable <b>Transaction Credit (SUCCESS)</b> and Save.</li>
                </ol>
              </div>
            </div>
          </div>
        )}
      </CollapsibleSection>
      )}

      {isSectionVisible('gstSettings') && (
        <CollapsibleSection
          title="🧾 GST &amp; GSTIN Master"
        badge={
          S.googleConfig.gstEnabled !== false
            ? `${S.googleConfig.gstRate ?? 5}%${
                S.googleConfig.gstin ? ` · ${S.googleConfig.gstin}` : ''
              }`
            : 'Off'
        }
        isOpen={!!openAdminSections.gstSettings}
        onToggle={() => toggleAdminSection('gstSettings')}
      >
        <p className="mu" style={{ margin: '0 0 8px', fontSize: '12px' }}>
          Configure GST billing rate and your restaurant&apos;s GSTIN number.
          Shown on customer bills &amp; digital GST receipts, and synced via
          Google Sheets (`Restaurant_Config`).
        </p>
        <div className="row" style={{ gap: '6px', marginBottom: '10px' }}>
          <button
            className={`chip ${gstEnabledInput ? 'on' : ''}`}
            onClick={() => setGstEnabledInput(true)}
          >
            ✅ Charge GST
          </button>
          <button
            className={`chip ${!gstEnabledInput ? 'on' : ''}`}
            onClick={() => setGstEnabledInput(false)}
          >
            🚫 No GST (Exempt)
          </button>
        </div>

        {gstEnabledInput && (
          <>
            <div style={{ marginBottom: '10px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '4px' }}>
                Apply GST On:
              </div>
              <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                <button
                  className={`chip ${gstModeInput === 'bill' ? 'on' : ''}`}
                  onClick={() => setGstModeInput('bill')}
                >
                  🧾 Bottom of Bill (Single %)
                </button>
                <button
                  className={`chip ${gstModeInput === 'item' ? 'on' : ''}`}
                  onClick={() => setGstModeInput('item')}
                >
                  🍽️ Each Menu Item (Item-wise %)
                </button>
              </div>
              <p className="mu" style={{ fontSize: '11px', marginTop: '4px' }}>
                {gstModeInput === 'item'
                  ? 'Uses each dish’s GST % from Menu Admin (falls back to default % below if blank).'
                  : 'Applies a single flat GST % at the bottom of the bill.'}
              </p>
            </div>
            <div style={{ marginBottom: '10px' }}>
              <div className="mu" style={{ fontSize: '11px', marginBottom: '4px' }}>
                {gstModeInput === 'item' ? 'Default GST Rate (%):' : 'GST Rate (%):'}
              </div>
              <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                {['5', '12', '18'].map((r) => (
                  <button
                    key={r}
                    className={`chip ${gstRateInput === r ? 'on' : ''}`}
                    onClick={() => setGstRateInput(r)}
                  >
                    {r}%
                  </button>
                ))}
                <input
                  type="number"
                  min="0"
                  max="28"
                  step="0.5"
                  value={gstRateInput}
                  onChange={(e) => setGstRateInput(e.target.value)}
                  placeholder="%"
                  className="inp"
                  style={{ width: '80px', padding: '5px 8px', fontSize: '12px' }}
                />
              </div>
            </div>
          </>
        )}

        <div style={{ marginBottom: '10px' }}>
          <div className="mu" style={{ fontSize: '11px', marginBottom: '4px' }}>
            GSTIN Number (Master):
          </div>
          <input
            value={gstinInput}
            onChange={(e) => setGstinInput(e.target.value.toUpperCase())}
            placeholder="e.g. 24ABCDE1234F1Z5"
            maxLength={15}
            className="inp"
            style={{ width: '100%' }}
          />
        </div>

        <button
          className="btn alt"
          onClick={async () => {
            const parsedRate = Math.max(0, Number(gstRateInput) || 0);
            const nextGst = {
              gstEnabled: gstEnabledInput,
              gstRate: gstEnabledInput ? parsedRate : 0,
              gstMode: gstModeInput,
              gstin: gstinInput.trim().toUpperCase(),
            };
            saveGoogleConfig(nextGst);
            await syncToGoogleSheets(nextGst);
            say('GST & GSTIN settings saved & synced ✅');
          }}
        >
          Save &amp; Sync GST Settings
        </button>
      </CollapsibleSection>
      )}

      {isSectionVisible('rewards') && (
        <RewardApprovalsSection
          isOpen={!!openAdminSections.rewards}
          onToggle={() => toggleAdminSection('rewards')}
        />
      )}

      {isSectionVisible('rewardMaster') && (
        <CollapsibleSection
          title="🎁 Rewards, Discounts, Coupons &amp; Stars Master"
          badge={S.googleConfig.rewardRules?.couponCode || DEFAULT_REWARD_RULES.couponCode}
          isOpen={!!openAdminSections.rewardMaster}
          onToggle={() => toggleAdminSection('rewardMaster')}
        >
          <RewardRulesMasterContent />
        </CollapsibleSection>
      )}

      {isSectionVisible('menuAdmin') && (
        <CollapsibleSection
          title={`🍽️ Menu Studio & Dishes (${S.menu.length})`}
          badge={`${S.menu.length} Dishes`}
          isOpen={!!openAdminSections.menuAdmin || showMenuAdmin}
          onToggle={() => {
            toggleAdminSection('menuAdmin');
            setShowMenuAdmin((prev) => !prev);
          }}
        >
          <div className="row sp" style={{ marginBottom: '12px' }}>
            <div className="mu" style={{ fontSize: '11px' }}>
              Add live photos, prices, categories, ribbons, ratings &amp; prep times
            </div>
          </div>
          <div>
            {/* List of current dishes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {S.menu.map((m) => {
                const isEditing = editingDishId === m.id;
                return (
                  <div
                    key={m.id}
                    style={{
                      border: isEditing ? '2px solid #3b82f6' : '1px solid #e2e8f0',
                      borderRadius: '12px',
                      padding: '10px',
                      background: isEditing ? '#f8fafc' : '#ffffff',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {/* Dish Summary Row */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      {/* Left: Thumbnail & Details */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '180px' }}>
                        <div
                          style={{
                            width: '46px',
                            height: '46px',
                            borderRadius: '10px',
                            overflow: 'hidden',
                            background: m.img ? '#0f172a' : '#f1f5f9',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '24px',
                            flexShrink: 0,
                            boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
                          }}
                        >
                          {m.img ? (
                            <img
                              src={m.img}
                              alt={m.n.en}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              onError={(e) => {
                                (e.currentTarget as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <span>{m.e || '🍲'}</span>
                          )}
                        </div>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <span style={{ fontSize: '11px' }}>{m.v === 0 ? '🔴' : '🟢'}</span>
                            <span style={{ fontWeight: 800, fontSize: '13.5px', color: '#0f172a' }}>
                              {m.n.en}
                            </span>
                            {m.jain && (
                              <span style={{ fontSize: '9px', background: '#dcfce7', color: '#15803d', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>
                                Jain
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                            <b style={{ color: '#0f172a' }}>₹{m.p}</b> · GST{' '}
                            {typeof m.gstRate === 'number'
                              ? `${m.gstRate}%`
                              : `${S.googleConfig.gstRate ?? 5}%`}
                            {m.badge && (
                              <span style={{ marginLeft: '4px', color: '#ea580c', fontWeight: 700 }}>
                                · {m.badge}
                              </span>
                            )}
                            {m.category && (
                              <span style={{ marginLeft: '4px', color: '#2563eb' }}>
                                · {m.category}
                              </span>
                            )}
                            {typeof m.rating === 'number' && (
                              <span style={{ marginLeft: '4px', color: '#15803d', fontWeight: 700 }}>
                                · ★ {m.rating}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Quick Actions */}
                      <div className="row" style={{ gap: '5px', alignItems: 'center' }}>
                        <button
                          className="chip"
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '4px 8px',
                            borderColor: m.available ? '#bbf7d0' : '#fecaca',
                            background: m.available ? '#f0fdf4' : '#fef2f2',
                            color: m.available ? '#16a34a' : '#dc2626',
                          }}
                          title="Toggle In Stock / Out of Stock"
                          onClick={() => saveMenuDish({ id: m.id, available: !m.available })}
                        >
                          {m.available ? '🟢 In Stock' : '🔴 Out'}
                        </button>
                        <button
                          className="chip"
                          style={{ fontSize: '11px', padding: '4px 8px' }}
                          onClick={() =>
                            saveMenuDish({ id: m.id, p: Math.max(10, m.p - 10) })
                          }
                          title="Decrease price by ₹10"
                        >
                          −₹10
                        </button>
                        <button
                          className="chip"
                          style={{ fontSize: '11px', padding: '4px 8px' }}
                          onClick={() => saveMenuDish({ id: m.id, p: m.p + 10 })}
                          title="Increase price by ₹10"
                        >
                          +₹10
                        </button>
                        <button
                          className="chip"
                          style={{
                            fontSize: '11px',
                            padding: '4px 8px',
                            background: isEditing ? '#3b82f6' : undefined,
                            color: isEditing ? '#ffffff' : undefined,
                            fontWeight: 700,
                          }}
                          onClick={() => {
                            if (isEditing) {
                              setEditingDishId(null);
                            } else {
                              setEditingDishId(m.id);
                              setEditDishEn(m.n.en);
                              setEditDishTranslations({ ...m.n });
                              setEditDishPrice(String(m.p));
                              setEditDishEmoji(m.e || '🍲');
                              setEditDishGst(
                                typeof m.gstRate === 'number' ? String(m.gstRate) : ''
                              );
                              setEditDishDietaryId(
                                m.dietaryTags?.[0] ||
                                  (m.v === 0 ? 'nonveg' : m.jain ? 'jain' : 'veg')
                              );
                              setEditDishImg(m.img || '');
                              setEditDishCategory(m.category || '');
                              setEditDishBadge(m.badge || '');
                              setEditDishRating(
                                typeof m.rating === 'number' ? String(m.rating) : ''
                              );
                              setEditDishPrepTime(m.prepTime || '');
                              setEditDishDesc(m.desc || '');
                              setEditDishAvailable(m.available !== false);
                            }
                          }}
                        >
                          {isEditing ? '✕ Close' : '✏️ Edit'}
                        </button>
                        <button
                          className="chip"
                          style={{ fontSize: '11px', color: '#dc2626', padding: '4px 6px' }}
                          title="Delete dish from menu"
                          onClick={() => {
                            if (window.confirm(`Delete "${m.n.en}" from menu?`)) {
                              deleteMenuDish(m.id);
                            }
                          }}
                        >
                          🗑️
                        </button>
                      </div>
                    </div>

                    {/* Inline Dish Editor Panel */}
                    {isEditing && (
                      <div
                        style={{
                          marginTop: '12px',
                          paddingTop: '12px',
                          borderTop: '1px solid #e2e8f0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div style={{ fontWeight: 800, fontSize: '12.5px', color: '#1e293b' }}>
                          ✏️ Edit Details &amp; Live Photo for &ldquo;{m.n.en}&rdquo;
                        </div>

                        {/* 1. Live Image & Photo Controls */}
                        <div
                          style={{
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: '10px',
                            padding: '10px',
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: '11.5px', marginBottom: '6px' }}>
                            🖼️ Dish Photo / Live Image
                          </div>
                          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                            {/* Photo Preview Box */}
                            <div
                              style={{
                                width: '64px',
                                height: '64px',
                                borderRadius: '10px',
                                overflow: 'hidden',
                                background: editDishImg ? '#0f172a' : '#f1f5f9',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '32px',
                                flexShrink: 0,
                                border: '1px solid #cbd5e1',
                              }}
                            >
                              {editDishImg ? (
                                <img
                                  src={editDishImg}
                                  alt="Preview"
                                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                  onError={(e) => {
                                    (e.currentTarget as HTMLElement).style.display = 'none';
                                  }}
                                />
                              ) : (
                                <span>{editDishEmoji || '🍲'}</span>
                              )}
                            </div>

                            <div style={{ flex: 1, minWidth: '200px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <div className="row" style={{ gap: '6px' }}>
                                <label
                                  className="chip"
                                  style={{
                                    cursor: 'pointer',
                                    background: '#16a34a',
                                    color: '#ffffff',
                                    fontWeight: 700,
                                    fontSize: '11px',
                                    border: 'none',
                                    padding: '5px 10px',
                                  }}
                                >
                                  📷 Upload Photo
                                  <input
                                    type="file"
                                    accept="image/*"
                                    hidden
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleCompressAndSetImage(file, setEditDishImg);
                                    }}
                                  />
                                </label>
                                {editDishImg && (
                                  <button
                                    className="chip"
                                    style={{ fontSize: '11px', color: '#dc2626' }}
                                    onClick={() => setEditDishImg('')}
                                  >
                                    ❌ Clear Photo
                                  </button>
                                )}
                              </div>
                              <input
                                value={editDishImg}
                                onChange={(e) => setEditDishImg(e.target.value)}
                                placeholder="Or paste live image URL (https://... or Google Drive)"
                                className="inp"
                                style={{ width: '100%', fontSize: '11.5px' }}
                              />
                            </div>
                          </div>

                          {/* Quick Photo Presets */}
                          <div style={{ marginTop: '8px' }}>
                            <div className="mu" style={{ fontSize: '10px', marginBottom: '4px' }}>
                              ⚡ Quick Preset Photos (click to apply):
                            </div>
                            <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px' }}>
                              {FOOD_IMAGE_PRESETS.map((p) => (
                                <button
                                  key={p.label}
                                  type="button"
                                  className="chip"
                                  style={{ fontSize: '10.5px', padding: '2px 6px', whiteSpace: 'nowrap' }}
                                  onClick={() => setEditDishImg(p.url)}
                                >
                                  {p.emoji} {p.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* 2. Names & Multi-Language */}
                        <div className="row" style={{ gap: '6px' }}>
                          <input
                            value={editDishEmoji}
                            onChange={(e) => setEditDishEmoji(e.target.value)}
                            placeholder="🍲"
                            className="inp"
                            style={{ maxWidth: '54px', textAlign: 'center', fontSize: '18px' }}
                            title="Fallback Emoji"
                          />
                          <input
                            value={editDishEn}
                            onChange={(e) => setEditDishEn(e.target.value)}
                            placeholder="Dish name (Default / English)"
                            className="inp"
                            style={{ flex: 1 }}
                          />
                        </div>

                        {/* Translations row */}
                        {(() => {
                          const langOptions = menuLanguagesInput.length
                            ? menuLanguagesInput
                            : DEFAULT_MENU_LANGUAGES;
                          const activeLangCode = langOptions.some(
                            (l) => l.code === editDishLangCode
                          )
                            ? editDishLangCode
                            : langOptions[0]?.code || 'en';
                          const activeLangObj = langOptions.find(
                            (l) => l.code === activeLangCode
                          );
                          return (
                            <div className="row" style={{ gap: '6px' }}>
                              <select
                                aria-label="Edit translation language"
                                value={activeLangCode}
                                onChange={(e) => setEditDishLangCode(e.target.value)}
                                className="sel-cc"
                                style={{ minWidth: '120px', fontSize: '11px' }}
                              >
                                {langOptions.map((l) => (
                                  <option key={l.code} value={l.code}>
                                    🌐 {l.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                value={editDishTranslations[activeLangCode] || ''}
                                onChange={(e) =>
                                  setEditDishTranslations((prev) => ({
                                    ...prev,
                                    [activeLangCode]: e.target.value,
                                  }))
                                }
                                placeholder={`${activeLangObj?.label || 'Translated'} name`}
                                className="inp"
                                style={{ flex: 1, fontSize: '11px' }}
                              />
                            </div>
                          );
                        })()}

                        {/* 3. Pricing, GST & Category */}
                        <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: '85px' }}>
                            <div className="mu" style={{ fontSize: '10px' }}>Price (₹):</div>
                            <input
                              value={editDishPrice}
                              onChange={(e) => setEditDishPrice(e.target.value)}
                              placeholder="Price ₹"
                              inputMode="numeric"
                              className="inp"
                              style={{ width: '100%', fontWeight: 700 }}
                            />
                          </div>

                          <div style={{ flex: 1, minWidth: '100px' }}>
                            <div className="mu" style={{ fontSize: '10px' }}>GST %:</div>
                            <select
                              aria-label="Edit dish GST %"
                              value={editDishGst}
                              onChange={(e) => setEditDishGst(e.target.value)}
                              className="sel-cc"
                              style={{ width: '100%' }}
                            >
                              <option value="">Default ({S.googleConfig.gstRate ?? 5}%)</option>
                              <option value="0">0% GST</option>
                              <option value="5">5% GST</option>
                              <option value="12">12% GST</option>
                              <option value="18">18% GST</option>
                            </select>
                          </div>

                          <div style={{ flex: 1, minWidth: '110px' }}>
                            <div className="mu" style={{ fontSize: '10px' }}>Category Tab:</div>
                            <select
                              aria-label="Edit dish category"
                              value={editDishCategory}
                              onChange={(e) => setEditDishCategory(e.target.value)}
                              className="sel-cc"
                              style={{ width: '100%' }}
                            >
                              {MENU_CATEGORY_PRESETS.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div style={{ flex: 1, minWidth: '110px' }}>
                            <div className="mu" style={{ fontSize: '10px' }}>Dietary Filter:</div>
                            {(() => {
                              const dietaryOpts = dietaryFiltersInput.length
                                ? dietaryFiltersInput
                                : DEFAULT_DIETARY_FILTERS;
                              return (
                                <select
                                  aria-label="Edit dish dietary"
                                  value={editDishDietaryId}
                                  onChange={(e) => setEditDishDietaryId(e.target.value)}
                                  className="sel-cc"
                                  style={{ width: '100%' }}
                                >
                                  {dietaryOpts.map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {d.emoji ? `${d.emoji} ` : ''}
                                      {d.label}
                                    </option>
                                  ))}
                                </select>
                              );
                            })()}
                          </div>
                        </div>

                        {/* 4. Ribbon Badge, Rating & Prep Time */}
                        <div
                          style={{
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            padding: '8px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: '11px', color: '#475569' }}>
                            ✨ Customer Card Highlights (Ribbon, Rating &amp; Prep Time)
                          </div>

                          <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                            <div style={{ flex: 2, minWidth: '140px' }}>
                              <div className="mu" style={{ fontSize: '10px' }}>Ribbon Badge (e.g. Pocket Friendly):</div>
                              <input
                                value={editDishBadge}
                                onChange={(e) => setEditDishBadge(e.target.value)}
                                placeholder="Custom ribbon or leave blank for auto"
                                className="inp"
                                style={{ width: '100%', fontSize: '11px' }}
                              />
                            </div>

                            <div style={{ flex: 1, minWidth: '80px' }}>
                              <div className="mu" style={{ fontSize: '10px' }}>Rating (★):</div>
                              <input
                                value={editDishRating}
                                onChange={(e) => setEditDishRating(e.target.value)}
                                placeholder="e.g. 4.8"
                                className="inp"
                                style={{ width: '100%', fontSize: '11px' }}
                              />
                            </div>

                            <div style={{ flex: 1.5, minWidth: '110px' }}>
                              <div className="mu" style={{ fontSize: '10px' }}>Prep Time:</div>
                              <input
                                value={editDishPrepTime}
                                onChange={(e) => setEditDishPrepTime(e.target.value)}
                                placeholder="e.g. 8-12 mins"
                                className="inp"
                                style={{ width: '100%', fontSize: '11px' }}
                              />
                            </div>
                          </div>

                          {/* Quick Badge Presets */}
                          <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingTop: '2px' }}>
                            {BADGE_PRESETS.map((b) => (
                              <button
                                key={b}
                                type="button"
                                className="chip"
                                style={{ fontSize: '10px', padding: '1px 5px', whiteSpace: 'nowrap' }}
                                onClick={() => setEditDishBadge(b)}
                              >
                                {b}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Save / Cancel Row */}
                        <div className="row sp" style={{ marginTop: '4px' }}>
                          <button
                            className="chip"
                            onClick={() => setEditingDishId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            className="btn alt"
                            style={{ padding: '8px 16px', fontWeight: 800 }}
                            onClick={() => {
                              const baseName = editDishEn.trim();
                              if (!baseName) {
                                say('Please enter a dish name');
                                return;
                              }
                              const dietaryOpts = dietaryFiltersInput.length
                                ? dietaryFiltersInput
                                : DEFAULT_DIETARY_FILTERS;
                              const activeDietObj = dietaryOpts.find(
                                (d) => d.id === editDishDietaryId
                              );
                              const dietLabel = (
                                activeDietObj?.label || editDishDietaryId
                              ).toLowerCase();
                              const isNonVeg =
                                editDishDietaryId === 'nonveg' ||
                                dietLabel.includes('non-veg') ||
                                dietLabel.includes('non veg');
                              const isJain =
                                editDishDietaryId === 'jain' ||
                                dietLabel.includes('jain');

                              const translatedMap: Record<string, string> = {
                                en: baseName,
                                hi: (editDishTranslations.hi || '').trim() || baseName,
                                gu: (editDishTranslations.gu || '').trim() || baseName,
                              };
                              Object.entries(editDishTranslations).forEach(([code, val]) => {
                                if (val.trim()) translatedMap[code] = val.trim();
                              });

                              saveMenuDish({
                                id: m.id,
                                e: editDishEmoji || '🍲',
                                p: Number(editDishPrice) || m.p,
                                v: isNonVeg ? 0 : 1,
                                jain: isJain,
                                dietaryTags: [editDishDietaryId],
                                available: editDishAvailable,
                                gstRate: editDishGst !== '' ? Number(editDishGst) : undefined,
                                img: editDishImg.trim() || undefined,
                                category: editDishCategory.trim() || undefined,
                                badge: editDishBadge.trim() || undefined,
                                rating: editDishRating !== '' ? Number(editDishRating) : undefined,
                                prepTime: editDishPrepTime.trim() || undefined,
                                desc: editDishDesc.trim() || undefined,
                                n: translatedMap as Dish['n'],
                              });

                              setEditingDishId(null);
                              say(`Updated "${baseName}" ✅`);
                            }}
                          >
                            💾 Save Changes for &ldquo;{m.n.en}&rdquo;
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add New Dish Section */}
            <div
              style={{
                borderTop: '2px dashed #94a3b8',
                marginTop: '16px',
                paddingTop: '14px',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '14px', color: '#0f172a', marginBottom: '8px' }}>
                ➕ Add New Dish to Menu
              </div>

              {/* Live Photo Upload for New Dish */}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '10px',
                  marginBottom: '10px',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '11.5px', marginBottom: '6px' }}>
                  🖼️ Dish Live Photo (Optional)
                </div>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <div
                    style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '10px',
                      overflow: 'hidden',
                      background: newDishImg ? '#0f172a' : '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '32px',
                      flexShrink: 0,
                      border: '1px solid #cbd5e1',
                    }}
                  >
                    {newDishImg ? (
                      <img
                        src={newDishImg}
                        alt="New dish preview"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <span>{newDishEmoji || '🍲'}</span>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: '200px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div className="row" style={{ gap: '6px' }}>
                      <label
                        className="chip"
                        style={{
                          cursor: 'pointer',
                          background: '#16a34a',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: '11px',
                          border: 'none',
                          padding: '5px 10px',
                        }}
                      >
                        📷 Upload Photo
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleCompressAndSetImage(file, setNewDishImg);
                          }}
                        />
                      </label>
                      {newDishImg && (
                        <button
                          className="chip"
                          style={{ fontSize: '11px', color: '#dc2626' }}
                          onClick={() => setNewDishImg('')}
                        >
                          ❌ Clear Photo
                        </button>
                      )}
                    </div>
                    <input
                      value={newDishImg}
                      onChange={(e) => setNewDishImg(e.target.value)}
                      placeholder="Or paste live image link (https://... or Google Drive)"
                      className="inp"
                      style={{ width: '100%', fontSize: '11.5px' }}
                    />
                  </div>
                </div>

                {/* Quick Presets for New Dish */}
                <div style={{ marginTop: '8px' }}>
                  <div className="mu" style={{ fontSize: '10px', marginBottom: '4px' }}>
                    ⚡ Popular Food Photo Presets:
                  </div>
                  <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px' }}>
                    {FOOD_IMAGE_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className="chip"
                        style={{ fontSize: '10.5px', padding: '2px 6px', whiteSpace: 'nowrap' }}
                        onClick={() => {
                          setNewDishImg(p.url);
                          setNewDishEmoji(p.emoji);
                          if (!newDishEn) setNewDishEn(p.label);
                        }}
                      >
                        {p.emoji} {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Names & Emoji */}
              <div className="row" style={{ marginTop: '6px', gap: '6px' }}>
                <input
                  value={newDishEmoji}
                  onChange={(e) => setNewDishEmoji(e.target.value)}
                  placeholder="🍲"
                  className="inp"
                  style={{ maxWidth: '54px', textAlign: 'center', fontSize: '18px' }}
                  title="Emoji icon"
                />
                <input
                  value={newDishEn}
                  onChange={(e) => setNewDishEn(e.target.value)}
                  placeholder="Dish name (Default / English)"
                  className="inp"
                  style={{ flex: 1 }}
                />
              </div>

              {/* Translation */}
              {(() => {
                const langOptions = menuLanguagesInput.length
                  ? menuLanguagesInput
                  : DEFAULT_MENU_LANGUAGES;
                const activeLangCode = langOptions.some(
                  (l) => l.code === newDishLangCode
                )
                  ? newDishLangCode
                  : langOptions[0]?.code || 'en';
                const activeLangObj = langOptions.find(
                  (l) => l.code === activeLangCode
                );
                return (
                  <div className="row" style={{ marginTop: '6px', gap: '6px' }}>
                    <select
                      aria-label="Translation language"
                      value={activeLangCode}
                      onChange={(e) => setNewDishLangCode(e.target.value)}
                      className="sel-cc"
                      style={{ minWidth: '120px', fontSize: '11px' }}
                    >
                      {langOptions.map((l) => (
                        <option key={l.code} value={l.code}>
                          🌐 {l.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={newDishTranslations[activeLangCode] || ''}
                      onChange={(e) =>
                        setNewDishTranslations((prev) => ({
                          ...prev,
                          [activeLangCode]: e.target.value,
                        }))
                      }
                      placeholder={`${activeLangObj?.label || 'Translated'} name (optional)`}
                      className="inp"
                      style={{ flex: 1, fontSize: '11px' }}
                    />
                  </div>
                );
              })()}

              {/* Pricing, GST, Category & Dietary */}
              <div className="row" style={{ marginTop: '6px', flexWrap: 'wrap', gap: '6px' }}>
                <input
                  value={newDishPrice}
                  onChange={(e) => setNewDishPrice(e.target.value)}
                  placeholder="Price ₹"
                  inputMode="numeric"
                  className="inp"
                  style={{ flex: 1, minWidth: '80px', fontWeight: 700 }}
                />
                <select
                  aria-label="New dish GST %"
                  value={newDishGst}
                  onChange={(e) => setNewDishGst(e.target.value)}
                  className="sel-cc"
                  style={{ flex: 1, minWidth: '100px' }}
                >
                  <option value="">Default GST ({S.googleConfig.gstRate ?? 5}%)</option>
                  <option value="0">0% GST</option>
                  <option value="5">5% GST</option>
                  <option value="12">12% GST</option>
                  <option value="18">18% GST</option>
                </select>

                <select
                  aria-label="New dish category"
                  value={newDishCategory}
                  onChange={(e) => setNewDishCategory(e.target.value)}
                  className="sel-cc"
                  style={{ flex: 1, minWidth: '110px' }}
                >
                  {MENU_CATEGORY_PRESETS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>

                {(() => {
                  const dietaryOpts = dietaryFiltersInput.length
                    ? dietaryFiltersInput
                    : DEFAULT_DIETARY_FILTERS;
                  const activeDietId = dietaryOpts.some(
                    (d) => d.id === newDishDietaryId
                  )
                    ? newDishDietaryId
                    : dietaryOpts[0]?.id || 'veg';
                  return (
                    <select
                      aria-label="New dish dietary"
                      value={activeDietId}
                      onChange={(e) => setNewDishDietaryId(e.target.value)}
                      className="sel-cc"
                      style={{ flex: 1, minWidth: '110px' }}
                    >
                      {dietaryOpts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.emoji ? `${d.emoji} ` : ''}
                          {d.label}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>

              {/* Ribbon Badge, Rating, Prep Time */}
              <div
                style={{
                  marginTop: '8px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '11px', color: '#475569' }}>
                  ✨ Customer Card Highlights (Optional)
                </div>
                <div className="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    value={newDishBadge}
                    onChange={(e) => setNewDishBadge(e.target.value)}
                    placeholder="Ribbon (e.g. Pocket Friendly, Bestseller)"
                    className="inp"
                    style={{ flex: 2, minWidth: '140px', fontSize: '11px' }}
                  />
                  <input
                    value={newDishRating}
                    onChange={(e) => setNewDishRating(e.target.value)}
                    placeholder="Rating ★ (e.g. 4.8)"
                    className="inp"
                    style={{ flex: 1, minWidth: '70px', fontSize: '11px' }}
                  />
                  <input
                    value={newDishPrepTime}
                    onChange={(e) => setNewDishPrepTime(e.target.value)}
                    placeholder="Prep Time (e.g. 8-12 mins)"
                    className="inp"
                    style={{ flex: 1.5, minWidth: '110px', fontSize: '11px' }}
                  />
                </div>
                {/* Badge Presets for New Dish */}
                <div style={{ display: 'flex', gap: '4px', overflowX: 'auto' }}>
                  {BADGE_PRESETS.map((b) => (
                    <button
                      key={b}
                      type="button"
                      className="chip"
                      style={{ fontSize: '10px', padding: '1px 5px', whiteSpace: 'nowrap' }}
                      onClick={() => setNewDishBadge(b)}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              <button
                className="btn alt"
                style={{ marginTop: '10px', width: '100%', padding: '10px', fontWeight: 800 }}
                disabled={!newDishEn.trim()}
                onClick={() => {
                  const baseName = newDishEn.trim();
                  const dietaryOpts = dietaryFiltersInput.length
                    ? dietaryFiltersInput
                    : DEFAULT_DIETARY_FILTERS;
                  const activeDietId = dietaryOpts.some(
                    (d) => d.id === newDishDietaryId
                  )
                    ? newDishDietaryId
                    : dietaryOpts[0]?.id || 'veg';
                  const activeDietObj = dietaryOpts.find(
                    (d) => d.id === activeDietId
                  );
                  const dietLabel = (
                    activeDietObj?.label || activeDietId
                  ).toLowerCase();
                  const isNonVeg =
                    activeDietId === 'nonveg' ||
                    dietLabel.includes('non-veg') ||
                    dietLabel.includes('non veg');
                  const isJain =
                    activeDietId === 'jain' || dietLabel.includes('jain');

                  const translatedMap: Record<string, string> = {
                    en: baseName,
                    hi: (newDishTranslations.hi || '').trim() || baseName,
                    gu: (newDishTranslations.gu || '').trim() || baseName,
                  };
                  Object.entries(newDishTranslations).forEach(([code, val]) => {
                    if (val.trim()) translatedMap[code] = val.trim();
                  });

                  saveMenuDish({
                    e: newDishEmoji || '🍲',
                    p: Number(newDishPrice) || 100,
                    v: isNonVeg ? 0 : 1,
                    jain: isJain,
                    dietaryTags: [activeDietId],
                    available: true,
                    gstRate: newDishGst !== '' ? Number(newDishGst) : undefined,
                    img: newDishImg.trim() || undefined,
                    category: newDishCategory.trim() || undefined,
                    badge: newDishBadge.trim() || undefined,
                    rating: newDishRating !== '' ? Number(newDishRating) : undefined,
                    prepTime: newDishPrepTime.trim() || undefined,
                    desc: newDishDesc.trim() || undefined,
                    n: translatedMap as Dish['n'],
                  });

                  setNewDishEn('');
                  setNewDishTranslations({});
                  setNewDishGst('');
                  setNewDishImg('');
                  setNewDishBadge('');
                  setNewDishRating('');
                  setNewDishPrepTime('');
                  setNewDishCategory('');
                  say(`Added "${baseName}" to menu ✅`);
                }}
              >
                + Add Dish to Menu
              </button>
            </div>
          </div>
        </CollapsibleSection>
      )}

      {isSectionVisible('tablesQr') && (
        <CollapsibleSection
          title="📱 Tables &amp; QR Code Generator"
          badge={`${S.tables.length} Tables · ${S.tables.filter((t) => t.active !== false).length} Active`}
          isOpen={!!openAdminSections.tablesQr || showQrAdmin}
          onToggle={() => {
            toggleAdminSection('tablesQr');
            setShowQrAdmin((prev) => !prev);
          }}
        >
          <div id="admin-tables-section">
            <div className="row sp" style={{ marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <div className="mu" style={{ fontSize: '12px' }}>
                Generate QR codes for table dining, download print sticker cards, manage active status &amp; tokens
              </div>
              <button
                className="chip"
                style={{ fontSize: '12px' }}
                onClick={resetTables}
              >
                🔄 Reset Tables
              </button>
            </div>
            {/* Add / Set Manual Table Number */}
            <div className="row" style={{ marginBottom: '12px', gap: '6px' }}>
              <input
                value={newTableNo}
                onChange={(e) => setNewTableNo(e.target.value.replace(/\D/g, ''))}
                placeholder="No. (e.g. 10)"
                inputMode="numeric"
                className="inp"
                style={{ maxWidth: '100px' }}
              />
              <input
                value={newTableLabel}
                onChange={(e) => setNewTableLabel(e.target.value)}
                placeholder="Name (e.g. Table 10, Patio 1)"
                className="inp"
              />
              <button
                className="chip on"
                onClick={() => {
                  const parsedNo = Number(newTableNo) || undefined;
                  addTable(newTableLabel, parsedNo);
                  setNewTableNo('');
                  setNewTableLabel('');
                }}
              >
                + Add
              </button>
            </div>

            {/* Table List */}
            {S.tables.map((t) => {
              const baseUrl =
                typeof window !== 'undefined'
                  ? `${window.location.origin}${
                      window.location.pathname.includes('/My_Restaurants')
                        ? '/My_Restaurants'
                        : ''
                    }`
                  : 'https://pradeepparmar902.github.io/My_Restaurants';
              const effectiveSheetId =
                activeWorkspaceSlug === 'bhart-dhab'
                  ? '1IzALyDWczW6DL2_ZDEUwMl-dNxOMPHxVzpR97WGKY40'
                  : S.googleConfig.spreadsheetId;
              const qrTargetUrl = `${baseUrl}/?w=${encodeURIComponent(
                activeWorkspaceSlug
              )}${
                effectiveSheetId
                  ? `&s=${encodeURIComponent(effectiveSheetId)}`
                  : ''
              }${
                S.googleConfig.appsScriptWebAppUrl
                  ? `&u=${encodeURIComponent(S.googleConfig.appsScriptWebAppUrl)}`
                  : ''
              }${
                S.googleConfig.whatsappGatewayUrl
                  ? `&gw=${encodeURIComponent(S.googleConfig.whatsappGatewayUrl)}`
                  : ''
              }&t=${encodeURIComponent(
                t.token
              )}&table=${t.id}&label=${encodeURIComponent(t.label)}&active=${t.active !== false ? '1' : '0'}`;
              const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                qrTargetUrl
              )}`;
              const isQrOpen = selectedQrTableId === t.id;
              const isEditing = editingTableId === t.id;

              return (
                <div
                  key={t.id}
                  style={{
                    borderTop: '1px dashed #5a4690',
                    paddingTop: '10px',
                    marginTop: '10px',
                  }}
                >
                  {isEditing ? (
                    <div className="row" style={{ gap: '6px', marginBottom: '8px' }}>
                      <input
                        value={editTableNo}
                        onChange={(e) =>
                          setEditTableNo(e.target.value.replace(/\D/g, ''))
                        }
                        placeholder="No."
                        inputMode="numeric"
                        className="inp"
                        style={{ maxWidth: '72px' }}
                      />
                      <input
                        value={editTableLabel}
                        onChange={(e) => setEditTableLabel(e.target.value)}
                        placeholder="Table label"
                        className="inp"
                      />
                      <button
                        className="chip on"
                        onClick={() => {
                          updateTable(
                            t.id,
                            editTableLabel,
                            Number(editTableNo) || t.id
                          );
                          setEditingTableId(null);
                        }}
                      >
                        Save
                      </button>
                      <button
                        className="chip"
                        onClick={() => setEditingTableId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="row sp" style={{ flexWrap: 'wrap', gap: '6px' }}>
                      <span>
                        <b>
                          #{t.id} · {t.label}
                        </b>{' '}
                        {t.active === false ? (
                          <span className="tag bad" style={{ background: '#fee2e2', color: '#b91c1c' }}>
                            🔒 Inactive / Locked
                          </span>
                        ) : (
                          <span className="tag ok" style={{ background: '#dcfce7', color: '#15803d' }}>
                            🟢 Active / Open
                          </span>
                        )}
                        {S.activeTable === t.id && (
                          <span className="tag" style={{ background: '#e0e7ff', color: '#3730a3', marginLeft: '4px' }}>
                            👁️ Previewing
                          </span>
                        )}
                        <br />
                        <span className="mu" style={{ fontSize: '11px' }}>
                          Token: {t.token}
                        </span>
                      </span>
                      <div className="row" style={{ flexWrap: 'wrap', gap: '6px' }}>
                        <button
                          className={`chip ${isQrOpen ? 'on' : ''}`}
                          onClick={() => setSelectedQrTableId(t.id)}
                        >
                          📷 {isQrOpen ? 'Viewing QR' : 'Create QR'}
                        </button>
                        <button
                          className={`chip ${t.active !== false ? 'on' : ''}`}
                          style={{
                            border: t.active !== false ? '1px solid #10b981' : '1px solid #ef4444',
                            color: t.active !== false ? '#10b981' : '#f87171',
                            fontWeight: 700,
                          }}
                          onClick={() => toggleTableActive(t.id)}
                          title={t.active !== false ? 'Click to lock table (block customer ordering)' : 'Click to activate table (allow customer ordering)'}
                        >
                          {t.active !== false ? '🟢 Active (Open)' : '🔒 Inactive (Locked)'}
                        </button>
                        <button
                          className={`chip ${S.activeTable === t.id ? 'on' : ''}`}
                          onClick={() => setActiveTable(t.id)}
                          title="Select this table for staff order/bill preview"
                        >
                          {S.activeTable === t.id ? '👁️ Selected' : 'Preview'}
                        </button>
                        <button
                          className="chip"
                          onClick={() => {
                            setEditingTableId(t.id);
                            setEditTableNo(String(t.id));
                            setEditTableLabel(t.label);
                          }}
                        >
                          ✏️ Edit
                        </button>
                        <button
                          className="chip"
                          onClick={() => regenerateTableQr(t.id)}
                        >
                          ↻ Token
                        </button>
                        {S.tables.length > 1 && (
                          <button
                            className="chip"
                            style={{ color: '#f87171' }}
                            onClick={() => removeTable(t.id)}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {isQrOpen && (
                    <div
                      style={{
                        marginTop: '10px',
                        background: '#fff',
                        color: '#1b1030',
                        borderRadius: '16px',
                        padding: '14px',
                        textAlign: 'center',
                      }}
                    >
                      <b style={{ fontSize: '18px' }}>
                        {(S.googleConfig.restaurantName || '').trim() ||
                          (activeWorkspaceSlug === 'bhart-dhab' ? 'Bhart Dhab' : 'Tadka Truck')}{' '}
                        · {t.label}
                      </b>
                      <p style={{ fontSize: '12px', color: '#4a3680', margin: '4px 0 6px' }}>
                        Scan to view menu, select dishes &amp; pay
                      </p>
                      {t.active === false ? (
                        <div
                          style={{
                            background: 'rgba(239, 68, 68, 0.1)',
                            color: '#b91c1c',
                            border: '1px solid #ef4444',
                            borderRadius: '8px',
                            padding: '6px 10px',
                            fontSize: '11.5px',
                            margin: '4px 0 10px',
                            fontWeight: 'bold',
                          }}
                        >
                          🔒 Table Currently Inactive: Customers can scan &amp; select dishes, but order booking is locked until activated.
                        </div>
                      ) : (
                        <div
                          style={{
                            background: 'rgba(16, 185, 129, 0.1)',
                            color: '#065f46',
                            border: '1px solid #10b981',
                            borderRadius: '8px',
                            padding: '6px 10px',
                            fontSize: '11.5px',
                            margin: '4px 0 10px',
                            fontWeight: 'bold',
                          }}
                        >
                          🟢 Table Active: Customers can scan, select dishes &amp; place orders.
                        </div>
                      )}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrImageUrl}
                        alt={`QR Code for ${t.label}`}
                        width={180}
                        height={180}
                        style={{
                          display: 'block',
                          margin: '0 auto',
                          borderRadius: '8px',
                        }}
                      />
                      <p
                        style={{
                          fontSize: '10px',
                          color: '#5a4690',
                          wordBreak: 'break-all',
                          marginTop: '8px',
                        }}
                      >
                        {qrTargetUrl}
                      </p>
                      <div
                        className="row"
                        style={{
                          justifyContent: 'center',
                          marginTop: '10px',
                          gap: '8px',
                        }}
                      >
                        <button
                          className="chip on"
                          onClick={() => {
                            navigator.clipboard?.writeText(qrTargetUrl);
                            say(`Copied ${t.label} QR link ✅`);
                          }}
                        >
                          📋 Copy Link
                        </button>
                        <a
                          href={qrImageUrl}
                          download={`Tadka_${t.label.replace(/\s+/g, '_')}_QR.png`}
                          target="_blank"
                          rel="noreferrer"
                          className="chip"
                          style={{
                            textDecoration: 'none',
                            color: '#1b1030',
                            borderColor: '#1b1030',
                          }}
                        >
                          ⬇️ Open / Print QR
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CollapsibleSection>
      )}

      {isSectionVisible('socialLinks') && (
        <CollapsibleSection
          title="📣 Social Media & Google Review Links"
          badge={S.googleConfig.googleReviewUrl ? 'Configured' : undefined}
          isOpen={!!openAdminSections.socialLinks}
          onToggle={() => toggleAdminSection('socialLinks')}
        >
        <p className="mu" style={{ margin: '0 0 8px', fontSize: '12px' }}>
          Customers open these real links when posting a Google Review or
          sharing reels/snaps. Saved to Google Sheets (`Restaurant_Config`) so
          every customer device gets them automatically.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
              ⭐ Google Review URL (from Google Business Profile → Ask for reviews)
            </div>
            <input
              value={revUrlInput}
              onChange={(e) => setRevUrlInput(e.target.value)}
              placeholder="https://g.page/r/.../review"
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div>
            <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
              📸 Instagram Handle or Profile URL
            </div>
            <input
              value={igHandleInput}
              onChange={(e) => setIgHandleInput(e.target.value)}
              placeholder="@tadkatruck or https://instagram.com/tadkatruck"
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div>
            <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
              📘 Facebook Page URL (optional)
            </div>
            <input
              value={fbUrlInput}
              onChange={(e) => setFbUrlInput(e.target.value)}
              placeholder="https://facebook.com/tadkatruck"
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div>
            <div className="mu" style={{ fontSize: '11px', marginBottom: '3px' }}>
              #️⃣ Caption / Tag for Customer Reels &amp; Snaps
            </div>
            <input
              value={socTagInput}
              onChange={(e) => setSocTagInput(e.target.value)}
              placeholder="#TadkaTruck @tadkatruck"
              className="inp"
              style={{ width: '100%' }}
            />
          </div>
          <div
            style={{
              marginTop: '10px',
              padding: '10px 12px',
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px dashed #3b82f6',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          >
            <b>💳 Looking for UPI ID, Payment QR &amp; Billing Settings?</b>
            <p className="mu" style={{ margin: '3px 0 8px', fontSize: '11px' }}>
              All UPI configuration, payment QR codes, live bank reconciliation, and billing modes are located in the dedicated master section above:
            </p>
            <button
              type="button"
              className="chip on"
              style={{ fontSize: '11px' }}
              onClick={() => {
                setOpenAdminSections((p) => ({ ...p, billingWorkflow: true }));
                say('Opened 💳 QR Codes, UPI & Payments Hub above! ⬆️');
              }}
            >
              ⬆️ Open QR Codes, UPI &amp; Payments Hub
            </button>
          </div>

          <button
            className="btn alt"
            onClick={async () => {
              const nextSocial = {
                googleReviewUrl: revUrlInput.trim(),
                instagramHandle: igHandleInput.trim(),
                facebookUrl: fbUrlInput.trim(),
                socialTag: socTagInput.trim(),
              };
              dirtyFieldsRef.current.delete('googleReviewUrl');
              dirtyFieldsRef.current.delete('instagramHandle');
              dirtyFieldsRef.current.delete('facebookUrl');
              dirtyFieldsRef.current.delete('socialTag');
              saveGoogleConfig(nextSocial);
              await syncToGoogleSheets(nextSocial);
              say('Social & Google Review links saved & synced ✅');
            }}
          >
            Save &amp; Sync Social &amp; Review Links
          </button>

          <details
            style={{
              marginTop: '8px',
              padding: '10px',
              borderRadius: '10px',
              background: 'rgba(59,130,246,0.08)',
              border: '1px solid rgba(59,130,246,0.25)',
              fontSize: '12px',
            }}
          >
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
              📘 Setup Guide: Monitor @Tag Notifications via Meta Business Suite (100% Free)
            </summary>
            <ol style={{ margin: '8px 0 6px', paddingLeft: '18px', lineHeight: 1.55 }}>
              <li>
                <b>Instagram Business Account:</b> Instagram → Settings → Account type and tools → Switch to <b>Professional (Business)</b> → enable Notifications for <b>Photos of you / Mentions</b>.
              </li>
              <li>
                <b>Link Facebook Page:</b> Create/open your restaurant Facebook Page → Settings → Linked Accounts → <b>Connect Instagram</b> and allow Instagram messages in Inbox.
              </li>
              <li>
                <b>Meta Business Suite (Free Inbox):</b> Sign in at{' '}
                <a
                  href="https://business.facebook.com/latest/inbox/all"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#93c5fd' }}
                >
                  business.facebook.com
                </a>{' '}
                (or install the Meta Business Suite app on your counter phone) and enable push notifications for <b>Mentions, Tags &amp; Comments</b>.
              </li>
              <li>
                <b>Save Handles Above:</b> Enter your Instagram handle, Facebook Page URL, Caption Tag, and Google Review URL above, then tap <b>Save &amp; Sync</b>.
              </li>
              <li>
                <b>Daily Counter Workflow:</b> Customers tag your <code>@handle</code> and submit their <code>@handle</code>, 1-tap screenshot, or <b>⚡ Verify at Counter</b>. Check <b>🎬 Reward Approvals</b> → tap <b>🔔 Meta Business Suite ↗</b> → approve Coupon, +1 Star, or Discount.
              </li>
            </ol>
          </details>
        </div>
      </CollapsibleSection>
      )}

      {isStandaloneMode && isSectionVisible('storage') && (
        <CollapsibleSection
          title="☁️ Google Sheet &amp; Drive Storage Setup"
          isOpen={!!openAdminSections.storage}
          onToggle={() => toggleAdminSection('storage')}
          wrapInCard={false}
        >
          <GoogleStorageAdminCard />
        </CollapsibleSection>
      )}

      {adminSearchQuery.trim() && Object.keys(SECTION_KEYWORDS).every((k) => !isSectionVisible(k)) && (
        <div
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            background: 'rgba(239, 68, 68, 0.08)',
            border: '1px dashed #ef4444',
            borderRadius: '12px',
            margin: '16px 0',
          }}
        >
          <div style={{ fontSize: '24px', marginBottom: '6px' }}>🔍 No matching sections found</div>
          <div className="mu" style={{ fontSize: '13px', marginBottom: '12px' }}>
            No admin settings or tools match &ldquo;<b>{adminSearchQuery}</b>&rdquo;.
          </div>
          <button
            type="button"
            className="chip on"
            onClick={() => handleAdminSearch('')}
          >
            ✕ Clear Search
          </button>
        </div>
      )}
    </>
  );
}
