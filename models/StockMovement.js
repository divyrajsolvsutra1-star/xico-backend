import mongoose from "mongoose";

const stockMovementSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, index: true },
    type: { type: String, enum: ["IN", "OUT"], required: true, index: true },
    reason: { type: String, required: true, trim: true },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: false,
    },
    productCode: { type: String, trim: true, default: "" },
    productName: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 1 },
    batchNo: { type: String, trim: true, default: "" },
    mfgDate: { type: String, trim: true, default: "" },
    expiryDate: { type: String, trim: true, default: "" },
    costPerUnit: { type: Number, min: 0, default: 0 },
    totalCost: { type: Number, min: 0, default: 0 },
    supplierOrParty: { type: String, trim: true, default: "" },
    notes: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

stockMovementSchema.index({ date: -1, createdAt: -1 });

export const StockMovement =
  mongoose.models.StockMovement ||
  mongoose.model("StockMovement", stockMovementSchema);
