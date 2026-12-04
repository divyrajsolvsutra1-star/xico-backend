import express from "express";
import mongoose from "mongoose";
import { CashTransaction } from "../models/CashTransaction.js";
import { ORDER_STATUSES, Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { Setting } from "../models/Setting.js";
import { StockMovement } from "../models/StockMovement.js";
import {
  currentUser,
  login,
  logout,
  requireAuth,
} from "../middleware/auth.js";
import { DEFAULT_SETTINGS } from "../seed/initialData.js";
import { getTodayIST } from "../services/businessEngine.js";
import { loadAllBusinessData } from "../services/dataLoader.js";

const router = express.Router();

router.post("/auth/login", login);
router.post("/auth/logout", logout);
router.get("/auth/me", currentUser);
router.use(requireAuth);

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

const PHONE_REGEX = /^\d{10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateContactFields(phoneRaw, emailRaw) {
  const phone = phoneRaw !== undefined ? String(phoneRaw || "").trim() : undefined;
  const email =
    emailRaw !== undefined ? String(emailRaw || "").trim().toLowerCase() : undefined;

  if (phone && !PHONE_REGEX.test(phone)) {
    const err = new Error("Mobile number must be exactly 10 digits.");
    err.status = 400;
    throw err;
  }
  if (email && !EMAIL_REGEX.test(email)) {
    const err = new Error("Please enter a valid email address.");
    err.status = 400;
    throw err;
  }
  return { phone, email };
}

async function resolveOrderItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    const err = new Error("At least one product item is required.");
    err.status = 400;
    throw err;
  }

  const allProducts = await Product.find().lean();
  const byId = new Map(allProducts.map((p) => [String(p._id), p]));
  const byName = new Map(
    allProducts.map((p) => [p.name.trim().toLowerCase(), p]),
  );
  const byCode = new Map(
    allProducts.map((p) => [p.code.trim().toUpperCase(), p]),
  );

  const resolved = [];
  for (const item of rawItems) {
    const qty = Number(item.qty);
    if (!Number.isFinite(qty) || qty < 1) {
      const err = new Error("Item quantity must be at least 1.");
      err.status = 400;
      throw err;
    }

    let product = null;
    if (item.productId && byId.has(String(item.productId))) {
      product = byId.get(String(item.productId));
    } else if (item.productCode && byCode.has(item.productCode.trim().toUpperCase())) {
      product = byCode.get(item.productCode.trim().toUpperCase());
    } else if (item.productName && byName.has(item.productName.trim().toLowerCase())) {
      product = byName.get(item.productName.trim().toLowerCase());
    }

    if (!product) {
      const err = new Error(
        `Product not found: ${item.productName || item.productCode || item.productId}`,
      );
      err.status = 400;
      throw err;
    }

    resolved.push({
      productId: product._id,
      productCode: product.code,
      productName: product.name,
      qty,
      unitPrice:
        item.unitPrice !== undefined && item.unitPrice !== null
          ? Number(item.unitPrice)
          : Number(product.sellingPrice),
      unitCost:
        item.unitCost !== undefined && item.unitCost !== null
          ? Number(item.unitCost)
          : Number(product.costPerUnit),
    });
  }

  return resolved;
}

async function getNextOrderId() {
  const latestOrder = await Order.findOne().sort({ orderId: -1 }).lean();
  const minNext = latestOrder ? latestOrder.orderId + 1 : 101;

  const updated = await Setting.findOneAndUpdate(
    { key: "default" },
    { $inc: { nextOrderId: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  const candidate = (updated?.nextOrderId || 102) - 1;
  if (candidate >= minNext) {
    return candidate;
  }

  await Setting.updateOne(
    { key: "default" },
    { $set: { nextOrderId: minNext + 1 } },
  );
  return minNext;
}

// 1. Bootstrap & Dashboard
router.get(
  "/bootstrap",
  asyncHandler(async (req, res) => {
    const days = Math.min(730, Math.max(30, Number(req.query.days) || 365));
    const data = await loadAllBusinessData(req.query.today, days);
    res.json(data);
  }),
);

router.get(
  "/dashboard",
  asyncHandler(async (req, res) => {
    const data = await loadAllBusinessData(req.query.today);
    res.json({ dashboard: data.dashboard, settings: data.settings });
  }),
);

// 2. Orders CRUD + Quick Payment Action
router.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const data = await loadAllBusinessData(req.query.today);
    res.json({ orders: data.orders });
  }),
);

