import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import app from "../app.js";
import { connectDatabase } from "../config/db.js";
import { User } from "../models/User.js";
import { ensureInitialData } from "../seed/initialData.js";
import { hashPassword } from "../services/passwords.js";

await connectDatabase();
await ensureInitialData();

const server = app.listen(0);
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;
let sessionCookie = "";
let testUserEmail = "";

async function api(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  return { status: res.status, data, setCookie: res.headers.get("set-cookie") };
}

try {
  testUserEmail = `api-test-${randomBytes(8).toString("hex")}@example.com`;
  const testPassword = randomBytes(24).toString("hex");
  await User.create({
    email: testUserEmail,
    ...(await hashPassword(testPassword)),
  });

  const auth = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: testUserEmail,
      password: testPassword,
    }),
  });
  assert.equal(auth.status, 200);
  assert.ok(auth.setCookie);
  sessionCookie = auth.setCookie.split(";")[0];

  // 1. Health & Bootstrap
  const health = await api("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.status, "ok");

  const boot = await api("/api/bootstrap?today=2026-12-02");
  assert.equal(boot.status, 200);
  assert.equal(boot.data.dashboard.cashAndStock.cashBalance, 41044);

  // 2. Product create -> update -> delete
  const pCreate = await api("/api/products", {
    method: "POST",
    body: JSON.stringify({
      name: "Test Vitamin C Serum",
      mrp: 999,
      sellingPrice: 799,
      costPerUnit: 180,
      openingStock: 25,
      reorderLevel: 10,
    }),
  });
  assert.equal(pCreate.status, 201);
  const testProdId = pCreate.data.product._id;
  assert.equal(pCreate.data.product.currentStock, 25);

  // 3. Stock Movement IN -> check live stock -> delete
  const mCreate = await api("/api/stock-movements", {
    method: "POST",
    body: JSON.stringify({
      date: "2026-12-03",
      type: "IN",
      reason: "Production",
      productId: testProdId,
      qty: 15,
      batchNo: "B-TEST",
    }),
  });
  assert.equal(mCreate.status, 201);
  const movId = mCreate.data.movement._id;

  const pList = await api("/api/products");
  const updatedProd = pList.data.products.find((p) => p._id === testProdId);
  assert.equal(updatedProd.currentStock, 40);

  // 4. Order create -> move to Delivered -> check profit -> delete
  const oCreate = await api("/api/orders?today=2026-12-03", {
    method: "POST",
    body: JSON.stringify({
      orderDate: "2026-12-03",
      customerName: "Test Customer",
      phone: "9999988888",
      city: "Ahmedabad",
      state: "Gujarat",
      leadSource: "Website",
      telecaller: "Telecaller 1",
      items: [{ productId: testProdId, qty: 2 }],
      discount: 98,
      paymentMode: "Prepaid",
      orderStatus: "Delivered",
      courier: "Shiprocket",
      courierCost: 60,
      paymentReceived: "Yes",
    }),
  });
  assert.equal(oCreate.status, 201);
  const testOrderId = oCreate.data.order._id;
  // Items: 2 * 799 = 1598 - 98 = 1500. Ex-GST (1.18) = 1271.186. Cost: 2*180=360. Courier=60. Profit = 851.19
  assert.equal(oCreate.data.order.orderTotal, 1500);
  assert.equal(oCreate.data.order.profit, 851.19);

  // 4b. Phone & Email validation rejection
  const badPhone = await api("/api/orders", {
    method: "POST",
    body: JSON.stringify({
      customerName: "Bad Phone",
      phone: "12345",
      items: [{ productId: testProdId, qty: 1 }],
    }),
  });
  assert.equal(badPhone.status, 400);

  const badEmail = await api("/api/orders", {
    method: "POST",
    body: JSON.stringify({
      customerName: "Bad Email",
      phone: "9876543210",
      email: "not-an-email",
      items: [{ productId: testProdId, qty: 1 }],
    }),
  });
  assert.equal(badEmail.status, 400);

  // 5. Cash IN create -> delete
  const cCreate = await api("/api/cash", {
    method: "POST",
    body: JSON.stringify({
      date: "2026-12-03",
      type: "IN",
      category: "Sales - Website / Prepaid",
      description: "Test order cash",
      mode: "UPI",
      amount: 1500,
    }),
  });
  assert.equal(cCreate.status, 201);
  const cashId = cCreate.data.transaction._id;
  assert.equal(cCreate.data.transaction.balance, 42544);

  // Cleanup test records cleanly
  await api(`/api/cash/${cashId}`, { method: "DELETE" });
  await api(`/api/orders/${testOrderId}`, { method: "DELETE" });
  await api(`/api/stock-movements/${movId}`, { method: "DELETE" });
  await api(`/api/products/${testProdId}`, { method: "DELETE" });

  // Reset nextOrderId back to 102 after test order
  const { Setting } = await import("../models/Setting.js");
  await Setting.updateOne({ key: "default" }, { $set: { nextOrderId: 102 } });

  console.log("ALL XIKO HTTP API CRUD TESTS PASSED!");
} finally {
  if (testUserEmail) await User.deleteOne({ email: testUserEmail });
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  await mongoose.disconnect();
}
