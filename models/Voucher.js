const mongoose = require("mongoose");

const voucherSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, "Voucher code is required"],
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RegisteredUser",
      required: true,
      index: true,
    },
    userEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    userPhone: {
      type: String,
      required: true,
      trim: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    discountAmount: {
      type: Number,
      default: 5000,
    },
    currency: {
      type: String,
      default: "INR",
    },
    campaign: {
      type: String,
      default: "Diwali 2026",
    },
    isRedeemed: {
      type: Boolean,
      default: false,
    },
    redeemedAt: {
      type: Date,
      default: null,
    },
    redeemedOnPackage: {
      type: String,
      default: null,
    },
    redeemedEnquiryId: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: () => new Date("2026-11-30T23:59:59.999Z"),
    },
  },
  {
    timestamps: true,
    collection: "vouchers", // Dedicated MongoDB collection
  }
);

module.exports =
  mongoose.models.Voucher || mongoose.model("Voucher", voucherSchema, "vouchers");