router.post(
  "/orders",
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    if (!body.customerName || !String(body.customerName).trim()) {
      return res.status(400).json({ error: "Customer name is required." });
    }

    const items = await resolveOrderItems(body.items);
    const { phone = "", email = "" } = validateContactFields(
      body.phone ?? "",
      body.email ?? "",
    );
    const status = ORDER_STATUSES.includes(body.orderStatus)
      ? body.orderStatus
      : "New";
    const orderDate = body.orderDate || getTodayIST();
    const orderId = await getNextOrderId();

    const created = await Order.create({
      orderId,
      orderDate,
      customerName: String(body.customerName).trim(),
      phone,
      email,
      city: String(body.city || "").trim(),
      state: String(body.state || "").trim(),
      leadSource: String(body.leadSource || "Other").trim(),
      telecaller: String(body.telecaller || "Owner / Direct").trim(),
      items,
      discount: Math.max(0, Number(body.discount) || 0),
      shippingCharged: Math.max(0, Number(body.shippingCharged) || 0),
      paymentMode: String(body.paymentMode || "").trim(),
      orderStatus: status,
      courier: String(body.courier || "").trim(),
      awbNumber: String(body.awbNumber || "").trim(),
      shipDate:
        body.shipDate || (status === "Shipped" ? getTodayIST() : ""),
      deliveredOrReturnedDate:
        body.deliveredOrReturnedDate ||
        (status === "Delivered" || status === "RTO" ? getTodayIST() : ""),
      paymentReceived: String(body.paymentReceived || "Pending").trim(),
      courierCost: Math.max(0, Number(body.courierCost) || 0),
      notes: String(body.notes || "").trim(),
    });

    const data = await loadAllBusinessData(req.query.today);
    const order = data.orders.find((o) => o._id === String(created._id));
    res.status(201).json({ order, dashboard: data.dashboard });
  }),
);

router.patch(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid order id." });
    }

    const existing = await Order.findById(id);
    if (!existing) {
      return res.status(404).json({ error: "Order not found." });
    }

    const body = req.body || {};
    const updates = {};

    if (body.orderDate !== undefined) updates.orderDate = String(body.orderDate);
    if (body.customerName !== undefined) {
      const name = String(body.customerName).trim();
      if (!name) return res.status(400).json({ error: "Customer name cannot be empty." });
      updates.customerName = name;
    }
    if (body.phone !== undefined || body.email !== undefined) {
      const { phone, email } = validateContactFields(body.phone, body.email);
      if (phone !== undefined) updates.phone = phone;
      if (email !== undefined) updates.email = email;
    }
    if (body.city !== undefined) updates.city = String(body.city).trim();
    if (body.state !== undefined) updates.state = String(body.state).trim();
    if (body.leadSource !== undefined) updates.leadSource = String(body.leadSource).trim();
    if (body.telecaller !== undefined) updates.telecaller = String(body.telecaller).trim();
    if (body.items !== undefined) updates.items = await resolveOrderItems(body.items);
    if (body.discount !== undefined) updates.discount = Math.max(0, Number(body.discount) || 0);
    if (body.shippingCharged !== undefined) {
      updates.shippingCharged = Math.max(0, Number(body.shippingCharged) || 0);
    }
    if (body.paymentMode !== undefined) updates.paymentMode = String(body.paymentMode).trim();
    if (body.courier !== undefined) updates.courier = String(body.courier).trim();
    if (body.awbNumber !== undefined) updates.awbNumber = String(body.awbNumber).trim();
    if (body.shipDate !== undefined) updates.shipDate = String(body.shipDate).trim();
    if (body.deliveredOrReturnedDate !== undefined) {
      updates.deliveredOrReturnedDate = String(body.deliveredOrReturnedDate).trim();
    }
    if (body.paymentReceived !== undefined) {
      updates.paymentReceived = String(body.paymentReceived).trim();
    }
    if (body.courierCost !== undefined) {
      updates.courierCost = Math.max(0, Number(body.courierCost) || 0);
    }
    if (body.notes !== undefined) updates.notes = String(body.notes).trim();

    if (body.orderStatus !== undefined) {
      if (!ORDER_STATUSES.includes(body.orderStatus)) {
        return res.status(400).json({ error: "Invalid order status." });
      }
      updates.orderStatus = body.orderStatus;
      const today = getTodayIST();
      if (
        body.orderStatus === "Shipped" &&
        !updates.shipDate &&
        !existing.shipDate
      ) {
        updates.shipDate = today;
      }
      if (
        (body.orderStatus === "Delivered" || body.orderStatus === "RTO") &&
        !updates.deliveredOrReturnedDate &&
        !existing.deliveredOrReturnedDate
      ) {
        updates.deliveredOrReturnedDate = today;
      }
    }

    await Order.findByIdAndUpdate(id, { $set: updates }, { runValidators: true });
    const data = await loadAllBusinessData(req.query.today);
    const order = data.orders.find((o) => o._id === id);
    res.json({ order, dashboard: data.dashboard });
  }),
);

