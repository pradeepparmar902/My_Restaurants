import {
  AppState,
  DietaryFilterOption,
  Dish,
  Language,
  MenuLanguageOption,
  SocialProofSubmission,
  StaffMember,
  StaffRoleName,
} from '@/types/tadka';

export const DEFAULT_MENU_LANGUAGES: MenuLanguageOption[] = [
  { code: 'en', label: 'English', enabled: true },
  { code: 'hi', label: 'हिन्दी', enabled: true },
  { code: 'gu', label: 'ગુજરાતી', enabled: true },
];

export const DEFAULT_DIETARY_FILTERS: DietaryFilterOption[] = [
  { id: 'veg', label: 'Veg only', emoji: '🌱', enabled: true },
  { id: 'jain', label: 'Jain', emoji: '🙏', enabled: true },
];
import {
  getSubtotal,
  getDiscount,
  getGST,
  getTotal,
  formatIndianDateTime,
  formatItemsSummary,
  getCurrentBusinessDate,
} from '@/lib/helpers';
import { DEFAULT_REWARD_RULES, ORDER_STATUS_LABELS } from '@/lib/constants';

export type SheetTabName =
  | 'Daily_Counters'
  | 'Orders'
  | 'Bills_Payments'
  | 'Menu_Items'
  | 'Sessions'
  | 'Staff_Access'
  | 'Loyalty_Ledger'
  | 'Social_Reels_Reviews'
  | 'Audit_Log'
  | 'Drive_Assets'
  | 'Restaurant_Config';

