import mongoose from "mongoose";

const cashTransactionSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, index: true },
    type: { type: String, enum: ["IN", "OUT"], required: true, index: true },
    category: { type: String, required: true, trim: true, index: true },
    description: { type: String, trim: true, default: "" },
    party: { type: String, trim: true, default: "" },
    mode: { type: String, trim: true, default: "UPI" },
    referenceNo: { type: String, trim: true, default: "" },
    amount: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true, default: "" },
    sequence: { type: Number, default: 0 },
  },
  { timestamps: true },
);

cashTransactionSchema.index({ date: 1, sequence: 1, createdAt: 1 });

export const CashTransaction =
  mongoose.models.CashTransaction ||
  mongoose.model("CashTransaction", cashTransactionSchema);
