import { CashTransaction } from "../models/CashTransaction.js";
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { Setting } from "../models/Setting.js";

export const DEFAULT_SETTINGS = {
  key: "default",
  businessName: "Xiko",
  tagline: "THE ART OF BEAUTY",
  reportStartDate: "2026-11-01",
  gstRate: 0.18,
  openingCashBalance: 0,
  nextOrderId: 102,
  leadSources: [
    "Website",
    "Lead - Telecalling",
    "Instagram",
    "WhatsApp",
    "Influencer Code",
    "Amazon",
    "Flipkart",
    "Meesho",
    "Other",
  ],
  orderStatuses: [
    "New",
    "Confirmed",
    "Shipped",
    "Delivered",
    "RTO",
    "Cancelled",
  ],
  paymentModes: ["COD", "Prepaid"],
  paymentReceivedOptions: ["Yes", "Pending", "No"],
  telecallers: ["Telecaller 1", "Telecaller 2", "Owner / Direct"],
  couriers: [
    "Shiprocket",
    "Delhivery",
    "DTDC",
    "Blue Dart",
    "India Post",
    "Xpressbees",
    "Other",
  ],
  cashCategories: [
    { name: "Sales - Website / Prepaid", defaultType: "IN" },
    { name: "COD Remittance", defaultType: "IN" },
    { name: "Marketplace Payout", defaultType: "IN" },
    { name: "Investment / Capital", defaultType: "IN" },
    { name: "Loan Received", defaultType: "IN" },
    { name: "Other Income", defaultType: "IN" },
    { name: "Raw Material", defaultType: "OUT" },
    { name: "Packaging & Labels", defaultType: "OUT" },
    { name: "Manufacturing", defaultType: "OUT" },
    { name: "Influencer / Reels", defaultType: "OUT" },
    { name: "Ads (Meta / Google)", defaultType: "OUT" },
    { name: "Salary - Telecaller", defaultType: "OUT" },
    { name: "Courier / Shipping", defaultType: "OUT" },
    { name: "Website & Software", defaultType: "OUT" },
    { name: "Marketplace Fees", defaultType: "OUT" },
    { name: "Rent & Utilities", defaultType: "OUT" },
    { name: "License & Compliance", defaultType: "OUT" },
    { name: "Refund to Customer", defaultType: "OUT" },
    { name: "Loan Repayment", defaultType: "OUT" },
    { name: "Technology", defaultType: "OUT" },
    { name: "Other Expense", defaultType: "OUT" },
  ],
  cashModes: ["UPI", "Bank Transfer", "Cash", "Card", "Cheque"],
  stockReasons: [
    { name: "Production", defaultType: "IN" },
    { name: "Purchase", defaultType: "IN" },
    { name: "RTO - Back in stock", defaultType: "IN" },
    { name: "Damage", defaultType: "OUT" },
    { name: "Sample / Influencer", defaultType: "OUT" },
    { name: "Expired", defaultType: "OUT" },
    { name: "Adjustment", defaultType: "OUT" },
  ],
};

export async function ensureInitialData() {
  let settings = await Setting.findOne({ key: "default" });
  if (!settings) {
    settings = await Setting.create(DEFAULT_SETTINGS);
  }

  const [productCount, orderCount, cashCount] = await Promise.all([
    Product.countDocuments(),
    Order.countDocuments(),
    CashTransaction.countDocuments(),
  ]);

  if (productCount === 0 && orderCount === 0 && cashCount === 0) {
    const products = await Product.insertMany([
      {
        code: "P01",
        name: "Moonstone Under Eye Cream",
        mrp: 799,
        sellingPrice: 699,
        costPerUnit: 200,
        openingStock: 0,
        reorderLevel: 50,
      },
      {
        code: "P02",
        name: "Heel Crack Cream - 699",
        mrp: 699,
        sellingPrice: 599,
        costPerUnit: 200,
        openingStock: 0,
        reorderLevel: 50,
      },
      {
        code: "P03",
        name: "Heel Crack Cream - 299",
        mrp: 699,
        sellingPrice: 299,
        costPerUnit: 200,
        openingStock: 100,
        reorderLevel: 0,
      },
    ]);

    const p03 = products.find((p) => p.code === "P03");

    await Order.create({
      orderId: 101,
      orderDate: "2026-12-02",
      customerName: "Mittalben Pravinbhai Prajapati",
      phone: "9737485728",
      city: "Himatnagar",
      state: "Gujarat",
      leadSource: "Instagram",
      telecaller: "Owner / Direct",
      items: [
        {
          productId: p03._id,
          productCode: p03.code,
          productName: p03.name,
          qty: 1,
          unitPrice: p03.sellingPrice,
          unitCost: p03.costPerUnit,
        },
      ],
      discount: 0,
      shippingCharged: 0,
      paymentMode: "",
      orderStatus: "Confirmed",
      paymentReceived: "Pending",
      courierCost: 0,
      notes: "",
    });

    await CashTransaction.insertMany([
      {
        date: "2026-11-25",
        type: "OUT",
        category: "Website & Software",
        description: "Domain buy karyu - hostinger dixo",
        party: "Hostinger",
        mode: "UPI",
        amount: 588,
        notes: "MANTHAN KOTAK BANK MAATHIN",
        sequence: 1,
      },
      {
        date: "2026-11-26",
        type: "OUT",
        category: "Packaging & Labels",
        description: "Glass planet Private Limited - jar (12 nag)",
        party: "Glass planet",
        mode: "UPI",
        amount: 891,
        notes: "MANTHAN KOTAK BANK MAATHIN",
        sequence: 2,
      },
      {
        date: "2026-11-27",
        type: "IN",
        category: "Investment / Capital",
        description: "Investor capital - Meet Gabani",
        party: "Meet Gabani",
        mode: "Bank Transfer",
        amount: 50000,
        notes: "MANTHAN KOTAK BANK MAATHIN",
        sequence: 3,
      },
      {
        date: "2026-12-02",
        type: "IN",
        category: "Sales - Website / Prepaid",
        description: "मयुर ढाके",
        party: "",
        mode: "UPI",
        amount: 350,
        notes: "",
        sequence: 4,
      },
      {
        date: "2026-12-02",
        type: "OUT",
        category: "License & Compliance",
        description: "chhatraya darshan nareshbhai",
        party: "Gst naa aapiya",
        mode: "UPI",
        amount: 1900,
        notes: "",
        sequence: 5,
      },
      {
        date: "2026-12-02",
        type: "OUT",
        category: "Ads (Meta / Google)",
        description: "facebook",
        party: "",
        mode: "UPI",
        amount: 1000,
        notes: "",
        sequence: 6,
      },
      {
        date: "2026-12-02",
        type: "OUT",
        category: "Packaging & Labels",
        description: "Glass planet Private Limited - jar (140 nag)",
        party: "Glass planet",
        mode: "UPI",
        amount: 4927,
        notes: "",
        sequence: 7,
      },
    ]);

    await Setting.updateOne({ key: "default" }, { $set: { nextOrderId: 102 } });
    console.log("Seeded initial Xiko dataset into MongoDB.");
  }

  return settings;
}
