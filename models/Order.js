import mongoose from "mongoose";

export const ORDER_STATUSES = [
  "New",
  "Confirmed",
  "Shipped",
  "Delivered",
  "RTO",
  "Cancelled",
];

const orderItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: false,
    },
    productCode: { type: String, trim: true, default: "" },
    productName: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    orderId: { type: Number, required: true, unique: true, index: true },
    orderDate: { type: String, required: true, index: true },
    customerName: { type: String, required: true, trim: true },
    phone: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    city: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    leadSource: { type: String, trim: true, default: "Other" },
    telecaller: { type: String, trim: true, default: "Owner / Direct" },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (val) => Array.isArray(val) && val.length > 0,
        message: "At least one product item is required.",
      },
    },
    discount: { type: Number, min: 0, default: 0 },
    shippingCharged: { type: Number, min: 0, default: 0 },
    paymentMode: { type: String, trim: true, default: "" },
    orderStatus: {
      type: String,
      enum: ORDER_STATUSES,
      default: "New",
      index: true,
    },
    courier: { type: String, trim: true, default: "" },
    awbNumber: { type: String, trim: true, default: "" },
    shipDate: { type: String, trim: true, default: "" },
    deliveredOrReturnedDate: { type: String, trim: true, default: "" },
    paymentReceived: { type: String, trim: true, default: "Pending" },
    courierCost: { type: Number, min: 0, default: 0 },
    notes: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

orderSchema.index({ orderDate: -1, orderId: -1 });

export const Order =
  mongoose.models.Order || mongoose.model("Order", orderSchema);
