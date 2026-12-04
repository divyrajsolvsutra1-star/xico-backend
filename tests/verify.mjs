import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { ensureInitialData } from "../seed/initialData.js";
import { loadAllBusinessData } from "../services/dataLoader.js";

await connectDatabase();
await ensureInitialData();
const data = await loadAllBusinessData("2026-12-02", 365);

assert.equal(data.dashboard.today.orders, 1);
assert.equal(data.dashboard.today.orderValue, 299);
assert.equal(data.dashboard.today.delivered, 0);
assert.equal(data.dashboard.today.cashIn, 350);
assert.equal(data.dashboard.today.cashOut, 7827);

assert.equal(data.dashboard.overall.totalOrders, 1);
assert.equal(data.dashboard.overall.orderValueExclCancelled, 299);
assert.equal(data.dashboard.overall.pending, 1);
assert.equal(data.dashboard.overall.avgOrderValue, 299);

assert.equal(data.dashboard.cashAndStock.totalCashIn, 50350);
assert.equal(data.dashboard.cashAndStock.totalCashOut, 9306);
assert.equal(data.dashboard.cashAndStock.cashBalance, 41044);
assert.equal(data.dashboard.cashAndStock.stockValueAtCost, 20000);
assert.equal(data.dashboard.cashAndStock.lowOrOutOfStockCount, 2);

const p01 = data.products.find((p) => p.code === "P01");
const p02 = data.products.find((p) => p.code === "P02");
const p03 = data.products.find((p) => p.code === "P03");

assert.equal(p01.stockStatus, "OUT OF STOCK");
assert.equal(p01.marginPerUnit, 392.37);
assert.equal(p02.stockStatus, "OUT OF STOCK");
assert.equal(p02.marginPerUnit, 307.63);
assert.equal(p03.currentStock, 100);
assert.equal(p03.booked, 1);
assert.equal(p03.availableToSell, 99);
assert.equal(p03.stockStatus, "OK");
assert.equal(p03.stockValue, 20000);
assert.equal(p03.marginPerUnit, 53.39);

const dec02 = data.dailyReport.find((r) => r.date === "2026-12-02");
assert.equal(dec02.orders, 1);
assert.equal(dec02.units, 1);
assert.equal(dec02.orderValue, 299);
assert.equal(dec02.cashIn, 350);
assert.equal(dec02.cashOut, 7827);
assert.equal(dec02.netCash, -7477);

console.log("ALL XIKO BUSINESS ENGINE ASSERTIONS PASSED!");
await mongoose.disconnect();