export function buildSheetRowsForState(
  state: AppState
): Record<SheetTabName, (string | number | boolean)[][]> {
  const subtotal = getSubtotal(state.menu, state.cart);
  const rewardRules = state.googleConfig?.rewardRules || DEFAULT_REWARD_RULES;
  const discount = getDiscount(subtotal, state.reel, state.review, rewardRules, {
    appliedCoupon: state.appliedCoupon,
    shared: state.shared,
    starClaimed: state.starClaimed,
  });
  const gstEnabled = state.googleConfig?.gstEnabled !== false;
  const gstRate = state.googleConfig?.gstRate ?? 5;
  const gstMode = state.googleConfig?.gstMode === 'item' ? 'item' : 'bill';
  const gst = getGST(subtotal, discount, gstEnabled, gstRate, gstMode, state.menu, state.cart);
  const total = getTotal(subtotal, discount, gstEnabled, gstRate, gstMode, state.menu, state.cart);

  const businessDateToday =
    state.counterBusinessDate || getCurrentBusinessDate();

  const Restaurant_Config: (string | number | boolean)[][] = [
    ['Config_Key', 'Config_Value', 'Updated_At'],
    ['restaurant_slug', (state.googleConfig?.workspaceSlug || '').trim() || 'tadka-truck', new Date().toISOString()],
    ['restaurant_name', (state.googleConfig?.restaurantName || '').trim() || 'Tadka Truck', new Date().toISOString()],
    ['app_style', ['style2', 'style3', 'style4', 'style5', 'style6'].includes(state.googleConfig?.appStyle || '') ? (state.googleConfig!.appStyle as string) : 'style1', new Date().toISOString()],
    ['owner_name', (state.googleConfig?.ownerName || '').trim(), new Date().toISOString()],
    ['owner_mobile', (state.googleConfig?.ownerMobile || '').trim(), new Date().toISOString()],
    ...(state.googleConfig?.workspacesRegistry && state.googleConfig.workspacesRegistry.length > 0
      ? [['workspaces_registry_json', JSON.stringify(state.googleConfig.workspacesRegistry), new Date().toISOString()] as [string, string, string]]
      : []),
    ['restaurant_tagline', (state.googleConfig?.restaurantTagline || '').trim(), new Date().toISOString()],
    ['enabled_languages', (state.googleConfig?.enabledLanguages?.length ? state.googleConfig.enabledLanguages : ['en', 'hi', 'gu']).join(','), new Date().toISOString()],
    ['menu_languages_json', JSON.stringify(state.googleConfig?.menuLanguages?.length ? state.googleConfig.menuLanguages : DEFAULT_MENU_LANGUAGES), new Date().toISOString()],
    ['show_veg_filter', state.googleConfig?.showVegFilter !== false, new Date().toISOString()],
    ['show_jain_filter', state.googleConfig?.showJainFilter !== false, new Date().toISOString()],
    ['dietary_filters_json', JSON.stringify(state.googleConfig?.dietaryFilters?.length ? state.googleConfig.dietaryFilters : DEFAULT_DIETARY_FILTERS), new Date().toISOString()],
    ['appsScriptWebAppUrl', state.googleConfig?.appsScriptWebAppUrl || '', new Date().toISOString()],
    ['spreadsheetId', state.googleConfig?.spreadsheetId || '', new Date().toISOString()],
    ['driveFolderId', state.googleConfig?.driveFolderId || '', new Date().toISOString()],
    ['googleReviewUrl', state.googleConfig?.googleReviewUrl || '', new Date().toISOString()],
    ['instagramHandle', state.googleConfig?.instagramHandle || '', new Date().toISOString()],
    ['facebookUrl', state.googleConfig?.facebookUrl || '', new Date().toISOString()],
    ['socialTag', state.googleConfig?.socialTag || '', new Date().toISOString()],
    ['upiId', state.googleConfig?.upiId || '', new Date().toISOString()],
    ['upiName', state.googleConfig?.upiName || '', new Date().toISOString()],
    ['upiQrImageUrl', state.googleConfig?.upiQrImageUrl || '', new Date().toISOString()],
    ['billing_model', state.googleConfig?.billingModel || 'postpaid', new Date().toISOString()],
    ['postpaid_waiter_approval', Boolean(state.googleConfig?.postpaidWaiterApproval), new Date().toISOString()],
    ['gst_enabled', gstEnabled, new Date().toISOString()],
    ['gst_rate', gstRate, new Date().toISOString()],
    ['gst_mode', gstMode, new Date().toISOString()],
    ['gstin', state.googleConfig?.gstin || '', new Date().toISOString()],
    ['reward_rules_json', JSON.stringify(rewardRules), new Date().toISOString()],
    ['counter_mode', state.cmode, new Date().toISOString()],
    ['whatsapp_final_bill', state.wab, new Date().toISOString()],
    ['counter_business_date', businessDateToday, new Date().toISOString()],
    ['next_counter_number', state.ctr, new Date().toISOString()],
    ['used_counters_today', (state.usedCountersToday || []).join(','), new Date().toISOString()],
    ['tables_status_json', JSON.stringify((state.tables || []).map((t) => ({ id: t.id, active: t.active !== false }))), new Date().toISOString()],
    ['whatsapp_gateway_url', state.googleConfig?.whatsappGatewayUrl || '', new Date().toISOString()],
    ['whatsapp_direct_enabled', state.googleConfig?.whatsappDirectEnabled !== false, new Date().toISOString()],
    ['whatsapp_header_banner_url', state.googleConfig?.whatsappHeaderBannerUrl || '', new Date().toISOString()],
    ['whatsapp_templates_json', JSON.stringify(state.googleConfig?.whatsappTemplates || []), new Date().toISOString()],
  ];

  const Menu_Items: (string | number | boolean)[][] = [
    [
      'Dish_ID',
      'Emoji',
      'Name_English',
      'Name_Hindi',
      'Name_Gujarati',
      'Price_INR',
      'Price_Paise',
      'Is_Veg',
      'Is_Jain',
      'Available',
      'GST_Percent',
      'Image_URL',
      'Category',
      'Badge',
      'Rating',
      'Prep_Time',
      'Dietary_Tags',
      'Description',
    ],
    ...state.menu.map((m) => [
      m.id,
      m.e,
      m.n.en,
      m.n.hi,
      m.n.gu,
      m.p,
      m.p * 100,
      m.v === 1,
      !!m.jain,
      m.available,
      typeof m.gstRate === 'number' ? m.gstRate : '',
      m.img || '',
      m.category || '',
      m.badge || '',
      typeof m.rating === 'number' ? m.rating : '',
      m.prepTime || '',
      (m.dietaryTags || []).join(','),
      m.desc || '',
    ]),
  ];

  const Staff_Access: (string | number | boolean)[][] = [
    ['Staff_ID', 'Name', 'Phone_E164', 'Role', 'Can_Manage_Access', 'Active'],
    ...state.staff.map((s) => [s.id, s.n, s.ph, s.r, s.mg, s.on === 1]),
  ];

  const Sessions: (string | number | boolean)[][] = [
    [
      'Business_Date',
      'Date',
      'Time',
      'Counter_No',
      'Table_No',
      'Customer_Mobile',
      'Items_Ordered_Menu',
      'Session_Subtotal_INR',
      'Status',
      'Created_By_Staff',
      'WhatsApp_Consent',
      'Session_ID',
    ],
    ...(state.sess
      ? (() => {
          const { dateFormatted, timeFormatted } = formatIndianDateTime(
            state.sess.createdAt
          );
          const { summary, subtotal: sessSub } = formatItemsSummary(
            state.menu,
            state.cart
          );
          return [
            [
              state.sess.businessDate || businessDateToday,
              dateFormatted,
              timeFormatted,
              state.sess.no,
              state.sess.table,
              state.sess.mob || 'Guest',
              summary || 'No items yet',
              sessSub,
              state.sess.status.toUpperCase(),
              !!state.sess.staff,
              !!state.sess.waConsent,
              state.sess.id,
            ],
          ];
        })()
      : []),
  ];

  // Combine active session orders + persistent dailyOrderHistory so completed visits stay in the Orders sheet
  const hasCombinedGroup = Boolean(
    (state.sess?.invitedMobs && state.sess.invitedMobs.length > 0) ||
      new Set(
        state.orders
          .map((o) => o.orderedByMob || state.sess?.mob || '')
          .filter(Boolean)
      ).size > 1
  );

  const activeOrderRows: (string | number | boolean)[][] = state.orders.map(
    (o) => {
      const { dateFormatted, timeFormatted } = formatIndianDateTime(o.createdAt);
      const { summary, totalQty, subtotal: ordSub } = formatItemsSummary(
        state.menu,
        o.it,
        o.prices
      );
      const principalMob = state.sess?.mob || state.me.mob || 'Guest';
      const ordererMob = o.orderedByMob || principalMob;
      const isInviteeOrder =
        Boolean(o.orderedByMob && state.sess?.mob && o.orderedByMob !== state.sess.mob);
      const baseSource = o.src === 'waiter' ? 'Waiter' : 'Customer App';
      const sourceLabel = isInviteeOrder
        ? `${baseSource} (Combined · Invitee)`
        : hasCombinedGroup
          ? `${baseSource} (Combined · Principal)`
          : baseSource;
      const customerMobLabel = isInviteeOrder
        ? `${principalMob} (via ${ordererMob})`
        : ordererMob;

      const receivedTime = formatIndianDateTime(o.createdAt).timeFormatted;
      const cookingTime = o.cookingAt
        ? formatIndianDateTime(o.cookingAt).timeFormatted
        : '';
      const readyTime = o.readyAt
        ? formatIndianDateTime(o.readyAt).timeFormatted
        : '';
      const deliveredTime = o.deliveredAt
        ? formatIndianDateTime(o.deliveredAt).timeFormatted
        : '';
      const paidTime = o.paidAt
        ? formatIndianDateTime(o.paidAt).timeFormatted
        : '';

      return [
        state.sess?.businessDate || businessDateToday,
        dateFormatted,
        timeFormatted,
        state.sess?.no || 'Pending',
        state.activeTable,
        o.k,
        sourceLabel,
        customerMobLabel,
        summary,
        totalQty,
        ordSub,
        o.waiterApprovalPending
          ? 'Pending Waiter Approval'
          : o.paymentPending
            ? 'Pending Payment'
            : (ORDER_STATUS_LABELS[o.st] || String(o.st)),
        state.paid ? 'PAID' : 'UNPAID',
        state.paid ? state.pm : 'Pending',
        !!o.vip,
        !!o.rush,
        o.id,
        receivedTime,
        cookingTime,
        readyTime,
        deliveredTime,
        paidTime,
      ];
    }
  );

  const historicalOrderRows: (string | number | boolean)[][] = (
    state.dailyOrderHistory || []
  )
    .filter((h) => !state.orders.some((o) => o.id === h.id))
    .map((h) => [
      h.businessDate,
      h.dateFormatted,
      h.timeFormatted,
      h.counterNo,
      h.tableNo,
      h.orderSeq,
      h.source === 'waiter' ? 'Waiter' : 'Customer App',
      h.customerMob || 'Guest',
      h.itemsDetailed,
      h.totalItemsQty,
      h.orderSubtotal,
      h.orderStatus,
      h.billStatus,
      h.paymentMethod,
      false,
      false,
      h.id,
      h.timeFormatted || '',
      '',
      '',
      '',
      '',
    ]);

  const Orders: (string | number | boolean)[][] = [
    [
      'Business_Date',
      'Date',
      'Time',
      'Counter_No',
      'Table_No',
      'Order_Round',
      'Order_Source',
      'Customer_Mobile',
      'Menu_Items_Ordered',
      'Total_Qty',
      'Order_Amount_INR',
      'Kitchen_Status',
      'Bill_Status',
      'Payment_Method',
      'VIP',
      'Rush',
      'Order_ID',
      'Received_Time',
      'Cooking_Time',
      'Ready_Time',
      'Delivered_Time',
      'Paid_Time',
    ],
    ...activeOrderRows,
    ...historicalOrderRows,
  ];

  // Also include open sessions from other users stored in sessionsByUser
  const otherUserCounterRows: (string | number | boolean)[][] = Object.entries(
    state.sessionsByUser || {}
  )
    .filter(
      ([mobKey, snap]) =>
        snap.sess &&
        !snap.paid &&
        snap.sess.id !== state.sess?.id &&
        mobKey !== '__guest__'
    )
    .map(([mobKey, snap]) => {
      const { dateFormatted, timeFormatted } = formatIndianDateTime(
        snap.sess!.createdAt
      );
      const { summary } = formatItemsSummary(state.menu, snap.cart);
      const subVal = getSubtotal(state.menu, snap.cart);
      const discVal = getDiscount(subVal, snap.reel, snap.review);
      const totVal = getTotal(subVal, discVal);
      return [
        snap.sess!.businessDate || businessDateToday,
        dateFormatted,
        timeFormatted,
        snap.sess!.no,
        state.cmode.toUpperCase(),
        snap.sess!.table || state.activeTable,
        snap.sess!.mob || mobKey,
        summary || 'In progress',
        totVal,
        'OPEN / UNPAID',
        snap.pm || 'UPI',
      ];
    });

  // Daily_Counters: Day-wise counter number tracker (C1, C2, C3... per Business Date with Date, Time, Menu, Amount, Status)
  const Daily_Counters: (string | number | boolean)[][] = [
    [
      'Business_Date',
      'Date',
      'Time',
      'Counter_No',
      'Counter_Mode',
      'Table_No',
      'Customer_Mobile',
      'Menu_Items_Ordered',
      'Total_Bill_INR',
      'Payment_Status',
      'Payment_Method',
    ],
    ...(state.sess && !state.paid
      ? (() => {
          const { dateFormatted, timeFormatted } = formatIndianDateTime(
            state.sess.createdAt
          );
          const { summary } = formatItemsSummary(state.menu, state.cart);
          return [
            [
              state.sess.businessDate || businessDateToday,
              dateFormatted,
              timeFormatted,
              state.sess.no,
              state.cmode.toUpperCase(),
              state.activeTable,
              state.sess.mob || state.me.mob || 'Guest',
              summary || 'In progress',
              total,
              'OPEN / UNPAID',
              state.pm,
            ],
          ];
        })()
      : []),
    ...otherUserCounterRows,
    ...state.hist.map((h) => {
      const { dateFormatted, timeFormatted } = formatIndianDateTime(h.paidAt);
      return [
        h.businessDate || businessDateToday,
        dateFormatted,
        timeFormatted,
        h.counterNo || 'C1',
        state.cmode.toUpperCase(),
        h.table || state.activeTable,
        h.customerMob || 'Guest',
        h.itemsSummary || 'Paid Visit Items',
        h.a,
        'PAID',
        h.m,
      ];
    }),
  ];

  const Bills_Payments: (string | number | boolean)[][] = [
    [
      'Business_Date',
      'Date',
      'Time',
      'Counter_No',
      'Table_No',
      'Customer_Mobile',
      'Menu_Items_Ordered',
      'Subtotal_INR',
      'Discount_INR',
      'GST_5Pct_INR',
      'Total_INR',
      'Payment_Method',
      'Tagged_By',
      'Status',
      'Record_ID',
    ],
    ...(state.sess && !state.paid
      ? (() => {
          const { dateFormatted, timeFormatted } = formatIndianDateTime();
          const { summary } = formatItemsSummary(state.menu, state.cart);
          return [
            [
              state.sess.businessDate || businessDateToday,
              dateFormatted,
              timeFormatted,
              state.sess.no,
              state.activeTable,
              state.sess.mob || state.me.mob || 'Guest',
              summary,
              subtotal,
              discount,
              gst,
              total,
              state.pm,
              state.billSrc || 'draft',
              'UNPAID',
              `live-${state.sess.id}`,
            ],
          ];
        })()
      : []),
    ...state.hist.map((h) => {
      const { dateFormatted, timeFormatted } = formatIndianDateTime(h.paidAt);
      return [
        h.businessDate || businessDateToday,
        dateFormatted,
        timeFormatted,
        h.counterNo || 'C1',
        h.table || state.activeTable,
        h.customerMob || 'Guest',
        h.itemsSummary || 'Paid Visit',
        h.subtotal ?? h.a,
        h.discount ?? 0,
        h.gst ?? Math.round(h.a * 0.05),
        h.a,
        h.m,
        h.o,
        'PAID',
        h.id,
      ];
    }),
  ];

  const Loyalty_Ledger: (string | number | boolean)[][] = [
    ['Customer_Mobile', 'Stars', 'Points', 'Tier', 'Reward_Unlocked', 'Updated_At'],
    [
      state.me.mob || state.sess?.mob || 'Guest',
      state.stars,
      state.pts,
      state.pts >= 200 ? 'Gold' : 'Silver',
      state.stars >= 5,
      new Date().toISOString(),
    ],
  ];

  const Social_Reels_Reviews: (string | number | boolean)[][] = [
    [
      'Proof_ID',
      'Business_Date',
      'Counter_No',
      'Customer_Mobile',
      'Kind',
      'Platform',
      'Proof_URL',
      'Note',
      'Status',
      'Reward_Type',
      'Reward_Value',
      'Created_At',
    ],
  ];

  const Audit_Log: (string | number | boolean)[][] = [
    ['Log_ID', 'Who', 'Action', 'Target', 'Details', 'Timestamp'],
    ...state.auditLog.map((a) => [a.id, a.who, a.action, a.what, a.details, a.time]),
  ];

  const Drive_Assets: (string | number | boolean)[][] = [
    [
      'Asset_ID',
      'File_Name',
      'Kind',
      'Mime_Type',
      'Size_Bytes',
      'Drive_File_ID',
      'Drive_URL',
      'Caption',
      'Counter_No',
      'Uploaded_By',
      'Created_At',
    ],
    ...(state.driveAssets || []).map((d) => [
      d.id,
      d.name,
      d.kind,
      d.mimeType,
      d.sizeBytes,
      d.driveFileId || '',
      d.driveViewUrl || '',
      d.caption || '',
      d.counterNo || '',
      d.uploadedBy,
      d.createdAt,
    ]),
  ];

  const SuperAdmin_Workspaces: (string | number | boolean)[][] = [
    [
      'Workspace_Slug',
      'Restaurant_Name',
      'Owner_Name',
      'Owner_Mobile',
      'Default_Style',
      'Status',
      'Plan_Name',
      'Monthly_Fee_INR',
      'Client_Spreadsheet_ID',
      'Client_Drive_Folder_ID',
      'Apps_Script_URL',
      'Created_At',
    ],
    ...(state.googleConfig?.workspacesRegistry || []).map((w) => [
      w.slug,
      w.restaurantName,
      w.ownerName || '',
      w.ownerMobile || '',
      w.appStyle || 'style2',
      w.status || 'ACTIVE',
      w.planName || 'Growth',
      w.monthlyFeeInr ?? 999,
      w.spreadsheetId || '',
      w.driveFolderId || '',
      w.appsScriptWebAppUrl || '',
      w.createdAt || '',
    ]),
  ];

  return {
    Daily_Counters,
    Orders,
    Bills_Payments,
    Menu_Items,
    Sessions,
    Staff_Access,
    Loyalty_Ledger,
    Social_Reels_Reviews,
    Audit_Log,
    Drive_Assets,
    Restaurant_Config,
    ...((state.googleConfig?.workspacesRegistry || []).length > 0
      ? { SuperAdmin_Workspaces }
      : {}),
  };
}