router.post(
  "/orders/:id/payment-received",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid order id." });
    }

    const existing = await Order.findById(id);
    if (!existing) {
      return res.status(404).json({ error: "Order not found." });
    }

    const { recordCash = true, mode = "Bank Transfer", date, category } = req.body || {};

    existing.paymentReceived = "Yes";
    await existing.save();

    if (recordCash) {
      const preData = await loadAllBusinessData(req.query.today);
      const enriched = preData.orders.find((o) => o._id === id);
      const amount = enriched ? enriched.orderTotal : 0;
      if (amount > 0) {
        const lastCash = await CashTransaction.findOne()
          .sort({ sequence: -1 })
          .lean();
        await CashTransaction.create({
          date: date || getTodayIST(),
          type: "IN",
          category:
            category ||
            (existing.paymentMode === "COD"
              ? "COD Remittance"
              : "Sales - Website / Prepaid"),
          description: `Order #${existing.orderId} - ${existing.customerName}`,
          party: existing.courier || existing.customerName,
          mode,
          referenceNo: String(existing.orderId),
          amount,
          notes: "Auto-logged from Order Payment Received",
          sequence: (lastCash?.sequence || 0) + 1,
        });
      }
    }

    const data = await loadAllBusinessData(req.query.today);
    const order = data.orders.find((o) => o._id === id);
    res.json({ order, dashboard: data.dashboard });
  }),
);

router.delete(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid order id." });
    }
    const deleted = await Order.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Order not found." });
    }
    res.json({ ok: true, id });
  }),
);

// 3. Products CRUD
router.get(
  "/products",
  asyncHandler(async (req, res) => {
    const data = await loadAllBusinessData(req.query.today);
    res.json({ products: data.products });
  }),
);

router.post(
  "/products",
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const name = String(body.name || "").trim();
    if (!name) {
      return res.status(400).json({ error: "Product name is required." });
    }

    let code = String(body.code || "").trim().toUpperCase();
    if (!code) {
      const existingProducts = await Product.find().lean();
      const maxNum = existingProducts.reduce((max, p) => {
        const m = /^P(\d+)$/i.exec(p.code || "");
        return m ? Math.max(max, Number(m[1])) : max;
      }, 0);
      code = `P${String(maxNum + 1).padStart(2, "0")}`;
    }

    const created = await Product.create({
      code,
      name,
      mrp: Math.max(0, Number(body.mrp) || 0),
      sellingPrice: Math.max(0, Number(body.sellingPrice) || 0),
      costPerUnit: Math.max(0, Number(body.costPerUnit) || 0),
      openingStock: Math.max(0, Number(body.openingStock) || 0),
      reorderLevel: Math.max(0, Number(body.reorderLevel) || 0),
    });

    const data = await loadAllBusinessData(req.query.today);
    const product = data.products.find((p) => p._id === String(created._id));
    res.status(201).json({ product });
  }),
);

