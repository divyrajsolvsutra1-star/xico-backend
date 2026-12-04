import { CashTransaction } from "../models/CashTransaction.js";
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { Setting } from "../models/Setting.js";
import { StockMovement } from "../models/StockMovement.js";
import { DEFAULT_SETTINGS } from "../seed/initialData.js";
import {
  computeDailyReport,
  computeDashboard,
  computeEnrichedCash,
  computeEnrichedOrders,
  computeEnrichedProducts,
  computeEnrichedStockMovements,
  getTodayIST,
} from "./businessEngine.js";

export async function loadAllBusinessData(todayParam, daysCount = 365) {
  const todayStr =
    todayParam && /^\d{4}-\d{2}-\d{2}$/.test(todayParam)
      ? todayParam
      : getTodayIST();

  const [rawSettings, rawProducts, rawOrders, rawMovements, rawCash] =
    await Promise.all([
      Setting.findOne({ key: "default" }).lean(),
      Product.find().sort({ code: 1 }).lean(),
      Order.find().sort({ orderId: -1 }).lean(),
      StockMovement.find().sort({ date: -1, createdAt: -1 }).lean(),
      CashTransaction.find().sort({ date: 1, sequence: 1, createdAt: 1 }).lean(),
    ]);

  const settings = rawSettings || { ...DEFAULT_SETTINGS };
  const gstRate = Number(settings.gstRate ?? 0.18);
  const openingCashBalance = Number(settings.openingCashBalance ?? 0);

  const enrichedOrders = computeEnrichedOrders(rawOrders, gstRate, todayStr);
  const enrichedProducts = computeEnrichedProducts(
    rawProducts,
    enrichedOrders,
    rawMovements,
    gstRate,
  );
  const enrichedMovements = computeEnrichedStockMovements(rawMovements, todayStr);
  const enrichedCashChrono = computeEnrichedCash(rawCash, openingCashBalance);
  const enrichedCashDesc = [...enrichedCashChrono].reverse();

  const dashboard = computeDashboard({
    settings,
    enrichedProducts,
    enrichedOrders,
    enrichedCash: enrichedCashChrono,
    todayStr,
  });

  const dailyReport = computeDailyReport({
    startDate: settings.reportStartDate || "2026-11-01",
    daysCount,
    enrichedOrders,
    enrichedCash: enrichedCashChrono,
    todayStr,
  });

  return {
    settings: {
      ...settings,
      _id: settings._id ? String(settings._id) : undefined,
    },
    products: enrichedProducts,
    orders: enrichedOrders,
    stockMovements: enrichedMovements,
    cashTransactions: enrichedCashDesc,
    dashboard,
    dailyReport,
  };
}