export function toCsvString(rows: (string | number | boolean)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? '');
          if (str.includes(',') || str.includes('"') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`;
          }
          return str;
        })
        .join(',')
    )
    .join('\n');
}

export function extractSpreadsheetIdFromUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export function extractDriveFolderIdFromUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/folders\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export function parseCsvToRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(current);
        current = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(current);
        rows.push(row);
        row = [];
        current = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(current);
        rows.push(row);
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

export function parseMenuFromSheetRows(rows: unknown[][]): Dish[] | null {
  if (!Array.isArray(rows) || rows.length <= 1) return null;
  const dishes: Dish[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r[2]) continue;
    const id = Number(r[0]) || i;
    const e = String(r[1] || '🍲').trim();
    const en = String(r[2] || '').trim();
    if (!en) continue;
    const hi = String(r[3] || en).trim();
    const gu = String(r[4] || en).trim();
    const p = Number(String(r[5] || '100').replace(/[^0-9.]/g, '')) || 100;
    const vRaw = String(r[7] ?? 'true').trim().toLowerCase();
    const v = vRaw === 'false' || vRaw === '0' || vRaw === 'no' ? 0 : 1;
    const jainRaw = String(r[8] ?? 'false').trim().toLowerCase();
    const jain = jainRaw === 'true' || jainRaw === '1' || jainRaw === 'yes';
    const availRaw = String(r[9] ?? 'true').trim().toLowerCase();
    const available = availRaw !== 'false' && availRaw !== '0' && availRaw !== 'no';
    const gstRaw = String(r[10] ?? '').trim();
    const parsedGst =
      gstRaw !== '' && !Number.isNaN(Number(gstRaw)) && Number(gstRaw) >= 0
        ? Number(gstRaw)
        : undefined;

    const img = String(r[11] || '').trim();
    const category = String(r[12] || '').trim();
    const badge = String(r[13] || '').trim();
    const ratingRaw = Number(r[14]);
    const rating = !Number.isNaN(ratingRaw) && ratingRaw > 0 ? ratingRaw : undefined;
    const prepTime = String(r[15] || '').trim();
    const dietaryTagsRaw = String(r[16] || '').trim();
    const dietaryTags = dietaryTagsRaw
      ? dietaryTagsRaw.split(',').map((x) => x.trim()).filter(Boolean)
      : undefined;
    const desc = String(r[17] || '').trim();

    dishes.push({
      id,
      e,
      p,
      v,
      jain,
      available,
      ...(typeof parsedGst === 'number' ? { gstRate: parsedGst } : {}),
      ...(img ? { img } : {}),
      ...(category ? { category } : {}),
      ...(badge ? { badge } : {}),
      ...(typeof rating === 'number' ? { rating } : {}),
      ...(prepTime ? { prepTime } : {}),
      ...(dietaryTags && dietaryTags.length ? { dietaryTags } : {}),
      ...(desc ? { desc } : {}),
      n: { en, hi, gu },
    });
  }
  return dishes.length > 0 ? dishes : null;
}

export function parseStaffFromSheetRows(rows: unknown[][]): StaffMember[] | null {
  if (!Array.isArray(rows) || rows.length <= 1) return null;
  const staff: StaffMember[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r[1] || !r[2]) continue;
    staff.push({
      id: String(r[0] || `st-${i}`),
      n: String(r[1]).trim(),
      ph: String(r[2]).trim(),
      r: (String(r[3] || 'Waiter').trim() as StaffRoleName),
      mg: String(r[4]).toLowerCase() === 'true' || r[4] === true,
      on: String(r[5]).toLowerCase() === 'false' ? 0 : 1,
    });
  }
  return staff.length > 0 ? staff : null;
}

export interface ParsedSheetCounterState {
  counterBusinessDate?: string;
  nextCtr?: number;
  usedCountersToday?: string[];
  counterByMob: Record<string, string>;
}

export function parseConfigFromSheetRows(
  rows: unknown[][]
): Partial<AppState['googleConfig']> | null {
  if (!Array.isArray(rows) || rows.length <= 1) return null;
  const cfg: Partial<AppState['googleConfig']> = {};
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r[0]) continue;
    const key = String(r[0]).trim();
    const val = String(r[1] ?? '').trim();
    if (key === 'restaurant_slug' && val) cfg.workspaceSlug = val;
    if (key === 'restaurant_name' && val) cfg.restaurantName = val;
    if (
      key === 'app_style' &&
      (val === 'style1' ||
        val === 'style2' ||
        val === 'style3' ||
        val === 'style4' ||
        val === 'style5' ||
        val === 'style6')
    ) {
      cfg.appStyle = val;
    }
    if (key === 'owner_name' && val) cfg.ownerName = val;
    if (key === 'owner_mobile' && val) cfg.ownerMobile = val;
    if (key === 'workspaces_registry_json' && val) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) {
          cfg.workspacesRegistry = parsed;
        }
      } catch {
        // ignore invalid JSON
      }
    }
    if (key === 'restaurant_tagline') cfg.restaurantTagline = val;
    if (key === 'enabled_languages' && val) {
      const langs = val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as Language[];
      if (langs.length > 0) cfg.enabledLanguages = langs;
    }
    if (key === 'menu_languages_json' && val) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed) && parsed.length > 0) {
          cfg.menuLanguages = parsed;
        }
      } catch {
        // ignore invalid JSON
      }
    }
    if (key === 'show_veg_filter' && val !== '') {
      cfg.showVegFilter = val.toUpperCase() !== 'FALSE' && val !== '0';
    }
    if (key === 'show_jain_filter' && val !== '') {
      cfg.showJainFilter = val.toUpperCase() !== 'FALSE' && val !== '0';
    }
    if (key === 'dietary_filters_json' && val) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) {
          cfg.dietaryFilters = parsed;
        }
      } catch {
        // ignore invalid JSON
      }
    }
    if (key === 'appsScriptWebAppUrl' && val) cfg.appsScriptWebAppUrl = val;
    if (key === 'spreadsheetId' && val) cfg.spreadsheetId = val;
    if (key === 'driveFolderId' && val) cfg.driveFolderId = val;
    if (key === 'googleReviewUrl' && val) cfg.googleReviewUrl = val;
    if (key === 'instagramHandle' && val) cfg.instagramHandle = val;
    if (key === 'facebookUrl' && val) cfg.facebookUrl = val;
    if (key === 'socialTag' && val) cfg.socialTag = val;
    if (key === 'upiId' && val) cfg.upiId = val;
    if (key === 'upiName' && val) cfg.upiName = val;
    if (key === 'upiQrImageUrl' && val) cfg.upiQrImageUrl = val;
    if (key === 'billing_model' && (val === 'prepaid' || val === 'postpaid')) {
      cfg.billingModel = val;
    }
    if (key === 'postpaid_waiter_approval' && val !== '') {
      cfg.postpaidWaiterApproval = val.toLowerCase() === 'true' || val === '1';
    }
    if (key === 'gst_enabled' && val !== '') {
      cfg.gstEnabled = val.toUpperCase() !== 'FALSE' && val !== '0';
    }
    if (key === 'gst_rate' && val !== '') {
      const parsed = Number(val);
      if (!Number.isNaN(parsed) && parsed >= 0) cfg.gstRate = parsed;
    }
    if (key === 'gst_mode' && (val === 'item' || val === 'bill')) {
      cfg.gstMode = val;
    }
    if (key === 'gstin' && val) cfg.gstin = val;
    if (key === 'whatsapp_gateway_url') cfg.whatsappGatewayUrl = val;
    if (key === 'whatsapp_direct_enabled') {
      cfg.whatsappDirectEnabled = val.toLowerCase() === 'true' || val === '1';
    }
    if (key === 'whatsapp_header_banner_url' && val) {
      cfg.whatsappHeaderBannerUrl = val;
    }
    if (key === 'whatsapp_templates_json' && val) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed) && parsed.length > 0) {
          cfg.whatsappTemplates = parsed;
        }
      } catch {
        // ignore invalid JSON
      }
    }
    if (key === 'tables_status_json' && val) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) {
          cfg.tablesStatusJson = val;
        }
      } catch {
        // ignore invalid JSON
      }
    }
    if (key === 'reward_rules_json' && val) {
      try {
        const parsed = JSON.parse(val);
        if (parsed && typeof parsed === 'object') {
          cfg.rewardRules = { ...DEFAULT_REWARD_RULES, ...parsed };
        }
      } catch {
        // ignore invalid JSON
      }
    }
  }
  return Object.keys(cfg).length > 0 ? cfg : null;
}

export function normalizeSheetDateString(raw: string): string {
  const s = (raw || '').trim();
  const dateMatch = s.match(/^Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})\)$/);
  if (dateMatch) {
    const y = dateMatch[1];
    const m = String(Number(dateMatch[2]) + 1).padStart(2, '0');
    const d = String(Number(dateMatch[3])).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(dt);
    }
  }
  return s;
}

export function parseDailyCountersAndStateFromSheets(
  configRows?: unknown[][],
  dailyCountersRows?: unknown[][],
  orderRows?: unknown[][]
): ParsedSheetCounterState {
  const todayBizDate = getCurrentBusinessDate();
  const usedSet = new Set<string>();
  const counterByMob: Record<string, string> = {};
  let maxNumberSeen = 0;

  const recordCounter = (cnoRaw: string, mobRaw?: string, statusRaw?: string) => {
    const cno = (cnoRaw || '').trim().toUpperCase();
    if (!cno || cno === 'PENDING' || cno === 'COUNTER_NO') return;
    usedSet.add(cno);
    const numMatch = cno.match(/^C(\d+)$/i);
    if (numMatch && numMatch[1]) {
      const n = Number(numMatch[1]);
      if (n > maxNumberSeen) maxNumberSeen = n;
    }
    const mob = (mobRaw || '').trim();
    const st = (statusRaw || '').toUpperCase();
    if (mob && mob !== 'Guest' && !st.includes('PAID')) {
      counterByMob[mob] = cno;
    }
  };

  if (Array.isArray(configRows) && configRows.length > 1) {
    let cfgDate = '';
    let cfgNextCtr = 0;
    let cfgUsed = '';
    for (let i = 1; i < configRows.length; i++) {
      const r = configRows[i];
      if (!r || !r[0]) continue;
      const k = String(r[0]).trim();
      const v = String(r[1] ?? '').trim();
      if (k === 'counter_business_date') cfgDate = normalizeSheetDateString(v);
      if (k === 'next_counter_number') cfgNextCtr = Number(v) || 0;
      if (k === 'used_counters_today') cfgUsed = v;
    }
    if (cfgDate === todayBizDate) {
      if (cfgNextCtr > maxNumberSeen + 1 && cfgNextCtr < 24) {
        maxNumberSeen = cfgNextCtr - 1;
      }
      if (cfgUsed) {
        cfgUsed
          .split(',')
          .filter((c) => !/^C2[4-9]$/i.test(c.trim()))
          .forEach((c) => recordCounter(c));
      }
    }
  }

  if (Array.isArray(dailyCountersRows) && dailyCountersRows.length > 1) {
    for (let i = 1; i < dailyCountersRows.length; i++) {
      const r = dailyCountersRows[i];
      if (!r || !r[0]) continue;
      const rowBizDate = normalizeSheetDateString(String(r[0] || ''));
      const rowCounterNo = String(r[3] || '').trim();
      const rowMob = String(r[6] || '').trim();
      const rowPayStatus = String(r[9] || '').trim();
      if (rowBizDate === todayBizDate && !/^C2[3-9]$/i.test(rowCounterNo)) {
        recordCounter(rowCounterNo, rowMob, rowPayStatus);
      }
    }
  }

  if (Array.isArray(orderRows) && orderRows.length > 1) {
    for (let i = 1; i < orderRows.length; i++) {
      const r = orderRows[i];
      if (!r || !r[0]) continue;
      const rowBizDate = normalizeSheetDateString(String(r[0] || ''));
      const rowCounterNo = String(r[3] || '').trim();
      const rowMob = String(r[7] || '').replace(/^'+/, '').trim();
      const rowPayStatus = String(r[12] || '').trim();
      if (rowBizDate === todayBizDate && !/^C2[3-9]$/i.test(rowCounterNo)) {
        recordCounter(rowCounterNo, rowMob, rowPayStatus);
      }
    }
  }

  return {
    counterBusinessDate: todayBizDate,
    nextCtr: maxNumberSeen > 0 ? maxNumberSeen + 1 : undefined,
    usedCountersToday: Array.from(usedSet),
    counterByMob,
  };
}

export interface PulledSheetOrder {
  id: string;
  businessDate: string;
  dateFormatted: string;
  timeFormatted: string;
  counterNo: string;
  table: number;
  round: number;
  src: 'app' | 'waiter';
  orderSourceRaw: string;
  customerMobRaw: string;
  principalMob: string;
  orderedByMob: string;
  itemsRaw: string;
  totalQty: number;
  amountInr: number;
  it: Record<number, number>;
  prices: Record<number, number>;
  st: 1 | 2 | 3 | 4 | 5;
  billStatus: string;
  paymentMethod: string;
  paymentPending?: boolean;
  prepaid?: boolean;
  waiterApprovalPending?: boolean;
  customerPaidReported?: boolean;
  customerUtr?: string;
  paymentReportedAt?: string;
  vip: boolean;
  rush: boolean;
  receivedTime?: string;
  cookingTime?: string;
  readyTime?: string;
  deliveredTime?: string;
  paidTime?: string;
}

export function buildSingleProofSheetRows(
  p: SocialProofSubmission
): (string | number | boolean)[][] {
  return [
    [
      'Proof_ID',
      'Business_Date',
      'Counter_No',
      'Customer_Mobile',
      'Kind',
      'Platform',
      'Proof_URL',
      'Note',
      'Status',
      'Reward_Type',
      'Reward_Value',
      'Created_At',
    ],
    [
      p.id,
      p.businessDate,
      p.counterNo,
      p.customerMob,
      p.kind,
      p.platform,
      p.proofUrl || '',
      p.note || '',
      p.status,
      p.rewardType || '',
      p.rewardValue || '',
      p.createdAt,
    ],
  ];
}

export function parseProofsFromSheetRows(
  rows: unknown[][]
): SocialProofSubmission[] {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const headerFirst = String(rows[0]?.[0] || '').trim();
  if (headerFirst !== 'Proof_ID') return [];
  const out: SocialProofSubmission[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r[0]) continue;
    const id = String(r[0] || '').trim();
    if (!id) continue;
    const rawMob = String(r[3] || '').replace(/^'+/, '').trim();
    const normMob = /^\d{11,15}$/.test(rawMob) ? `+${rawMob}` : rawMob;
    const stRaw = String(r[8] || 'PENDING').trim().toUpperCase();
    const status: SocialProofSubmission['status'] =
      stRaw === 'APPROVED' || stRaw === 'REJECTED' ? stRaw : 'PENDING';
    const rTypeRaw = String(r[9] || '').trim().toUpperCase();
    const rewardType =
      rTypeRaw === 'COUPON' || rTypeRaw === 'STAR' || rTypeRaw === 'DISCOUNT'
        ? rTypeRaw
        : undefined;
    out.push({
      id,
      businessDate: normalizeSheetDateString(String(r[1] || '')),
      counterNo: String(r[2] || '').trim(),
      customerMob: normMob || 'Guest',
      kind: String(r[4] || '').toLowerCase() === 'review' ? 'review' : 'social',
      platform: String(r[5] || '').trim(),
      proofUrl: String(r[6] || '').trim(),
      note: String(r[7] || '').trim(),
      status,
      rewardType,
      rewardValue: String(r[10] || '').trim(),
      createdAt: String(r[11] || '').trim(),
    });
  }
  return out;
}

export function buildSingleOrderSheetRows(
  o: PulledSheetOrder
): (string | number | boolean)[][] {
  return [
    [
      'Business_Date',
      'Date',
      'Time',
      'Counter_No',
      'Table_No',
      'Order_Round',
      'Order_Source',
      'Customer_Mobile',
      'Menu_Items_Ordered',
      'Total_Qty',
      'Order_Amount_INR',
      'Kitchen_Status',
      'Bill_Status',
      'Payment_Method',
      'VIP',
      'Rush',
      'Order_ID',
      'Received_Time',
      'Cooking_Time',
      'Ready_Time',
      'Delivered_Time',
      'Paid_Time',
    ],
    [
      o.businessDate,
      o.dateFormatted,
      o.timeFormatted,
      o.counterNo,
      o.table,
      o.round,
      o.orderSourceRaw,
      o.customerMobRaw,
      o.itemsRaw,
      o.totalQty,
      o.amountInr,
      o.waiterApprovalPending
        ? 'Pending Waiter Approval'
        : o.paymentPending
          ? 'Pending Payment'
          : (ORDER_STATUS_LABELS[o.st] || String(o.st)),
      o.billStatus,
      o.paymentMethod,
      o.vip,
      o.rush,
      o.id,
      o.receivedTime || o.timeFormatted || '',
      o.cookingTime || '',
      o.readyTime || '',
      o.deliveredTime || '',
      o.paidTime || '',
    ],
  ];
}

export function parseOrdersFromSheetRows(
  rows: unknown[][],
  menu: Dish[]
): PulledSheetOrder[] {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const out: PulledSheetOrder[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r[0]) continue;
    const businessDate = normalizeSheetDateString(String(r[0] || ''));
    const counterNo = String(r[3] || '').trim();
    const table = Number(r[4]) || 1;
    const round = Number(r[5]) || 1;
    const srcRaw = String(r[6] || '').toLowerCase();
    const src: 'app' | 'waiter' = srcRaw.includes('waiter') ? 'waiter' : 'app';
    const rawMob = String(r[7] || '').replace(/^'+/, '').trim();
    const normSheetMob = (val: string) => {
      const cleaned = val.replace(/\s+/g, '');
      if (/^\d{11,15}$/.test(cleaned)) return `+${cleaned}`;
      return cleaned;
    };
    const viaMatch = rawMob.match(/^(.+?)\s*\(via\s+([^)]+)\)\s*$/i);
    const principalMob = normSheetMob(viaMatch ? viaMatch[1].trim() : rawMob);
    const orderedByMob = normSheetMob(viaMatch ? viaMatch[2].trim() : rawMob);

    const itemsStr = String(r[8] || '').trim();
    const it: Record<number, number> = {};
    const prices: Record<number, number> = {};
    if (itemsStr) {
      const parts = itemsStr.split(',').map((p) => p.trim()).filter(Boolean);
      for (let pIdx = 0; pIdx < parts.length; pIdx++) {
        const part = parts[pIdx];
        const m = part.match(/^(\d+)\s*[×xX*]\s*(.+?)(?:\s*\([₹Rs\.]*\s*(\d+(?:\.\d+)?)\))?$/i);
        if (!m) continue;
        const qty = Number(m[1]) || 0;
        const nameLower = m[2].trim().toLowerCase();
        const lineAmt = m[3] ? Number(m[3]) : 0;
        if (qty <= 0) continue;
        const dish = menu.find((d) => {
          const en = typeof d.n === 'string' ? d.n : d.n?.en || '';
          const hi = typeof d.n === 'string' ? '' : d.n?.hi || '';
          const gu = typeof d.n === 'string' ? '' : d.n?.gu || '';
          return (
            en.toLowerCase() === nameLower ||
            (hi && hi.toLowerCase() === nameLower) ||
            (gu && gu.toLowerCase() === nameLower)
          );
        });
        if (dish) {
          it[dish.id] = (it[dish.id] || 0) + qty;
          prices[dish.id] =
            lineAmt && qty ? Math.round(lineAmt / qty) : dish.p;
        } else {
          const synthId = -(pIdx + 1);
          it[synthId] = qty;
          prices[synthId] = lineAmt && qty ? Math.round(lineAmt / qty) : 0;
        }
      }
    }

    const ks = String(r[11] || '').trim().toLowerCase();
    let st: 1 | 2 | 3 | 4 | 5 = 1;
    if (ks === 'cooking') st = 2;
    else if (ks === 'ready') st = 3;
    else if (ks === 'delivered') st = 4;
    else if (ks === 'cancelled') st = 5;

    const billStatus = String(r[12] || 'OPEN').trim().toUpperCase();
    const paymentMethod = String(r[13] || 'Pending').trim();
    const vip = r[14] === true || String(r[14] || '').toUpperCase() === 'TRUE';
    const rush = r[15] === true || String(r[15] || '').toUpperCase() === 'TRUE';
    const orderId =
      String(r[16] || '').trim() ||
      `sheet-${businessDate}-${counterNo}-${round}-${orderedByMob}`;

    const normPunch = (val: unknown) => {
      const s = String(val || '').trim();
      if (!s) return '';
      if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
        const dt = new Date(s);
        if (!Number.isNaN(dt.getTime())) {
          return formatIndianDateTime(s).timeFormatted;
        }
      }
      return s;
    };

    if (Object.keys(it).length > 0 || itemsStr) {
      const isPrepaidOrder =
        paymentMethod.toLowerCase().includes('prepaid') ||
        ks === 'pending payment';
      const isPaymentPending = isPrepaidOrder && billStatus !== 'PAID';
      const isWaiterApprovalPending =
        ks === 'pending waiter approval' && st !== 5;
      out.push({
        id: orderId,
        businessDate,
        dateFormatted: String(r[1] || '').trim(),
        timeFormatted: String(r[2] || '').trim(),
        counterNo,
        table,
        round,
        src,
        orderSourceRaw: String(r[6] || 'Customer App').trim(),
        customerMobRaw: rawMob || 'Guest',
        principalMob,
        orderedByMob,
        itemsRaw: itemsStr,
        totalQty: Number(r[9]) || Object.values(it).reduce((a, b) => a + b, 0),
        amountInr: Number(r[10]) || 0,
        it,
        prices,
        st,
        billStatus,
        paymentMethod,
        paymentPending: isPaymentPending,
        prepaid: isPrepaidOrder,
        waiterApprovalPending: isWaiterApprovalPending,
        customerPaidReported: billStatus.toUpperCase().includes('CLAIMED'),
        customerUtr: (billStatus.match(/UTR[:\s]+([A-Za-z0-9]+)/i)?.[1]) || '',
        vip,
        rush,
        receivedTime: normPunch(r[17]) || String(r[2] || '').trim(),
        cookingTime: normPunch(r[18]),
        readyTime: normPunch(r[19]),
        deliveredTime: normPunch(r[20]),
        paidTime: normPunch(r[21]),
      });
    }
  }

  return out;
}

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * Tadka Restaurant Growth Platform — 2-Way Google Sheets & Google Drive Storage Bridge
 * 
 * Setup Instructions (2 minutes, no GCP billing required):
 * 1. Create a new Google Sheet and open Extensions -> Apps Script.
 * 2. Paste this code into Code.gs and click Save.
 * 3. Click Deploy -> New deployment -> Select type: Web app.
 * 4. Set "Execute as: Me" and "Who has access: Anyone", then click Deploy.
 * 5. Copy the Web App URL and paste it in Tadka -> Admin -> Google Drive & Sheets Storage.
 */

function extractId(rawOrUrl, pattern) {
  if (!rawOrUrl) return '';
  var str = String(rawOrUrl).trim();
  var m = str.match(pattern);
  return m && m[1] ? m[1] : str;
}

// 1. PULL FROM GOOGLE SHEET -> APP (Supports both Fetch JSON and JSONP ?callback=...)
function doGet(e) {
  try {
    var sheetId = e && e.parameter && e.parameter.spreadsheetId
      ? extractId(e.parameter.spreadsheetId, /\\/spreadsheets\\/d\\/([a-zA-Z0-9-_]+)/)
      : '';
    var ss = sheetId
      ? SpreadsheetApp.openById(sheetId)
      : SpreadsheetApp.getActiveSpreadsheet();

    var result = {};
    ss.getSheets().forEach(function(sheet) {
      result[sheet.getName()] = sheet.getDataRange().getValues();
    });

    var jsonStr = JSON.stringify({
      ok: true,
      sheets: result
    });

    if (e && e.parameter && e.parameter.callback) {
      return ContentService.createTextOutput(e.parameter.callback + '(' + jsonStr + ');')
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }

    return ContentService.createTextOutput(jsonStr)
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    var errStr = JSON.stringify({ ok: false, error: String(err) });
    if (e && e.parameter && e.parameter.callback) {
      return ContentService.createTextOutput(e.parameter.callback + '(' + errStr + ');')
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
    return ContentService.createTextOutput(errStr)
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// 2. PUSH FROM APP -> GOOGLE SHEET & DRIVE (2-Way Write)
function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var action = payload.action;

    if (action === 'PULL_ALL_SHEETS') {
      var pullSheetId = extractId(payload.spreadsheetId, /\\/spreadsheets\\/d\\/([a-zA-Z0-9-_]+)/);
      var pullSs = pullSheetId
        ? SpreadsheetApp.openById(pullSheetId)
        : SpreadsheetApp.getActiveSpreadsheet();
      var pullResult = {};
      pullSs.getSheets().forEach(function(sheet) {
        pullResult[sheet.getName()] = sheet.getDataRange().getValues();
      });
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        sheets: pullResult
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'SYNC_ALL_SHEETS') {
      var lock = LockService.getScriptLock();
      lock.waitLock(10000);
      try {
        var sheetId = extractId(payload.spreadsheetId, /\\/spreadsheets\\/d\\/([a-zA-Z0-9-_]+)/);
        var ss = sheetId
          ? SpreadsheetApp.openById(sheetId)
          : SpreadsheetApp.getActiveSpreadsheet();
        var sheets = payload.sheets || {};

        // Tabs that must MERGE by unique key across all devices instead of wiping other devices' rows
        var mergeKeyFns = {
          Orders: function(r) { return String(r[16] || (r[0] + '_' + r[3] + '_' + r[5])); },
          Daily_Counters: function(r) { return String(r[0] || '') + '__' + String(r[3] || ''); },
          Bills_Payments: function(r) { return String(r[14] || (r[0] + '_' + r[3])); },
          Social_Reels_Reviews: function(r) { return String(r[0] || ''); },
          Audit_Log: function(r) { return String(r[0] || ''); },
          Drive_Assets: function(r) { return String(r[0] || ''); }
        };

        Object.keys(sheets).forEach(function(tabName) {
          var incoming = sheets[tabName];
          if (!incoming || !incoming.length) return;
          var sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);

          if (mergeKeyFns[tabName]) {
            var keyFn = mergeKeyFns[tabName];
            var existingVals = sheet.getDataRange().getValues();
            var header = incoming[0];
            var rowMap = {};
            var orderKeys = [];

            // 1. Keep existing rows from Google Sheet first (if header matches)
            if (existingVals && existingVals.length > 1 && String(existingVals[0][0]) === String(header[0])) {
              for (var i = 1; i < existingVals.length; i++) {
                var er = existingVals[i];
                if (!er || er.join('') === '') continue;
                var ek = keyFn(er);
                if (!ek || ek === '__') continue;
                // Normalize Date objects from Sheets back to YYYY-MM-DD / readable strings
                if (er[0] instanceof Date) {
                  er[0] = Utilities.formatDate(er[0], 'Asia/Kolkata', 'yyyy-MM-dd');
                }
                if (er[1] instanceof Date) {
                  er[1] = Utilities.formatDate(er[1], 'Asia/Kolkata', 'dd MMM yyyy');
                }
                if (er[2] instanceof Date) {
                  er[2] = Utilities.formatDate(er[2], 'Asia/Kolkata', 'hh:mm:ss a');
                }
                if (tabName === 'Orders') {
                  for (var tc = 17; tc <= 21; tc++) {
                    if (er[tc] instanceof Date) {
                      er[tc] = Utilities.formatDate(er[tc], 'Asia/Kolkata', 'hh:mm:ss a');
                    }
                  }
                }
                while (er.length < header.length) er.push('');
                if (er.length > header.length) er = er.slice(0, header.length);
                if (!rowMap[ek]) orderKeys.push(ek);
                rowMap[ek] = er;
              }
            }

            // 2. Upsert incoming rows from this browser/device
            for (var j = 1; j < incoming.length; j++) {
              var ir = incoming[j];
              if (!ir) continue;
              while (ir.length < header.length) ir.push('');
              if (ir.length > header.length) ir = ir.slice(0, header.length);
              var ik = keyFn(ir);
              if (!ik || ik === '__') continue;
              if (tabName === 'Orders' && rowMap[ik]) {
                var prevOrdRow = rowMap[ik];
                for (var pc = 17; pc <= 21; pc++) {
                  if (!ir[pc] && prevOrdRow[pc]) {
                    ir[pc] = prevOrdRow[pc];
                  }
                }
              }
              if (!rowMap[ik]) orderKeys.push(ik);
              rowMap[ik] = ir;
            }

            var merged = [header];
            orderKeys.forEach(function(k) {
              merged.push(rowMap[k]);
            });

            sheet.clearContents();
            sheet.getRange(1, 1, merged.length, header.length).setValues(merged);
          } else {
            sheet.clearContents();
            sheet.getRange(1, 1, incoming.length, incoming[0].length).setValues(incoming);
          }
        });
      } finally {
        lock.releaseLock();
      }

      // Also save or update tadka-config.json inside the restaurant's Google Drive folder
      if (payload.configJson) {
        try {
          var cfgFolderId = extractId(payload.driveFolderId, /\\/folders\\/([a-zA-Z0-9-_]+)/);
          var cfgFolder = cfgFolderId ? DriveApp.getFolderById(cfgFolderId) : DriveApp.getRootFolder();
          var existing = cfgFolder.getFilesByName('tadka-config.json');
          var cfgContent = JSON.stringify(payload.configJson, null, 2);
          if (existing.hasNext()) {
            existing.next().setContent(cfgContent);
          } else {
            cfgFolder.createFile('tadka-config.json', cfgContent, MimeType.PLAIN_TEXT);
          }
        } catch (cfgErr) {}
      }

      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        spreadsheetUrl: ss.getUrl()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'UPLOAD_DRIVE_FILE') {
      var folderId = extractId(payload.driveFolderId, /\\/folders\\/([a-zA-Z0-9-_]+)/);
      var folder = folderId
        ? DriveApp.getFolderById(folderId)
        : DriveApp.getRootFolder();
      var cleaned = (payload.base64Data || '').replace(/^data:[^;]+;base64,/, '');
      var bytes = cleaned ? Utilities.base64Decode(cleaned) : Utilities.newBlob('Tadka Media Asset').getBytes();
      var blob = Utilities.newBlob(bytes, payload.mimeType || 'application/octet-stream', payload.fileName || 'tadka_upload.bin');
      var file = folder.createFile(blob);
      file.setDescription(payload.caption || 'Uploaded from Tadka Restaurant Growth Platform');

      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        fileId: file.getId(),
        viewUrl: file.getUrl()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unknown action' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;