router.patch(
  "/products/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid product id." });
    }
    const existing = await Product.findById(id);
    if (!existing) {
      return res.status(404).json({ error: "Product not found." });
    }

    const body = req.body || {};
    const updates = {};
    if (body.code !== undefined) updates.code = String(body.code).trim().toUpperCase();
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) return res.status(400).json({ error: "Product name cannot be empty." });
      updates.name = name;
    }
    if (body.mrp !== undefined) updates.mrp = Math.max(0, Number(body.mrp) || 0);
    if (body.sellingPrice !== undefined) {
      updates.sellingPrice = Math.max(0, Number(body.sellingPrice) || 0);
    }
    if (body.costPerUnit !== undefined) {
      updates.costPerUnit = Math.max(0, Number(body.costPerUnit) || 0);
    }
    if (body.openingStock !== undefined) {
      updates.openingStock = Math.max(0, Number(body.openingStock) || 0);
    }
    if (body.reorderLevel !== undefined) {
      updates.reorderLevel = Math.max(0, Number(body.reorderLevel) || 0);
    }

    const updated = await Product.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true },
    );

    if (updates.name || updates.code) {
      await Promise.all([
        StockMovement.updateMany(
          { productId: updated._id },
          { $set: { productName: updated.name, productCode: updated.code } },
        ),
        Order.updateMany(
          { "items.productId": updated._id },
          {
            $set: {
              "items.$[el].productName": updated.name,
              "items.$[el].productCode": updated.code,
            },
          },
          { arrayFilters: [{ "el.productId": updated._id }] },
        ),
      ]);
    }

    const data = await loadAllBusinessData(req.query.today);
    const product = data.products.find((p) => p._id === id);
    res.json({ product });
  }),
);

router.delete(
  "/products/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid product id." });
    }
    const [orderUsage, stockUsage] = await Promise.all([
      Order.countDocuments({ "items.productId": id }),
      StockMovement.countDocuments({ productId: id }),
    ]);
    if (orderUsage > 0 || stockUsage > 0) {
      return res.status(409).json({
        error:
          "Cannot delete product used in existing orders or stock movements.",
      });
    }
    const deleted = await Product.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Product not found." });
    }
    res.json({ ok: true, id });
  }),
);

// 4. Stock Movements (Stock In-Out Register)
router.get(
  "/stock-movements",
  asyncHandler(async (req, res) => {
    const data = await loadAllBusinessData(req.query.today);
    res.json({ stockMovements: data.stockMovements });
  }),
);

router.post(
  "/stock-movements",
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const product = body.productId
      ? await Product.findById(body.productId).lean()
      : await Product.findOne({ name: body.productName }).lean();

    if (!product) {
      return res.status(400).json({ error: "Valid product is required." });
    }

    const qty = Number(body.qty);
    if (!Number.isFinite(qty) || qty < 1) {
      return res.status(400).json({ error: "Quantity must be at least 1." });
    }

    const type = body.type === "OUT" ? "OUT" : "IN";
    const costPerUnit =
      body.costPerUnit !== undefined && body.costPerUnit !== ""
        ? Math.max(0, Number(body.costPerUnit) || 0)
        : Number(product.costPerUnit);
    const totalCost =
      body.totalCost !== undefined && Number(body.totalCost) > 0
        ? Number(body.totalCost)
        : Math.round(qty * costPerUnit * 100) / 100;

    const created = await StockMovement.create({
      date: body.date || getTodayIST(),
      type,
      reason: String(body.reason || (type === "IN" ? "Production" : "Damage")).trim(),
      productId: product._id,
      productCode: product.code,
      productName: product.name,
      qty,
      batchNo: String(body.batchNo || "").trim(),
      mfgDate: String(body.mfgDate || "").trim(),
      expiryDate: String(body.expiryDate || "").trim(),
      costPerUnit,
      totalCost,
      supplierOrParty: String(body.supplierOrParty || "").trim(),
      notes: String(body.notes || "").trim(),
    });

    const data = await loadAllBusinessData(req.query.today);
    const movement = data.stockMovements.find((m) => m._id === String(created._id));
    res.status(201).json({ movement });
  }),
);

