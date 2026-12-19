const mongoose = require("mongoose");
const crypto = require("crypto");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email address is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      required: [true, "Phone number is required"],
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    passwordSalt: {
      type: String,
      required: true,
    },
    memberId: {
      type: String,
      unique: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["traveler", "member", "vip", "admin"],
      default: "traveler",
    },
    preferredDestinations: {
      type: [String],
      default: [],
    },
    travelStyle: {
      type: String,
      default: "Customized Vacation",
    },
    savedWishlist: {
      type: [String],
      default: [],
    },
    authProvider: {
      type: String,
      enum: ["phone_otp", "email_otp", "password"],
      default: "password",
    },
    phoneVerified: {
      type: Boolean,
      default: false,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "registered_users", // Dedicated MongoDB collection for all registered users
  }
);

// Helper methods for password hashing using native crypto
userSchema.statics.hashPassword = function (password, salt) {
  return crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
};

userSchema.methods.verifyPassword = function (password) {
  const hash = crypto.pbkdf2Sync(password, this.passwordSalt, 1000, 64, "sha512").toString("hex");
  return this.passwordHash === hash;
};

// Generate unique member ID before save
userSchema.pre("validate", function (next) {
  if (!this.memberId) {
    const randomDigits = Math.floor(100000 + Math.random() * 900000);
    this.memberId = `SFM-${randomDigits}`;
  }
  next();
});

// Explicitly register with 'registered_users' collection in MongoDB
module.exports =
  mongoose.models.RegisteredUser ||
  mongoose.model("RegisteredUser", userSchema, "registered_users");
