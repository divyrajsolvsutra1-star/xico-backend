const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FIXED_ORDER_STATUSES = [
  "New",
  "Confirmed",
  "Shipped",
  "Delivered",
  "RTO",
  "Cancelled",
];

export function getTodayIST() {
  const now = new Date();
  const istMs = now.getTime() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function parseIsoDateUTC(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatIsoDateUTC(date) {
  return date.toISOString().slice(0, 10);
}

export function addDaysUTC(dateStr, days) {
  const d = parseIsoDateUTC(dateStr);
  if (!d) return "";
  d.setUTCDate(d.getUTCDate() + days);
  return formatIsoDateUTC(d);
}

export function diffDaysUTC(laterStr, earlierStr) {
  const a = parseIsoDateUTC(laterStr);
  const b = parseIsoDateUTC(earlierStr);
  if (!a || !b) return null;
  return Math.round((a.getTime() - b.getTime()) / (24 * 60 * 60 * 1000));
}

export function getWeekdayName(dateStr) {
  const d = parseIsoDateUTC(dateStr);
  if (!d) return "";
  return WEEKDAYS[d.getUTCDay()];
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function matchItemToProduct(item, product) {
  if (item.productId && product._id) {
    if (String(item.productId) === String(product._id)) return true;
  }
  if (item.productCode && product.code) {
    if (item.productCode.toUpperCase() === product.code.toUpperCase()) return true;
  }
  if (item.productName && product.name) {
    return item.productName.trim().toLowerCase() === product.name.trim().toLowerCase();
  }
  return false;
}

export function computeEnrichedOrders(orders, gstRate = 0.18, todayStr = getTodayIST()) {
  const taxDivisor = 1 + (Number(gstRate) || 0);

  return orders.map((raw) => {
    const order = raw.toObject ? raw.toObject() : { ...raw };
    const items = Array.isArray(order.items) ? order.items : [];
    const totalUnits = items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    const itemsValue = round2(
      items.reduce(
        (sum, it) => sum + (Number(it.unitPrice) || 0) * (Number(it.qty) || 0),
        0,
      ),
    );
    const discount = Number(order.discount) || 0;
    const shippingCharged = Number(order.shippingCharged) || 0;
    const orderTotal = round2(itemsValue - discount + shippingCharged);
    const productCost = round2(
      items.reduce(
        (sum, it) => sum + (Number(it.unitCost) || 0) * (Number(it.qty) || 0),
        0,
      ),
    );
    const courierCost = Number(order.courierCost) || 0;

    let daysToDeliver = null;
    if (order.deliveredOrReturnedDate) {
      const refDate = order.shipDate || order.orderDate;
      const diff = diffDaysUTC(order.deliveredOrReturnedDate, refDate);
      if (diff !== null) daysToDeliver = Math.max(0, diff);
    }

    const isPending = ["New", "Confirmed", "Shipped"].includes(order.orderStatus);
    let daysOpen = null;
    if (isPending && order.orderDate) {
      const diff = diffDaysUTC(todayStr, order.orderDate);
      if (diff !== null) daysOpen = Math.max(0, diff);
    }
    const isOverdue = isPending && daysOpen !== null && daysOpen >= 5;

    let profit = 0;
    if (order.orderStatus === "Delivered") {
      const exGstRevenue = taxDivisor > 0 ? orderTotal / taxDivisor : orderTotal;
      profit = round2(exGstRevenue - productCost - courierCost);
    } else if (order.orderStatus === "RTO") {
      profit = round2(-courierCost);
    }

    return {
      ...order,
      _id: String(order._id),
      day: getWeekdayName(order.orderDate),
      totalUnits,
      itemsValue,
      orderTotal,
      productCost,
      daysToDeliver,
      daysOpen,
      isOverdue,
      profit,
    };
  });
}

export function computeEnrichedProducts(
  products,
  enrichedOrders,
  stockMovements,
  gstRate = 0.18,
) {
  const taxDivisor = 1 + (Number(gstRate) || 0);

  return products.map((raw) => {
    const p = raw.toObject ? raw.toObject() : { ...raw };

    let stockIn = 0;
    let otherOut = 0;
    for (const mov of stockMovements) {
      if (matchItemToProduct(mov, p)) {
        const q = Number(mov.qty) || 0;
        if (mov.type === "IN") stockIn += q;
        else if (mov.type === "OUT") otherOut += q;
      }
    }

    let sold = 0;
    let booked = 0;
    for (const ord of enrichedOrders) {
      const items = Array.isArray(ord.items) ? ord.items : [];
      const qtyForProduct = items.reduce(
        (sum, it) => (matchItemToProduct(it, p) ? sum + (Number(it.qty) || 0) : sum),
        0,
      );
      if (qtyForProduct === 0) continue;

      if (ord.orderStatus === "Shipped" || ord.orderStatus === "Delivered") {
        sold += qtyForProduct;
      } else if (ord.orderStatus === "New" || ord.orderStatus === "Confirmed") {
        booked += qtyForProduct;
      }
    }

    const openingStock = Number(p.openingStock) || 0;
    const currentStock = openingStock + stockIn - sold - otherOut;
    const availableToSell = currentStock - booked;
    const reorderLevel = Number(p.reorderLevel) || 0;

    let stockStatus = "OK";
    if (currentStock <= 0) {
      stockStatus = "OUT OF STOCK";
    } else if (reorderLevel > 0 && availableToSell <= reorderLevel) {
      stockStatus = "LOW STOCK";
    }

    const costPerUnit = Number(p.costPerUnit) || 0;
    const sellingPrice = Number(p.sellingPrice) || 0;
    const stockValue = round2(currentStock * costPerUnit);
    const exGstPrice = taxDivisor > 0 ? sellingPrice / taxDivisor : sellingPrice;
    const marginPerUnit = round2(exGstPrice - costPerUnit);
    const marginPercent = exGstPrice > 0 ? marginPerUnit / exGstPrice : 0;

    return {
      ...p,
      _id: String(p._id),
      stockIn,
      sold,
      otherOut,
      currentStock,
      booked,
      availableToSell,
      stockStatus,
      stockValue,
      exGstPrice: round2(exGstPrice),
      marginPerUnit,
      marginPercent,
    };
  });
}

export function computeEnrichedStockMovements(stockMovements, todayStr = getTodayIST()) {
  return stockMovements.map((raw) => {
    const mov = raw.toObject ? raw.toObject() : { ...raw };
    const qty = Number(mov.qty) || 0;
    const costPerUnit = Number(mov.costPerUnit) || 0;
    const totalCost =
      mov.totalCost && Number(mov.totalCost) > 0
        ? round2(mov.totalCost)
        : round2(qty * costPerUnit);

    let expiryAlert = "none";
    let daysToExpiry = null;
    if (mov.expiryDate) {
      daysToExpiry = diffDaysUTC(mov.expiryDate, todayStr);
      if (daysToExpiry !== null) {
        if (daysToExpiry < 0) expiryAlert = "expired";
        else if (daysToExpiry <= 90) expiryAlert = "expiring_soon";
      }
    }

    return {
      ...mov,
      _id: String(mov._id),
      totalCost,
      daysToExpiry,
      expiryAlert,
    };
  });
}

export function computeEnrichedCash(transactions, openingCashBalance = 0) {
  const chronological = [...transactions]
    .map((raw) => (raw.toObject ? raw.toObject() : { ...raw }))
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      const seqDiff = (Number(a.sequence) || 0) - (Number(b.sequence) || 0);
      if (seqDiff !== 0) return seqDiff;
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    });

  let running = Number(openingCashBalance) || 0;
  const enrichedChronological = chronological.map((tx) => {
    const amount = Number(tx.amount) || 0;
    const cashIn = tx.type === "IN" ? amount : 0;
    const cashOut = tx.type === "OUT" ? amount : 0;
    running = round2(running + cashIn - cashOut);
    return {
      ...tx,
      _id: String(tx._id),
      cashIn,
      cashOut,
      balance: running,
    };
  });

  return enrichedChronological;
}

export function computeDailyReport({
  startDate = "2026-11-01",
  daysCount = 365,
  enrichedOrders,
  enrichedCash,
  todayStr = getTodayIST(),
}) {
  const ordersByDate = new Map();
  const deliveredByDate = new Map();
  const rtoByDate = new Map();

  for (const ord of enrichedOrders) {
    if (ord.orderDate) {
      const bucket = ordersByDate.get(ord.orderDate) || [];
      bucket.push(ord);
      ordersByDate.set(ord.orderDate, bucket);
    }
    if (ord.orderStatus === "Delivered") {
      const dDate = ord.deliveredOrReturnedDate || ord.orderDate;
      deliveredByDate.set(dDate, (deliveredByDate.get(dDate) || 0) + 1);
    }
    if (ord.orderStatus === "RTO") {
      const rDate = ord.deliveredOrReturnedDate || ord.orderDate;
      rtoByDate.set(rDate, (rtoByDate.get(rDate) || 0) + 1);
    }
  }

  const cashByDate = new Map();
  for (const tx of enrichedCash) {
    const curr = cashByDate.get(tx.date) || { cashIn: 0, cashOut: 0 };
    curr.cashIn = round2(curr.cashIn + tx.cashIn);
    curr.cashOut = round2(curr.cashOut + tx.cashOut);
    cashByDate.set(tx.date, curr);
  }

  const rows = [];
  for (let i = 0; i < daysCount; i += 1) {
    const date = addDaysUTC(startDate, i);
    const dayOrders = ordersByDate.get(date) || [];
    const activeDayOrders = dayOrders.filter((o) => o.orderStatus !== "Cancelled");
    const cancelled = dayOrders.filter((o) => o.orderStatus === "Cancelled").length;
    const orders = activeDayOrders.length;
    const units = activeDayOrders.reduce((s, o) => s + o.totalUnits, 0);
    const orderValue = round2(activeDayOrders.reduce((s, o) => s + o.orderTotal, 0));
    const prepaidOrders = activeDayOrders.filter((o) => o.paymentMode === "Prepaid").length;
    const codOrders = activeDayOrders.filter((o) => o.paymentMode === "COD").length;
    const deliveredThatDay = deliveredByDate.get(date) || 0;
    const rtoThatDay = rtoByDate.get(date) || 0;
    const cash = cashByDate.get(date) || { cashIn: 0, cashOut: 0 };
    const netCash = round2(cash.cashIn - cash.cashOut);

    rows.push({
      date,
      day: getWeekdayName(date),
      orders,
      units,
      orderValue,
      prepaidOrders,
      codOrders,
      deliveredThatDay,
      rtoThatDay,
      cancelled,
      cashIn: cash.cashIn,
      cashOut: cash.cashOut,
      netCash,
      isToday: date === todayStr,
    });
  }

  return rows;
}

export function computeDashboard({
  settings,
  enrichedProducts,
  enrichedOrders,
  enrichedCash,
  todayStr = getTodayIST(),
}) {
  const nonCancelledOrders = enrichedOrders.filter((o) => o.orderStatus !== "Cancelled");

  // Today metrics (Aaj Ka Hisaab)
  const todayActiveOrders = nonCancelledOrders.filter((o) => o.orderDate === todayStr);
  const todayOrders = todayActiveOrders.length;
  const todayOrderValue = round2(todayActiveOrders.reduce((s, o) => s + o.orderTotal, 0));
  const todayDelivered = enrichedOrders.filter(
    (o) =>
      o.orderStatus === "Delivered" &&
      (o.deliveredOrReturnedDate || o.orderDate) === todayStr,
  ).length;
  const todayCashTx = enrichedCash.filter((c) => c.date === todayStr);
  const todayCashIn = round2(todayCashTx.reduce((s, c) => s + c.cashIn, 0));
  const todayCashOut = round2(todayCashTx.reduce((s, c) => s + c.cashOut, 0));

  // Overall Orders
  const totalOrders = nonCancelledOrders.length;
  const orderValueExclCancelled = round2(
    nonCancelledOrders.reduce((s, o) => s + o.orderTotal, 0),
  );
  const deliveredCount = enrichedOrders.filter((o) => o.orderStatus === "Delivered").length;
  const pendingCount = enrichedOrders.filter((o) =>
    ["New", "Confirmed", "Shipped"].includes(o.orderStatus),
  ).length;
  const rtoCount = enrichedOrders.filter((o) => o.orderStatus === "RTO").length;
  const cancelledCount = enrichedOrders.filter((o) => o.orderStatus === "Cancelled").length;
  const closedCount = deliveredCount + rtoCount;
  const rtoPercent = closedCount > 0 ? rtoCount / closedCount : 0;
  const avgOrderValue = totalOrders > 0 ? round2(orderValueExclCancelled / totalOrders) : 0;
  const unitsSold = enrichedOrders
    .filter((o) => o.orderStatus === "Shipped" || o.orderStatus === "Delivered")
    .reduce((s, o) => s + o.totalUnits, 0);
  const totalProfit = round2(enrichedOrders.reduce((s, o) => s + o.profit, 0));
  const codAmountPending = round2(
    enrichedOrders
      .filter(
        (o) =>
          o.paymentMode === "COD" &&
          o.paymentReceived !== "Yes" &&
          !["Cancelled", "RTO"].includes(o.orderStatus),
      )
      .reduce((s, o) => s + o.orderTotal, 0),
  );
  const overdueOrdersCount = enrichedOrders.filter((o) => o.isOverdue).length;

  // Cash & Stock
  const openingCashBalance = Number(settings?.openingCashBalance) || 0;
  const totalCashIn = round2(enrichedCash.reduce((s, c) => s + c.cashIn, 0));
  const totalCashOut = round2(enrichedCash.reduce((s, c) => s + c.cashOut, 0));
  const cashBalance = round2(openingCashBalance + totalCashIn - totalCashOut);
  const stockValueAtCost = round2(
    enrichedProducts.reduce((s, p) => s + Math.max(0, p.stockValue), 0),
  );
  const lowOrOutOfStockCount = enrichedProducts.filter(
    (p) => p.stockStatus === "OUT OF STOCK" || p.stockStatus === "LOW STOCK",
  ).length;

  // Order Status Breakdown
  const orderStatusBreakdown = FIXED_ORDER_STATUSES.map((status) => {
    const matched = enrichedOrders.filter((o) => o.orderStatus === status);
    return {
      status,
      orders: matched.length,
      orderValue: round2(matched.reduce((s, o) => s + o.orderTotal, 0)),
    };
  });

  // Lead Source Breakdown
  const leadSourcesList = Array.from(
    new Set([
      ...(settings?.leadSources || []),
      ...nonCancelledOrders.map((o) => o.leadSource).filter(Boolean),
    ]),
  );
  const leadSourceBreakdown = leadSourcesList.map((source) => {
    const matched = nonCancelledOrders.filter((o) => o.leadSource === source);
    const deliv = matched.filter((o) => o.orderStatus === "Delivered").length;
    const rto = matched.filter((o) => o.orderStatus === "RTO").length;
    const closed = deliv + rto;
    return {
      leadSource: source,
      orders: matched.length,
      orderValue: round2(matched.reduce((s, o) => s + o.orderTotal, 0)),
      delivered: deliv,
      rto,
      rtoPercent: closed > 0 ? rto / closed : 0,
    };
  });

  // Telecaller Performance
  const telecallersList = Array.from(
    new Set([
      ...(settings?.telecallers || []),
      ...nonCancelledOrders.map((o) => o.telecaller).filter(Boolean),
    ]),
  );
  const telecallerBreakdown = telecallersList.map((telecaller) => {
    const matched = nonCancelledOrders.filter((o) => o.telecaller === telecaller);
    return {
      telecaller,
      orders: matched.length,
      orderValue: round2(matched.reduce((s, o) => s + o.orderTotal, 0)),
      delivered: matched.filter((o) => o.orderStatus === "Delivered").length,
    };
  });

  // Category-wise Cash IN/OUT
  const categoriesList = Array.from(
    new Set([
      ...(settings?.cashCategories || []).map((c) => c.name),
      ...enrichedCash.map((c) => c.category).filter(Boolean),
    ]),
  );
  const cashCategoryBreakdown = categoriesList.map((category) => {
    const matched = enrichedCash.filter((c) => c.category === category);
    const cashIn = round2(matched.reduce((s, c) => s + c.cashIn, 0));
    const cashOut = round2(matched.reduce((s, c) => s + c.cashOut, 0));
    return {
      category,
      cashIn,
      cashOut,
      percentOfTotalOut: totalCashOut > 0 ? cashOut / totalCashOut : 0,
    };
  });

  // Month-Wise Summary (12 months from Report Start Date)
  const startStr = settings?.reportStartDate || "2026-11-01";
  const startParsed = parseIsoDateUTC(startStr) || new Date(Date.UTC(2026, 10, 1));
  const startYear = startParsed.getUTCFullYear();
  const startMonth = startParsed.getUTCMonth();

  const monthWiseSummary = [];
  for (let i = 0; i < 12; i += 1) {
    const mDate = new Date(Date.UTC(startYear, startMonth + i, 1));
    const monthKey = mDate.toISOString().slice(0, 7); // YYYY-MM
    const monthLabel = `${monthKey}-01`;

    const mOrders = nonCancelledOrders.filter(
      (o) => o.orderDate && o.orderDate.startsWith(monthKey),
    );
    const mDelivered = enrichedOrders.filter(
      (o) =>
        o.orderStatus === "Delivered" &&
        (o.deliveredOrReturnedDate || o.orderDate || "").startsWith(monthKey),
    ).length;
    const mRto = enrichedOrders.filter(
      (o) =>
        o.orderStatus === "RTO" &&
        (o.deliveredOrReturnedDate || o.orderDate || "").startsWith(monthKey),
    ).length;
    const mClosed = mDelivered + mRto;

    const mCash = enrichedCash.filter((c) => c.date && c.date.startsWith(monthKey));
    const cashIn = round2(mCash.reduce((s, c) => s + c.cashIn, 0));
    const cashOut = round2(mCash.reduce((s, c) => s + c.cashOut, 0));

    monthWiseSummary.push({
      month: monthLabel,
      monthKey,
      orders: mOrders.length,
      units: mOrders.reduce((s, o) => s + o.totalUnits, 0),
      orderValue: round2(mOrders.reduce((s, o) => s + o.orderTotal, 0)),
      delivered: mDelivered,
      rto: mRto,
      rtoPercent: mClosed > 0 ? mRto / mClosed : 0,
      cashIn,
      cashOut,
      netCash: round2(cashIn - cashOut),
    });
  }

  return {
    todayStr,
    today: {
      orders: todayOrders,
      orderValue: todayOrderValue,
      delivered: todayDelivered,
      cashIn: todayCashIn,
      cashOut: todayCashOut,
    },
    overall: {
      totalOrders,
      orderValueExclCancelled,
      delivered: deliveredCount,
      pending: pendingCount,
      rto: rtoCount,
      cancelled: cancelledCount,
      rtoPercent,
      avgOrderValue,
      unitsSold,
      profit: totalProfit,
      codAmountPending,
      overdueOrdersCount,
    },
    cashAndStock: {
      totalCashIn,
      totalCashOut,
      openingCashBalance,
      cashBalance,
      stockValueAtCost,
      lowOrOutOfStockCount,
    },
    orderStatusBreakdown,
    leadSourceBreakdown,
    telecallerBreakdown,
    stockStatusList: enrichedProducts.map((p) => ({
      _id: p._id,
      code: p.code,
      name: p.name,
      currentStock: p.currentStock,
      availableToSell: p.availableToSell,
      stockStatus: p.stockStatus,
      reorderLevel: p.reorderLevel,
    })),
    cashCategoryBreakdown,
    monthWiseSummary,
  };
}