router.patch(
  "/stock-movements/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid stock movement id." });
    }

    const existing = await StockMovement.findById(id);
    if (!existing) {
      return res.status(404).json({ error: "Stock movement not found." });
    }

    const body = req.body || {};
    const updates = {};

    if (body.productId !== undefined || body.productName !== undefined) {
      const product = body.productId
        ? await Product.findById(body.productId).lean()
        : await Product.findOne({ name: body.productName }).lean();
      if (!product) {
        return res.status(400).json({ error: "Valid product is required." });
      }
      updates.productId = product._id;
      updates.productCode = product.code;
      updates.productName = product.name;
    }

    if (body.date !== undefined) updates.date = String(body.date);
    if (body.type !== undefined) updates.type = body.type === "OUT" ? "OUT" : "IN";
    if (body.reason !== undefined) updates.reason = String(body.reason).trim();
    if (body.qty !== undefined) updates.qty = Math.max(1, Number(body.qty) || 1);
    if (body.batchNo !== undefined) updates.batchNo = String(body.batchNo).trim();
    if (body.mfgDate !== undefined) updates.mfgDate = String(body.mfgDate).trim();
    if (body.expiryDate !== undefined) updates.expiryDate = String(body.expiryDate).trim();
    if (body.costPerUnit !== undefined) {
      updates.costPerUnit = Math.max(0, Number(body.costPerUnit) || 0);
    }
    if (body.supplierOrParty !== undefined) {
      updates.supplierOrParty = String(body.supplierOrParty).trim();
    }
    if (body.notes !== undefined) updates.notes = String(body.notes).trim();

    const nextQty = updates.qty ?? existing.qty;
    const nextCost = updates.costPerUnit ?? existing.costPerUnit;
    updates.totalCost =
      body.totalCost !== undefined && Number(body.totalCost) > 0
        ? Number(body.totalCost)
        : Math.round(nextQty * nextCost * 100) / 100;

    await StockMovement.findByIdAndUpdate(id, { $set: updates }, { runValidators: true });
    const data = await loadAllBusinessData(req.query.today);
    const movement = data.stockMovements.find((m) => m._id === id);
    res.json({ movement });
  }),
);

router.delete(
  "/stock-movements/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid stock movement id." });
    }
    const deleted = await StockMovement.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Stock movement not found." });
    }
    res.json({ ok: true, id });
  }),
);

// 5. Cash In-Out Register
router.get(
  "/cash",
  asyncHandler(async (req, res) => {
    const data = await loadAllBusinessData(req.query.today);
    res.json({ cashTransactions: data.cashTransactions });
  }),
);

router.post(
  "/cash",
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "Amount must be greater than 0." });
    }
    if (!body.category || !String(body.category).trim()) {
      return res.status(400).json({ error: "Category is required." });
    }

    const lastCash = await CashTransaction.findOne().sort({ sequence: -1 }).lean();
    const created = await CashTransaction.create({
      date: body.date || getTodayIST(),
      type: body.type === "IN" ? "IN" : "OUT",
      category: String(body.category).trim(),
      description: String(body.description || "").trim(),
      party: String(body.party || "").trim(),
      mode: String(body.mode || "UPI").trim(),
      referenceNo: String(body.referenceNo || "").trim(),
      amount,
      notes: String(body.notes || "").trim(),
      sequence: (lastCash?.sequence || 0) + 1,
    });

    const data = await loadAllBusinessData(req.query.today);
    const transaction = data.cashTransactions.find(
      (c) => c._id === String(created._id),
    );
    res.status(201).json({ transaction });
  }),
);

