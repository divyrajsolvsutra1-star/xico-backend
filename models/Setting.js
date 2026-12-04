import mongoose from "mongoose";

const cashCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    defaultType: { type: String, enum: ["IN", "OUT"], required: true },
  },
  { _id: false },
);

const stockReasonSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    defaultType: { type: String, enum: ["IN", "OUT"], required: true },
  },
  { _id: false },
);

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    businessName: { type: String, required: true, trim: true, default: "Xiko" },
    tagline: {
      type: String,
      trim: true,
      default: "THE ART OF BEAUTY",
    },
    businessPhone: { type: String, trim: true, default: "" },
    businessEmail: { type: String, trim: true, lowercase: true, default: "" },
    reportStartDate: { type: String, required: true, default: "2026-11-01" },
    gstRate: { type: Number, required: true, min: 0, max: 1, default: 0.18 },
    openingCashBalance: { type: Number, required: true, default: 0 },
    nextOrderId: { type: Number, required: true, default: 101 },
    leadSources: { type: [String], default: [] },
    orderStatuses: {
      type: [String],
      default: ["New", "Confirmed", "Shipped", "Delivered", "RTO", "Cancelled"],
    },
    paymentModes: { type: [String], default: ["COD", "Prepaid"] },
    paymentReceivedOptions: {
      type: [String],
      default: ["Yes", "Pending", "No"],
    },
    telecallers: { type: [String], default: [] },
    couriers: { type: [String], default: [] },
    cashCategories: { type: [cashCategorySchema], default: [] },
    cashModes: { type: [String], default: [] },
    stockReasons: { type: [stockReasonSchema], default: [] },
  },
  { timestamps: true },
);

export const Setting =
  mongoose.models.Setting || mongoose.model("Setting", settingSchema);