router.patch(
  "/cash/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid transaction id." });
    }

    const existing = await CashTransaction.findById(id);
    if (!existing) {
      return res.status(404).json({ error: "Cash transaction not found." });
    }

    const body = req.body || {};
    const updates = {};
    if (body.date !== undefined) updates.date = String(body.date);
    if (body.type !== undefined) updates.type = body.type === "IN" ? "IN" : "OUT";
    if (body.category !== undefined) updates.category = String(body.category).trim();
    if (body.description !== undefined) updates.description = String(body.description).trim();
    if (body.party !== undefined) updates.party = String(body.party).trim();
    if (body.mode !== undefined) updates.mode = String(body.mode).trim();
    if (body.referenceNo !== undefined) updates.referenceNo = String(body.referenceNo).trim();
    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: "Amount must be greater than 0." });
      }
      updates.amount = amount;
    }
    if (body.notes !== undefined) updates.notes = String(body.notes).trim();

    await CashTransaction.findByIdAndUpdate(id, { $set: updates }, { runValidators: true });
    const data = await loadAllBusinessData(req.query.today);
    const transaction = data.cashTransactions.find((c) => c._id === id);
    res.json({ transaction });
  }),
);

router.delete(
  "/cash/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid transaction id." });
    }
    const deleted = await CashTransaction.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: "Cash transaction not found." });
    }
    res.json({ ok: true, id });
  }),
);

// 6. Reports
router.get(
  "/reports/daily",
  asyncHandler(async (req, res) => {
    const days = Math.min(730, Math.max(30, Number(req.query.days) || 365));
    const data = await loadAllBusinessData(req.query.today, days);
    res.json({
      dailyReport: data.dailyReport,
      monthWiseSummary: data.dashboard.monthWiseSummary,
    });
  }),
);

// 7. Settings
router.get(
  "/settings",
  asyncHandler(async (_req, res) => {
    const settings =
      (await Setting.findOne({ key: "default" }).lean()) || DEFAULT_SETTINGS;
    res.json({ settings });
  }),
);

router.put(
  "/settings",
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const updates = {};

    if (body.businessName !== undefined) {
      updates.businessName = String(body.businessName).trim() || "Xiko";
    }
    if (body.tagline !== undefined) updates.tagline = String(body.tagline).trim();
    if (body.businessPhone !== undefined || body.businessEmail !== undefined) {
      const { phone, email } = validateContactFields(
        body.businessPhone,
        body.businessEmail,
      );
      if (phone !== undefined) updates.businessPhone = phone;
      if (email !== undefined) updates.businessEmail = email;
    }
    if (
      body.reportStartDate !== undefined &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.reportStartDate)
    ) {
      updates.reportStartDate = body.reportStartDate;
    }
    if (body.gstRate !== undefined) {
      const gst = Number(body.gstRate);
      if (Number.isFinite(gst) && gst >= 0 && gst <= 1) updates.gstRate = gst;
    }
    if (body.openingCashBalance !== undefined) {
      const bal = Number(body.openingCashBalance);
      if (Number.isFinite(bal)) updates.openingCashBalance = bal;
    }

    const stringArrayFields = [
      "leadSources",
      "paymentModes",
      "paymentReceivedOptions",
      "telecallers",
      "couriers",
      "cashModes",
    ];
    for (const field of stringArrayFields) {
      if (Array.isArray(body[field])) {
        updates[field] = Array.from(
          new Set(body[field].map((v) => String(v).trim()).filter(Boolean)),
        );
      }
    }

    if (Array.isArray(body.cashCategories)) {
      updates.cashCategories = body.cashCategories
        .filter((c) => c && c.name && String(c.name).trim())
        .map((c) => ({
          name: String(c.name).trim(),
          defaultType: c.defaultType === "IN" ? "IN" : "OUT",
        }));
    }

    if (Array.isArray(body.stockReasons)) {
      updates.stockReasons = body.stockReasons
        .filter((r) => r && r.name && String(r.name).trim())
        .map((r) => ({
          name: String(r.name).trim(),
          defaultType: r.defaultType === "IN" ? "IN" : "OUT",
        }));
    }

    // Order statuses remain fixed for formula integrity
    updates.orderStatuses = ORDER_STATUSES;

    const settings = await Setting.findOneAndUpdate(
      { key: "default" },
      { $set: updates },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();

    res.json({ settings });
  }),
);

export default router;
