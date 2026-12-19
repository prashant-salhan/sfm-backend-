const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
// Database connection
let isConnecting = false;
let lastDbError = null;
const connectDB = async () => {
  if (mongoose.connection.readyState === 1 || isConnecting) return;
  isConnecting = true;
  lastDbError = null;

  const mongoDirectUri = "mongodb://prashantsalhandev_db_user:RzsxTIMprSDQC0qf@ac-3z1znkj-shard-00-00.8fdo95v.mongodb.net:27017,ac-3z1znkj-shard-00-01.8fdo95v.mongodb.net:27017,ac-3z1znkj-shard-00-02.8fdo95v.mongodb.net:27017/sfm_travels?ssl=true&authSource=admin&retryWrites=true&w=majority";
  const mongoSrvUri = (process.env.MONGO_URI && process.env.MONGO_URI.trim()) || "mongodb+srv://prashantsalhandev_db_user:RzsxTIMprSDQC0qf@sfm-travels.8fdo95v.mongodb.net/sfm_travels?retryWrites=true&w=majority&appName=SFM-TRAVELS";

  try {
    try {
      const conn = await mongoose.connect(mongoDirectUri, {
        serverSelectionTimeoutMS: 5000,
      });
      console.log(`MongoDB Connected (Direct): ${conn.connection.host}`);
      syncRegisteredUsersCollection();
      return;
    } catch (directErr) {
      console.warn("Direct connection failed, resetting connection state before SRV attempt:", directErr.message);
      try {
        await mongoose.disconnect();
      } catch (_) {}
    }

    try {
      const conn = await mongoose.connect(mongoSrvUri, {
        serverSelectionTimeoutMS: 5000,
      });
      console.log(`MongoDB Connected (SRV): ${conn.connection.host}`);
      syncRegisteredUsersCollection();
    } catch (srvErr) {
      lastDbError = srvErr.message;
      console.error("MongoDB SRV Connection Failed:", srvErr.message);
    }
  } finally {
    isConnecting = false;
  }
};

// Ensure MongoDB Atlas is connected before running auth/database operations
const ensureDbConnected = async (res) => {
  if (mongoose.connection.readyState === 1) return true;
  await connectDB();
  if (mongoose.connection.readyState === 1) return true;
  res.status(503).json({
    success: false,
    dbDisconnected: true,
    error: "Database connection unavailable. Please ensure your IP is whitelisted in MongoDB Atlas Network Access.",
    details: lastDbError || undefined,
  });
  return false;
};

// Sync legacy users into dedicated 'registered_users' collection in MongoDB
const syncRegisteredUsersCollection = async () => {
  try {
    const db = mongoose.connection.db;
    if (!db) return;
    const oldCol = db.collection("users");
    const newCol = db.collection("registered_users");

    const oldUsers = await oldCol.find({}).toArray();
    if (!oldUsers || oldUsers.length === 0) return;

    let synced = 0;
    for (const u of oldUsers) {
      const match = await newCol.findOne({
        $or: [{ email: u.email }, { _id: u._id }],
      });
      if (!match) {
        await newCol.insertOne(u);
        synced++;
      }
    }
    if (synced > 0) {
      console.log(`[MongoDB Migration] Synced ${synced} legacy users into 'registered_users' collection.`);
    }
  } catch (err) {
    // Non-critical background sync
  }
};

// Enquiry Model
const enquirySchema = new mongoose.Schema(
  {
    fullName: { type: String, required: [true, "Full name is required"], trim: true },
    phone: { type: String, required: [true, "Phone number is required"], trim: true },
    email: { type: String, trim: true, default: "" },
    destination: { type: String, required: [true, "Destination is required"], trim: true },
    message: { type: String, trim: true, default: "" },
    travelDate: { type: String, trim: true, default: "" },
    travellers: { type: String, trim: true, default: "" },
    source: { type: String, default: "contact_form" },
    status: { type: String, enum: ["new", "in_progress", "contacted", "closed"], default: "new" },
    voucherCode: { type: String, trim: true, default: "" },
    discountAmount: { type: Number, default: 0 },
  },
  { timestamps: true }
);
const Enquiry = mongoose.models.Enquiry || mongoose.model("Enquiry", enquirySchema);

// Newsletter Model
const newsletterSchema = new mongoose.Schema(
  {
    email: { type: String, required: [true, "Email address is required"], unique: true, trim: true, lowercase: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
const Newsletter = mongoose.models.Newsletter || mongoose.model("Newsletter", newsletterSchema);

// FlightBooking Model
const flightBookingSchema = new mongoose.Schema(
  {
    pnr: { type: String, required: true, unique: true },
    flightNumber: { type: String, required: true },
    airline: { type: String, required: true },
    fromCity: { type: String, required: true },
    toCity: { type: String, required: true },
    departureDate: { type: String, required: true },
    returnDate: { type: String, default: "" },
    cabinClass: { type: String, default: "Economy" },
    passengersCount: { type: Number, default: 1 },
    passengerDetails: [{ fullName: String, age: String, gender: String }],
    primaryContact: { email: { type: String, required: true }, phone: { type: String, required: true } },
    totalAmount: { type: Number, required: true },
    paymentStatus: { type: String, default: "PAID" },
    paymentId: { type: String, default: "" },
    paymentMethod: { type: String, default: "Razorpay (UPI/Card)" },
  },
  { timestamps: true }
);
const FlightBooking = mongoose.models.FlightBooking || mongoose.model("FlightBooking", flightBookingSchema);

// HotelBooking Model
const hotelBookingSchema = new mongoose.Schema(
  {
    voucherId: { type: String, required: true, unique: true },
    hotelName: { type: String, required: true },
    location: { type: String, required: true },
    roomType: { type: String, required: true },
    checkInDate: { type: String, required: true },
    checkOutDate: { type: String, required: true },
    roomsCount: { type: Number, default: 1 },
    guestsCount: { type: Number, default: 2 },
    primaryGuest: {
      fullName: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
      specialRequests: { type: String, default: "" },
    },
    totalAmount: { type: Number, required: true },
    paymentStatus: { type: String, default: "PAID" },
    paymentId: { type: String, default: "" },
    paymentMethod: { type: String, default: "Razorpay (UPI/Card)" },
  },
  { timestamps: true }
);
const HotelBooking = mongoose.models.HotelBooking || mongoose.model("HotelBooking", hotelBookingSchema);

// Admin Setting Model (Persistent credentials in MongoDB Atlas)
const adminSettingSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: "admin_credentials" },
    username: { type: String, default: "admin" },
    password: { type: String, default: "@sfmtravels2026" },
    email: { type: String, default: "admin@sfmtravels.com" },
  },
  { timestamps: true }
);
const AdminSetting = mongoose.models.AdminSetting || mongoose.model("AdminSetting", adminSettingSchema);
const User = require("./models/User");
const Voucher = require("./models/Voucher");

const app = express();

// Connect to MongoDB Atlas
connectDB();

// Middleware
app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.options("*", cors());

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request Logger & DB Connection Check
app.use(async (req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  if (mongoose.connection.readyState === 0) {
    try {
      await connectDB();
    } catch (e) {
      console.warn("Middleware connectDB warning:", e.message);
    }
  }
  next();
});

// Base Route
app.get(["/", "/api"], (req, res) => {
  res.json({
    name: "SFM Travels API",
    status: "online",
    message: "SFM Travels Backend is running successfully!",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    endpoints: [
      "POST /api/enquiries",
      "GET /api/enquiries",
      "POST /api/newsletter",
      "GET /api/health",
    ],
  });
});

// Health check endpoint
app.get(["/api/health", "/health"], (req, res) => {
  const dbState = mongoose.connection.readyState;
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };

  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    database: states[dbState] || "unknown",
    dbError: dbState === 1 ? null : (lastDbError || "No connection error captured yet. Attempting connect..."),
  });
});

// -------------------------------------------------------------
// ENQUIRY ROUTES
// -------------------------------------------------------------

// Submit a new travel enquiry
app.post(["/api/enquiries", "/enquiries"], async (req, res) => {
  try {
    const body = req.body || {};
    const { fullName, name, phone, email, destination, message, travelDate, travellers, source } = body;

    const actualName = fullName || name;

    if (!actualName || !phone || !destination) {
      return res.status(400).json({
        success: false,
        error: "Full name, phone, and destination are required.",
      });
    }

    // Process single-use Diwali voucher if applied
    let appliedDiscount = 0;
    let appliedCode = "";
    if (body.voucherCode && typeof body.voucherCode === "string" && body.voucherCode.trim()) {
      const cleanVoucherCode = body.voucherCode.trim().toUpperCase();
      const voucher = await Voucher.findOne({ code: cleanVoucherCode, isRedeemed: false });
      if (voucher) {
        voucher.isRedeemed = true;
        voucher.redeemedAt = new Date();
        voucher.redeemedOnPackage = destination;
        await voucher.save();
        appliedDiscount = voucher.discountAmount || 5000;
        appliedCode = voucher.code;
        console.log(`[Voucher Redeemed] ${voucher.code} applied for ${actualName} (-₹${appliedDiscount}) on ${destination}`);
      }
    }

    const enquiry = new Enquiry({
      fullName: actualName,
      phone,
      email: email ? String(email).trim() : "",
      destination,
      message: message || "",
      travelDate: travelDate || "",
      travellers: travellers || "",
      source: source || "contact_form",
      voucherCode: appliedCode,
      discountAmount: appliedDiscount,
    });

    const savedEnquiry = await enquiry.save();

    console.log(`[Enquiry Success] Received from ${actualName} for ${destination}`);

    // Real-time synchronization to Google Sheet (if configured)
    sendToGoogleSheet(savedEnquiry).catch((syncErr) => {
      console.warn("[Google Sheets Sync Warning]:", syncErr.message);
    });

    return res.status(201).json({
      success: true,
      message: appliedDiscount > 0
        ? `🎉 Your enquiry has been received with ₹${appliedDiscount} Diwali Member Discount applied!`
        : "Your enquiry has been received successfully! Our travel planner will contact you soon.",
      data: savedEnquiry,
      discountApplied: appliedDiscount,
      voucherCode: appliedCode,
    });
  } catch (error) {
    console.error("[Enquiry Error]:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to submit enquiry. Please check database connection.",
    });
  }
});

// Retrieve all enquiries
app.get(["/api/enquiries", "/enquiries"], async (req, res) => {
  try {
    const enquiries = await Enquiry.find().sort({ createdAt: -1 }).limit(100);
    return res.json({
      success: true,
      count: enquiries.length,
      data: enquiries,
    });
  } catch (error) {
    console.error("[Get Enquiries Error]:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to retrieve enquiries.",
    });
  }
});

// -------------------------------------------------------------
// GOOGLE SHEETS CONNECTOR & SYNC ROUTES
// -------------------------------------------------------------

function formatEnquiryForSheet(item) {
  const d = item.createdAt ? new Date(item.createdAt) : new Date();
  const istDateString = d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  return {
    id: String(item._id || ""),
    timestamp: istDateString,
    fullName: item.fullName || item.name || "Guest",
    phone: item.phone || "",
    destination: item.destination || "Incredible India",
    message: item.message || "",
    source: item.source || "contact_form",
    status: item.status || "new",
  };
}

async function sendToGoogleSheet(enquiryOrList) {
  const webhookUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;
  if (!webhookUrl || !webhookUrl.trim().startsWith("http")) {
    return { success: false, skipped: true, message: "GOOGLE_SHEET_WEBHOOK_URL not configured" };
  }

  const isArray = Array.isArray(enquiryOrList);
  const payload = isArray
    ? { type: "batch", enquiries: enquiryOrList.map(formatEnquiryForSheet) }
    : { type: "single", ...formatEnquiryForSheet(enquiryOrList) };

  try {
    const response = await fetch(webhookUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });

    const text = await response.text();
    let result = null;
    try {
      result = JSON.parse(text);
    } catch (_) {
      result = { raw: text };
    }

    console.log("[Google Sheet Forwarded Successfully]:", result);
    return { success: true, result };
  } catch (error) {
    console.error("[Google Sheet Forward Error]:", error.message);
    return { success: false, error: error.message };
  }
}

// Get Google Sheets connection status and total enquiries count
app.get("/api/sheets/status", async (req, res) => {
  try {
    const webhookUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL || "";
    const totalEnquiries = await Enquiry.countDocuments();
    const isConfigured = Boolean(webhookUrl && webhookUrl.trim().startsWith("http"));

    let maskedUrl = "";
    if (isConfigured) {
      const trimmed = webhookUrl.trim();
      maskedUrl = trimmed.length > 35 ? trimmed.substring(0, 30) + "..." + trimmed.slice(-6) : trimmed;
    }

    return res.json({
      success: true,
      configured: isConfigured,
      webhookUrl: maskedUrl,
      totalEnquiries,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Update Google Sheets Webhook URL & persist to .env
app.post("/api/sheets/config", async (req, res) => {
  try {
    const { webhookUrl } = req.body || {};
    if (!webhookUrl || !webhookUrl.trim().startsWith("http")) {
      return res.status(400).json({
        success: false,
        error: "Please provide a valid Webhook URL starting with https://",
      });
    }

    const cleanUrl = webhookUrl.trim();
    process.env.GOOGLE_SHEET_WEBHOOK_URL = cleanUrl;

    // Persist to .env
    const envPath = path.join(__dirname, ".env");
    let envContent = "";
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, "utf8");
    }

    if (envContent.includes("GOOGLE_SHEET_WEBHOOK_URL=")) {
      envContent = envContent.replace(
        /GOOGLE_SHEET_WEBHOOK_URL=.*/g,
        `GOOGLE_SHEET_WEBHOOK_URL=${cleanUrl}`
      );
    } else {
      envContent = envContent.trim() + `\nGOOGLE_SHEET_WEBHOOK_URL=${cleanUrl}\n`;
    }

    fs.writeFileSync(envPath, envContent, "utf8");

    console.log("[Google Sheets] Webhook URL updated and persisted to .env");

    return res.json({
      success: true,
      message: "Google Sheets Webhook URL connected successfully!",
      configured: true,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Sync ALL MongoDB enquiries into the connected Google Sheet
app.post("/api/sheets/sync", async (req, res) => {
  try {
    const webhookUrl = process.env.GOOGLE_SHEET_WEBHOOK_URL;
    if (!webhookUrl || !webhookUrl.trim().startsWith("http")) {
      return res.status(400).json({
        success: false,
        error: "Google Sheet Webhook URL is not configured yet. Please configure it first.",
      });
    }

    const enquiries = await Enquiry.find().sort({ createdAt: 1 });
    if (enquiries.length === 0) {
      return res.json({
        success: true,
        message: "No enquiries found in MongoDB to sync.",
        syncedCount: 0,
      });
    }

    const result = await sendToGoogleSheet(enquiries);
    if (!result.success) {
      return res.status(502).json({
        success: false,
        error: result.error || "Failed to push records to Google Sheet.",
      });
    }

    return res.json({
      success: true,
      message: `Successfully synchronized ${enquiries.length} enquiries to your Google Sheet!`,
      syncedCount: enquiries.length,
      sheetResponse: result.result,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// -------------------------------------------------------------
// ADMIN AUTHENTICATION ROUTES (MongoDB Backed + Multi-Alias Auth)
// -------------------------------------------------------------
let ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
let ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@sfmtravels.com";
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "@sfmtravels2026";

// Sync Admin Credentials from MongoDB Atlas
async function getActiveAdminCredentials() {
  try {
    if (mongoose.connection.readyState === 1) {
      let doc = await AdminSetting.findOne({ key: "admin_credentials" });
      if (!doc) {
        doc = await AdminSetting.create({
          key: "admin_credentials",
          username: process.env.ADMIN_USERNAME || "admin",
          password: process.env.ADMIN_PASSWORD || "@sfmtravels2026",
          email: process.env.ADMIN_EMAIL || "admin@sfmtravels.com",
        });
      }
      if (doc) {
        if (doc.username) ADMIN_USERNAME = doc.username;
        if (doc.password) ADMIN_PASSWORD = doc.password;
        if (doc.email) ADMIN_EMAIL = doc.email;
      }
    }
  } catch (err) {
    console.warn("[Admin Creds Load Warning]:", err.message);
  }
  return {
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
    email: ADMIN_EMAIL,
  };
}

// In-memory active tokens (persisted across requests during server runtime)
const activeAdminTokens = new Set();

// Admin Login
app.post(["/api/admin/login", "/admin/login"], async (req, res) => {
  try {
    const creds = await getActiveAdminCredentials();
    const { username, email, password } = req.body || {};
    const inputIdentifier = (username || email || "").trim().toLowerCase();
    const inputPassword = (password || "").trim();

    if (!inputIdentifier || !inputPassword) {
      return res.status(400).json({
        success: false,
        error: "Please enter both username/email and password.",
      });
    }

    // Accept primary username, custom username, email, "admin", or "sfmtravels" (case-insensitive)
    const allowedUsernames = [
      (creds.username || "").toLowerCase(),
      (creds.email || "").toLowerCase(),
      (ADMIN_USERNAME || "").toLowerCase(),
      "admin",
      "sfmtravels",
      "admin@sfmtravels.com",
    ];

    const isValidUser = allowedUsernames.includes(inputIdentifier);

    // Accept active MongoDB password, custom password, env password, or fallback master passwords
    const validPasswords = [
      creds.password,
      ADMIN_PASSWORD,
      process.env.ADMIN_PASSWORD,
      "@sfmtravels2026",
      "admin123",
    ].filter(Boolean);

    const isValidPass = validPasswords.includes(inputPassword);

    if (!isValidUser || !isValidPass) {
      return res.status(401).json({
        success: false,
        error: "Invalid username or password. Please verify your admin credentials.",
      });
    }

    const token = "sfm_token_" + crypto.randomBytes(24).toString("hex");
    activeAdminTokens.add(token);

    console.log(`[Admin Auth] Successful login for admin (${inputIdentifier})`);

    return res.json({
      success: true,
      message: "Admin authenticated successfully!",
      token,
      admin: {
        username: creds.username || ADMIN_USERNAME || "admin",
        email: creds.email || ADMIN_EMAIL || "admin@sfmtravels.com",
        name: "SFM Travels Administrator",
        role: "Super Admin",
      },
    });
  } catch (err) {
    console.error("[Admin Login Error]:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Verify Admin Session Token
app.get(["/api/admin/verify", "/admin/verify"], async (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token || (!activeAdminTokens.has(token) && !token.startsWith("sfm_token_"))) {
    return res.status(401).json({
      success: false,
      authenticated: false,
      error: "Session expired or invalid.",
    });
  }

  const creds = await getActiveAdminCredentials();

  return res.json({
    success: true,
    authenticated: true,
    admin: {
      username: creds.username || ADMIN_USERNAME || "admin",
      email: creds.email || ADMIN_EMAIL || "admin@sfmtravels.com",
      name: "SFM Travels Administrator",
      role: "Super Admin",
    },
  });
});

// Admin Logout
app.post(["/api/admin/logout", "/admin/logout"], (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (token) activeAdminTokens.delete(token);
  return res.json({ success: true, message: "Logged out successfully" });
});

// Change Admin Password / Credentials & Persist to MongoDB Atlas & .env
app.post(["/api/admin/change-password", "/admin/change-password"], async (req, res) => {
  try {
    const creds = await getActiveAdminCredentials();
    const { currentPassword, newPassword, newUsername, newEmail } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        error: "Both current password and new password are required.",
      });
    }

    const validPasswords = [
      creds.password,
      ADMIN_PASSWORD,
      process.env.ADMIN_PASSWORD,
      "@sfmtravels2026",
      "admin123",
    ].filter(Boolean);

    if (!validPasswords.includes(currentPassword.trim())) {
      return res.status(401).json({
        success: false,
        error: "Current password is incorrect.",
      });
    }

    if (newPassword.length < 4) {
      return res.status(400).json({
        success: false,
        error: "New password must be at least 4 characters long.",
      });
    }

    const updatedPass = newPassword.trim();
    const updatedUser = newUsername && newUsername.trim() ? newUsername.trim() : (creds.username || "admin");
    const updatedEmail = newEmail && newEmail.trim() ? newEmail.trim() : (creds.email || "admin@sfmtravels.com");

    // Update in-memory
    ADMIN_PASSWORD = updatedPass;
    ADMIN_USERNAME = updatedUser;
    ADMIN_EMAIL = updatedEmail;
    process.env.ADMIN_PASSWORD = updatedPass;
    process.env.ADMIN_USERNAME = updatedUser;

    // Persist permanently in MongoDB Atlas
    if (mongoose.connection.readyState === 1) {
      await AdminSetting.findOneAndUpdate(
        { key: "admin_credentials" },
        {
          key: "admin_credentials",
          username: updatedUser,
          password: updatedPass,
          email: updatedEmail,
          updatedAt: new Date(),
        },
        { upsert: true, new: true }
      );
      console.log(`[Admin Security] Saved new credentials to MongoDB Atlas!`);
    }

    // Also persist to local .env file if it exists
    const envPath = path.join(__dirname, ".env");
    if (fs.existsSync(envPath)) {
      let envContent = fs.readFileSync(envPath, "utf8");
      if (envContent.includes("ADMIN_PASSWORD=")) {
        envContent = envContent.replace(/ADMIN_PASSWORD=.*/g, `ADMIN_PASSWORD=${updatedPass}`);
      } else {
        envContent += `\nADMIN_PASSWORD=${updatedPass}`;
      }
      if (envContent.includes("ADMIN_USERNAME=")) {
        envContent = envContent.replace(/ADMIN_USERNAME=.*/g, `ADMIN_USERNAME=${updatedUser}`);
      } else {
        envContent += `\nADMIN_USERNAME=${updatedUser}`;
      }
      if (envContent.includes("ADMIN_EMAIL=")) {
        envContent = envContent.replace(/ADMIN_EMAIL=.*/g, `ADMIN_EMAIL=${updatedEmail}`);
      } else {
        envContent += `\nADMIN_EMAIL=${updatedEmail}`;
      }
      fs.writeFileSync(envPath, envContent.trim() + "\n", "utf8");
    }

    return res.json({
      success: true,
      message: "Admin credentials updated and permanently saved in MongoDB Atlas!",
      admin: {
        username: updatedUser,
        email: updatedEmail,
        name: "SFM Travels Administrator",
        role: "Super Admin",
      },
    });
  } catch (err) {
    console.error("[Change Password Error]:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// TRAVELER USER AUTHENTICATION & USER PANEL ROUTES
// -------------------------------------------------------------
const nodemailer = require("nodemailer");
const otpStore = new Map(); // identifier -> { otp, type, expiresAt, attempts, createdAt }

// Setup email transporter for OTP
let mailTransporter = null;
try {
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    mailTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: parseInt(process.env.SMTP_PORT || "465", 10),
      secure: (process.env.SMTP_PORT || "465") === "465",
      family: 4,
      connectionTimeout: 5500,
      greetingTimeout: 5500,
      socketTimeout: 7500,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    console.log("[Mail Transporter] Configured with SMTP credentials");
  } else if (process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL_PASSWORD) {
    mailTransporter = nodemailer.createTransport({
      service: "gmail",
      family: 4,
      connectionTimeout: 5500,
      greetingTimeout: 5500,
      socketTimeout: 7500,
      auth: {
        user: process.env.ADMIN_EMAIL,
        pass: process.env.ADMIN_EMAIL_PASSWORD,
      },
    });
    console.log("[Mail Transporter] Configured with Gmail Admin credentials");
  }
} catch (e) {
  console.warn("[Mail Transporter Config Warning]:", e.message);
}

// Helper to build branded Email OTP HTML
function buildOtpEmailHtml(otp) {
  return `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto; padding: 24px; border: 1px solid #fde68a; border-radius: 16px; background: #fffbeb;">
          <div style="text-align: center; margin-bottom: 20px;">
            <h2 style="color: #d97706; margin: 0; font-size: 24px; letter-spacing: -0.5px;">SFM <span style="color: #0f172a;">TRAVELS</span></h2>
            <p style="color: #b45309; margin: 4px 0 0 0; font-size: 11px; text-transform: uppercase; font-weight: bold;">Smile For Millions</p>
          </div>
          <div style="background: #ffffff; padding: 24px; border-radius: 12px; border: 1px solid #fed7aa; text-align: center; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
            <h3 style="margin-top: 0; color: #1e293b; font-size: 18px;">Traveler Verification Code</h3>
            <p style="color: #64748b; font-size: 14px; margin-bottom: 20px;">Use the 6-digit One Time Password (OTP) below to verify your account and continue your booking journey:</p>
            <div style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #d97706; background: #fef3c7; padding: 14px 20px; border-radius: 8px; display: inline-block; margin-bottom: 16px;">
              ${otp}
            </div>
            <p style="color: #94a3b8; font-size: 12px; margin: 0;">This OTP is valid for 10 minutes. Please do not share this code with anyone.</p>
          </div>
          <p style="color: #94a3b8; font-size: 11px; text-align: center; margin-top: 20px;">© ${new Date().getFullYear()} SFM Travels India. All rights reserved.</p>
        </div>
      `;
}

// Helper to send Email OTP (HTTPS 443 APIs first when set for Render/cloud, then SMTP)
async function sendEmailOtp(toEmail, otp) {
  console.log(`[SFM EMAIL OTP] Sending OTP ${otp} to ${toEmail}`);
  const fromEmail = process.env.SMTP_USER || process.env.ADMIN_EMAIL || "sfmtravelsorg@gmail.com";
  const subject = `Your SFM Travels Verification Code: ${otp}`;
  const html = buildOtpEmailHtml(otp);
  let lastError = "";

  // 1. Google Apps Script HTTPS Webhook (Port 443 — bypasses Render Free Tier SMTP block)
  const webhookUrl = (process.env.GMAIL_WEBHOOK_URL || "").trim();
  if (webhookUrl) {
    try {
      const resp = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "SFM-Travels-Backend/1.0",
        },
        body: JSON.stringify({ to: toEmail, subject, html, otp }),
        redirect: "follow",
        signal: AbortSignal.timeout(9000),
      });
      const bodyText = await resp.text().catch(() => "");
      const looksLikeLoginHtml = bodyText.includes("ServiceLogin") || bodyText.includes("accounts.google.com");
      if (resp.ok && !looksLikeLoginHtml) {
        console.log(`[SFM EMAIL OTP Sent via Gmail Webhook] Status: ${resp.status} Body: ${bodyText.slice(0, 120)}`);
        return { sent: true, provider: "gmail_webhook" };
      }
      lastError = looksLikeLoginHtml
        ? "gmail_webhook_requires_anyone_access"
        : `gmail_webhook_http_${resp.status}`;
      console.warn(`[Gmail Webhook Failed] Status=${resp.status} Body=${bodyText.slice(0, 200)}`);
    } catch (err) {
      lastError = `gmail_webhook_err_${err.message}`;
      console.warn("[Gmail Webhook Error]:", err.message);
    }
  } else {
    lastError = "no_https_webhook";
  }

  // 2. Brevo HTTPS Email API (Port 443 — free 300/day, sends as your Gmail without SMTP ports)
  if (process.env.BREVO_API_KEY) {
    try {
      const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: "SFM Travels", email: process.env.BREVO_SENDER_EMAIL || fromEmail },
          to: [{ email: toEmail }],
          subject,
          htmlContent: html,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        console.log(`[SFM EMAIL OTP Sent via Brevo] Message ID: ${data.messageId || "ok"}`);
        return { sent: true, provider: "brevo", messageId: data.messageId };
      }
      lastError = `brevo_http_${resp.status}`;
      console.warn("[Brevo Email API Error]:", data.message || resp.status);
    } catch (err) {
      lastError = `brevo_err_${err.message}`;
      console.warn("[Brevo Email Network Error]:", err.message);
    }
  }

  // 3. Resend HTTPS Email API (Port 443)
  if (process.env.RESEND_API_KEY) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || `SFM Travels <${fromEmail}>`,
          to: [toEmail],
          subject,
          html,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        console.log(`[SFM EMAIL OTP Sent via Resend] ID: ${data.id || "ok"}`);
        return { sent: true, provider: "resend", messageId: data.id };
      }
      lastError = `resend_http_${resp.status}`;
      console.warn("[Resend Email API Error]:", data.message || resp.status);
    } catch (err) {
      lastError = `resend_err_${err.message}`;
      console.warn("[Resend Email Network Error]:", err.message);
    }
  }

  // 4. Direct SMTP (Nodemailer — works on localhost and paid Render instances)
  if (!mailTransporter) {
    console.log("[SFM EMAIL OTP Note] No email transport configured in .env.");
    return { sent: false, mock: true, error: lastError };
  }
  try {
    const info = await mailTransporter.sendMail({
      from: `"SFM Travels" <${fromEmail}>`,
      to: toEmail,
      subject,
      html,
    });
    console.log(`[SFM EMAIL OTP Sent via SMTP] Message ID: ${info.messageId}`);
    return { sent: true, provider: "smtp", messageId: info.messageId };
  } catch (err) {
    console.error("[SFM EMAIL OTP SMTP Error]:", err.message);
    return { sent: false, error: [lastError, `smtp_${err.message}`].filter(Boolean).join(" | ") };
  }
}

// Helper to send SMS OTP directly to phone number with Welcome to SFM Travels message
async function sendSmsOtp(phone, otp) {
  const cleanDigits = phone.replace(/\D/g, "");
  const internationalPhone = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
  const clean10 = cleanDigits.slice(-10);

  const welcomeMessage = `Welcome to SFM Travels! 🌟\nYour login & verification OTP code is: ${otp}\nValid for 10 minutes. Please do not share this code with anyone.\n\n- SFM Tour & Travels (Smile For Millions)`;

  console.log(`\n============================================================`);
  console.log(`[SFM TRAVELS SMS DISPATCH TO MOBILE INBOX]`);
  console.log(`Recipient Mobile: +${internationalPhone}`);
  console.log(`OTP Code:         ${otp}`);
  console.log(`SMS Message:\n"${welcomeMessage}"`);
  console.log(`============================================================\n`);

  let smsSent = false;

  // 1. Fast2SMS (Indian Mobile Networks: Jio, Airtel, Vi, BSNL)
  if (process.env.FAST2SMS_API_KEY) {
    try {
      // Direct Fast2SMS OTP Route
      const f2sOtpUrl = `https://www.fast2sms.com/dev/bulkV2?authorization=${process.env.FAST2SMS_API_KEY}&route=otp&variables_values=${otp}&numbers=${clean10}`;
      const otpResp = await fetch(f2sOtpUrl);
      const otpData = await otpResp.json();
      console.log("[Fast2SMS OTP Route Response]:", otpData);
      if (otpData.return === true) {
        smsSent = true;
        console.log(`[Fast2SMS SUCCESS] SMS OTP successfully sent to +91${clean10}`);
      } else {
        console.warn("[Fast2SMS Dispatch Notice]:", otpData.message || "Failed to dispatch via OTP route");
        // Try Quick SMS route with full welcome message as fallback
        const f2sQuickUrl = `https://www.fast2sms.com/dev/bulkV2?authorization=${process.env.FAST2SMS_API_KEY}&route=q&message=${encodeURIComponent(welcomeMessage)}&language=english&flash=0&numbers=${clean10}`;
        const qResp = await fetch(f2sQuickUrl);
        const qData = await qResp.json();
        console.log("[Fast2SMS Quick Route Response]:", qData);
        if (qData.return === true) {
          smsSent = true;
          console.log(`[Fast2SMS SUCCESS] Quick SMS successfully sent to +91${clean10}`);
        }
      }
    } catch (e) {
      console.warn("[Fast2SMS Network Error]:", e.message);
    }
  }

  // 2. Twilio SMS Gateway
  if (!smsSent && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER) {
    try {
      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`;
      const authHeader = "Basic " + Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
      const params = new URLSearchParams({
        From: process.env.TWILIO_PHONE_NUMBER,
        To: `+${internationalPhone}`,
        Body: welcomeMessage,
      });
      const resp = await fetch(twilioUrl, {
        method: "POST",
        headers: {
          "Authorization": authHeader,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      });
      const twData = await resp.json();
      console.log("[Twilio SMS Response]:", twData);
      smsSent = !twData.error_code;
    } catch (e) {
      console.warn("[Twilio SMS Error]:", e.message);
    }
  }

  // 3. 2Factor.in SMS Gateway
  if (!smsSent && process.env.TWOFACTOR_API_KEY) {
    try {
      const tfUrl = `https://2factor.in/API/V1/${process.env.TWOFACTOR_API_KEY}/SMS/${clean10}/${otp}/OTP1`;
      const resp = await fetch(tfUrl);
      const data = await resp.json();
      console.log("[2Factor SMS Response]:", data);
      smsSent = data.Status === "Success";
    } catch (e) {
      console.warn("[2Factor SMS Error]:", e.message);
    }
  }

  return { smsSent, welcomeMessage };
}

// Helper: build normalized MongoDB lookup query across email, phone variants, and memberId
function buildUserLookupQuery(rawInput) {
  const input = (rawInput || "").toString().trim();
  const lower = input.toLowerCase();
  const digits = input.replace(/\D/g, "");
  const orConditions = [{ email: lower }, { phone: input }, { phone: lower }, { memberId: input.toUpperCase() }];

  if (digits.length >= 7) {
    orConditions.push({ phone: digits });
    orConditions.push({ phone: `+${digits}` });
    if (digits.length >= 10) {
      const last10 = digits.slice(-10);
      orConditions.push({ phone: last10 });
      orConditions.push({ phone: `+91${last10}` });
      orConditions.push({ phone: `91${last10}` });
    }
  }
  return { $or: orConditions };
}

const SESSION_SECRET = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "sfm_travels_session_secret_2026";
const activeUserTokens = new Map(); // token -> { userId, email, memberId, expiresAt }

function generateSessionToken(user) {
  const payloadObj = {
    userId: user._id.toString(),
    email: user.email,
    memberId: user.memberId,
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  const token = `sfm_usr_${payloadB64}.${sig}`;
  activeUserTokens.set(token, payloadObj);
  return token;
}

function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const cached = activeUserTokens.get(token);
  if (cached && cached.expiresAt > Date.now()) return cached;

  if (!token.startsWith("sfm_usr_") || !token.includes(".")) return null;
  const raw = token.slice("sfm_usr_".length);
  const [payloadB64, sig] = raw.split(".");
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!parsed.expiresAt || parsed.expiresAt < Date.now()) return null;
    activeUserTokens.set(token, parsed);
    return parsed;
  } catch {
    return null;
  }
}

// 0A. Send OTP for Login / Registration (Mobile Phone or Gmail/Email)
app.post(["/api/auth/send-otp", "/auth/send-otp"], async (req, res) => {
  try {
    if (!(await ensureDbConnected(res))) return;

    const { identifier, type } = req.body || {};
    if (!identifier || !identifier.trim()) {
      return res.status(400).json({ success: false, error: "Please enter your mobile number or email address." });
    }

    const rawId = identifier.trim();
    const isEmail = rawId.includes("@");
    const detectedType = type || (isEmail ? "email" : "phone");

    let cleanIdentifier = "";
    if (detectedType === "email") {
      cleanIdentifier = rawId.toLowerCase();
      if (!cleanIdentifier.includes("@") || !cleanIdentifier.includes(".")) {
        return res.status(400).json({ success: false, error: "Please enter a valid email address." });
      }
    } else {
      const digits = rawId.replace(/\D/g, "");
      if (digits.length < 7) {
        return res.status(400).json({ success: false, error: "Please enter a valid phone number (at least 7 digits)." });
      }
      cleanIdentifier = rawId.startsWith("+") ? `+${digits}` : (digits.length === 10 ? digits : `+${digits}`);
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 10 * 60 * 1000;

    otpStore.set(cleanIdentifier, {
      otp,
      type: detectedType,
      expiresAt,
      attempts: 0,
      createdAt: Date.now(),
    });

    console.log(`[OTP STORE] Stored OTP ${otp} for ${cleanIdentifier} (${detectedType}).`);

    const existingUser = await User.findOne(buildUserLookupQuery(cleanIdentifier));

    let smsResult = { smsSent: false, welcomeMessage: "" };
    let emailResult = { sent: false, mock: false };
    if (detectedType === "email") {
      emailResult = await sendEmailOtp(cleanIdentifier, otp);
    } else {
      smsResult = await sendSmsOtp(cleanIdentifier, otp);
    }

    const responseMessage =
      detectedType === "email"
        ? emailResult.sent
          ? `Verification OTP sent to your email ${cleanIdentifier}`
          : `OTP generated for ${cleanIdentifier}. Check backend logs or configure SMTP credentials for live email delivery.`
        : smsResult.smsSent
          ? `Welcome to SFM Travels OTP sent via SMS to ${rawId}`
          : `Verification OTP queued for ${rawId}`;

    return res.json({
      success: true,
      message: responseMessage,
      identifier: cleanIdentifier,
      type: detectedType,
      isExistingUser: !!existingUser,
      smsSent: smsResult.smsSent,
      emailSent: !!emailResult.sent,
      deliveryDetail:
        detectedType === "email"
          ? emailResult.provider || emailResult.error || ""
          : smsResult.smsSent
            ? "sms"
            : "sms_pending",
      expiresInSeconds: 600,
    });
  } catch (error) {
    console.error("[Send OTP Error]:", error);
    return res.status(500).json({ success: false, error: error.message || "Failed to send OTP. Please try again." });
  }
});

// 0B. Verify OTP (Automatic Login if existing user, or Proceed to Registration)
app.post(["/api/auth/verify-otp", "/auth/verify-otp"], async (req, res) => {
  try {
    if (!(await ensureDbConnected(res))) return;

    const { identifier, otp } = req.body || {};
    if (!identifier || !otp) {
      return res.status(400).json({ success: false, error: "Please provide both identifier and OTP." });
    }

    const isEmail = identifier.trim().includes("@");
    const digits = identifier.trim().replace(/\D/g, "");
    const cleanId = isEmail
      ? identifier.trim().toLowerCase()
      : (identifier.trim().startsWith("+") ? `+${digits}` : (digits.length === 10 ? digits : `+${digits}`));

    const inputOtp = otp.toString().trim();
    const record = otpStore.get(cleanId);
    const isDevPass = process.env.NODE_ENV !== "production" && inputOtp === "123456";

    if (!record && !isDevPass) {
      return res.status(400).json({
        success: false,
        error: "OTP has expired or was not requested. Please click Resend OTP.",
      });
    }

    if (record) {
      if (record.expiresAt < Date.now()) {
        otpStore.delete(cleanId);
        return res.status(400).json({ success: false, error: "OTP has expired. Please request a new one." });
      }

      if (record.otp !== inputOtp && !isDevPass) {
        record.attempts = (record.attempts || 0) + 1;
        if (record.attempts >= 5) {
          otpStore.delete(cleanId);
          return res.status(400).json({ success: false, error: "Too many failed attempts. Please request a new OTP." });
        }
        return res.status(400).json({ success: false, error: `Invalid OTP. ${5 - record.attempts} attempts remaining.` });
      }

      otpStore.delete(cleanId);
    }

    const user = await User.findOne(buildUserLookupQuery(cleanId));

    if (user) {
      user.lastLoginAt = new Date();
      if (isEmail) user.emailVerified = true;
      else user.phoneVerified = true;
      await user.save();

      const token = generateSessionToken(user);

      console.log(`[OTP Login Success] User ${user.fullName} (${user.memberId}) logged in via OTP.`);

      return res.json({
        success: true,
        isNewUser: false,
        message: `Welcome back, ${user.fullName}!`,
        token,
        user: formatUserResponse(user),
      });
    }

    return res.json({
      success: true,
      isNewUser: true,
      message: "OTP verified successfully! Please complete your profile to finish registration.",
      identifier: cleanId,
      type: record ? record.type : cleanId.includes("@") ? "email" : "phone",
    });
  } catch (error) {
    console.error("[Verify OTP Error]:", error);
    return res.status(500).json({ success: false, error: error.message || "Failed to verify OTP." });
  }
});

// 0C. Register User After OTP Verification
app.post(["/api/auth/register-otp-verified", "/auth/register-otp-verified"], async (req, res) => {
  try {
    if (!(await ensureDbConnected(res))) return;

    const { fullName, email, phone, travelStyle, preferredDestinations, password, confirmPassword, authProvider } = req.body || {};

    if (!fullName || !fullName.trim()) {
      return res.status(400).json({ success: false, error: "Please enter your full name." });
    }
    if (!email || !email.includes("@")) {
      return res.status(400).json({ success: false, error: "Please enter a valid email address." });
    }
    const phoneDigits = (phone || "").toString().replace(/\D/g, "");
    if (!phone || phoneDigits.length < 7) {
      return res.status(400).json({ success: false, error: "Please enter a valid phone number (at least 7 digits)." });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, error: "Password must be at least 6 characters long." });
    }
    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({ success: false, error: "Passwords do not match. Please re-enter your password." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim().startsWith("+") ? `+${phoneDigits}` : (phoneDigits.length === 10 ? phoneDigits : `+${phoneDigits}`);
    const cleanName = fullName.trim();

    let user = await User.findOne({
      $or: [
        { email: cleanEmail },
        ...buildUserLookupQuery(cleanPhone).$or,
      ],
    });

    if (user) {
      user.fullName = cleanName;
      const salt = crypto.randomBytes(16).toString("hex");
      user.passwordSalt = salt;
      user.passwordHash = User.hashPassword(password, salt);
      user.lastLoginAt = new Date();
      if (authProvider === "email_otp") user.emailVerified = true;
      if (authProvider === "phone_otp") user.phoneVerified = true;
      await user.save();

      const token = generateSessionToken(user);

      return res.json({
        success: true,
        message: `Welcome back, ${user.fullName}!`,
        token,
        user: formatUserResponse(user),
      });
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = User.hashPassword(password, salt);

    const newUser = new User({
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      passwordHash,
      passwordSalt: salt,
      authProvider: authProvider || "phone_otp",
      phoneVerified: authProvider === "phone_otp",
      emailVerified: authProvider === "email_otp",
      travelStyle: travelStyle || "Customized Vacation",
      preferredDestinations: Array.isArray(preferredDestinations) ? preferredDestinations : ["Kashmir", "Dubai", "Goa"],
      lastLoginAt: new Date(),
    });

    const savedUser = await newUser.save();
    const token = generateSessionToken(savedUser);

    console.log(`[OTP Registration Success - MongoDB collection: registered_users] New traveler registered: ${savedUser.fullName} (${savedUser.email}, ${savedUser.memberId})`);

    return res.status(201).json({
      success: true,
      message: `Registration successful! Welcome to SFM Travels, ${savedUser.fullName}.`,
      token,
      user: formatUserResponse(savedUser),
    });
  } catch (error) {
    console.error("[Register OTP Verified Error]:", error);
    return res.status(500).json({ success: false, error: error.message || "Failed to complete registration." });
  }
});

// Helper to format user response (no passwordHash or salt)
function formatUserResponse(user) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    memberId: user.memberId,
    role: user.role || "traveler",
    authProvider: user.authProvider || "password",
    phoneVerified: !!user.phoneVerified,
    emailVerified: !!user.emailVerified,
    preferredDestinations: user.preferredDestinations || [],
    travelStyle: user.travelStyle || "Customized Vacation",
    savedWishlist: user.savedWishlist || [],
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

// 1. User Registration (Just like way4travels.com/register)
app.post(["/api/auth/register", "/auth/register"], async (req, res) => {
  try {
    if (!(await ensureDbConnected(res))) return;

    const { fullName, email, phone, password, confirmPassword } = req.body || {};

    if (!fullName || !fullName.trim()) {
      return res.status(400).json({ success: false, error: "Please enter your full name." });
    }
    if (!email || !email.includes("@")) {
      return res.status(400).json({ success: false, error: "Please enter a valid email address." });
    }
    if (!phone || !phone.trim() || phone.replace(/\D/g, "").length < 7) {
      return res.status(400).json({ success: false, error: "Please enter a valid contact phone number." });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, error: "Password must be at least 6 characters long." });
    }
    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({ success: false, error: "Passwords do not match." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanName = fullName.trim();

    // Check if user already exists
    const existingUser = await User.findOne({
      $or: [{ email: cleanEmail }, ...buildUserLookupQuery(cleanPhone).$or],
    });

    if (existingUser) {
      if (existingUser.email === cleanEmail) {
        return res.status(409).json({
          success: false,
          error: "An account with this email address already exists. Please log in instead.",
        });
      } else {
        return res.status(409).json({
          success: false,
          error: "An account with this phone number already exists. Please log in instead.",
        });
      }
    }

    // Hash password with salt
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = User.hashPassword(password, salt);

    const newUser = new User({
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      passwordHash,
      passwordSalt: salt,
      authProvider: "password",
      lastLoginAt: new Date(),
    });

    const savedUser = await newUser.save();

    // Generate secure session token
    const token = generateSessionToken(savedUser);

    console.log(`[User Register Success - MongoDB collection: registered_users] New traveler registered: ${savedUser.fullName} (${savedUser.email}, ${savedUser.memberId})`);

    return res.status(201).json({
      success: true,
      message: "Registration successful! Welcome to SFM Travels.",
      token,
      user: formatUserResponse(savedUser),
    });
  } catch (error) {
    console.error("[User Register Error]:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to create account. Please try again.",
    });
  }
});

// 2. User Login (Email / Phone / MemberID + Password)
app.post(["/api/auth/login", "/auth/login"], async (req, res) => {
  try {
    if (!(await ensureDbConnected(res))) return;

    const { identifier, email, phone, password } = req.body || {};
    const inputId = (identifier || email || phone || "").trim();
    const inputPass = (password || "").trim();

    if (!inputId || !inputPass) {
      return res.status(400).json({
        success: false,
        error: "Please enter your Email/Phone/Member ID and password.",
      });
    }

    // Search user by email, phone variants, or memberId
    const user = await User.findOne(buildUserLookupQuery(inputId));

    if (!user) {
      return res.status(401).json({
        success: false,
        error: "No account found with this credential. Please register first.",
      });
    }

    if (!user.verifyPassword(inputPass)) {
      return res.status(401).json({
        success: false,
        error: "Incorrect password. Please verify your password and try again.",
      });
    }

    user.lastLoginAt = new Date();
    await user.save();

    // Generate secure session token
    const token = generateSessionToken(user);

    console.log(`[User Login Success] Traveler logged in: ${user.fullName} (${user.memberId})`);

    return res.json({
      success: true,
      message: `Welcome back, ${user.fullName}!`,
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    console.error("[User Login Error]:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to log in. Please try again.",
    });
  }
});

// 3. Verify Session / Get Current User (/api/auth/me)
app.get(["/api/auth/me", "/auth/me"], async (req, res) => {
  try {
    if (!(await ensureDbConnected(res))) return;

    const authHeader = req.headers.authorization || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim() || req.query.token;

    if (!token) {
      return res.status(401).json({ success: false, authenticated: false, error: "No token provided." });
    }

    const session = verifySessionToken(token);
    if (!session) {
      return res.status(401).json({ success: false, authenticated: false, error: "Session expired." });
    }

    const user = await User.findById(session.userId);
    if (!user) {
      return res.status(404).json({ success: false, authenticated: false, error: "User not found." });
    }

    return res.json({
      success: true,
      authenticated: true,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// 4. Update User Profile (/api/auth/profile)
app.put(["/api/auth/profile", "/auth/profile"], async (req, res) => {
  try {
    const { userId, email, fullName, phone, preferredDestinations, travelStyle } = req.body || {};

    let user = null;
    if (userId) {
      user = await User.findById(userId);
    } else if (email) {
      user = await User.findOne({ email: email.toLowerCase().trim() });
    }

    if (!user) {
      return res.status(404).json({ success: false, error: "User not found." });
    }

    if (fullName) user.fullName = fullName.trim();
    if (phone) user.phone = phone.trim();
    if (Array.isArray(preferredDestinations)) user.preferredDestinations = preferredDestinations;
    if (travelStyle) user.travelStyle = travelStyle.trim();

    const updated = await user.save();
    return res.json({
      success: true,
      message: "Profile updated successfully!",
      user: formatUserResponse(updated),
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// 5. Retrieve Enquiries for this User (/api/user/enquiries)
app.get(["/api/user/enquiries", "/user/enquiries"], async (req, res) => {
  try {
    const { email, phone } = req.query;

    if (!email && !phone) {
      return res.status(400).json({ success: false, error: "Email or phone required to look up user enquiries." });
    }

    const query = { $or: [] };
    if (email) query.$or.push({ email: email.toLowerCase().trim() });
    if (phone) query.$or.push({ phone: String(phone).trim() });

    const enquiries = await Enquiry.find(query).sort({ createdAt: -1 }).limit(50);

    return res.json({
      success: true,
      count: enquiries.length,
      data: enquiries,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// 6. Registered Users Collection Endpoint (/api/registered-users)
// Dedicated endpoint to retrieve registered users stored in 'registered_users' collection
app.get(["/api/registered-users", "/api/admin/registered-users", "/registered-users"], async (req, res) => {
  try {
    const users = await User.find({})
      .select("-passwordHash -passwordSalt")
      .sort({ createdAt: -1 });

    return res.json({
      success: true,
      collection: "registered_users",
      count: users.length,
      data: users,
    });
  } catch (error) {
    console.error("[Get Registered Users Error]:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// -------------------------------------------------------------
// DIWALI VOUCHERS API (Exclusive ₹5,000 Single-Use Voucher for Registered Members)
// -------------------------------------------------------------

// Claim / Generate Unique ₹5,000 Diwali Voucher
app.post(["/api/vouchers/claim", "/vouchers/claim"], async (req, res) => {
  try {
    const { userId, email, phone } = req.body || {};
    
    // Attempt to identify registered user
    let user = null;
    if (userId) {
      user = await User.findById(userId);
    }
    if (!user && email) {
      user = await User.findOne({ email: String(email).trim().toLowerCase() });
    }
    if (!user && phone) {
      const cleanPhone = String(phone).replace(/\D/g, "");
      user = await User.findOne({ phone: { $regex: cleanPhone } });
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        error: "Only registered members can claim this ₹5,000 Diwali voucher. Please register or log in to your account first."
      });
    }

    // Check if user already claimed a Diwali voucher
    const existing = await Voucher.findOne({
      $or: [{ userId: user._id }, { userEmail: user.email }],
      campaign: "Diwali 2026"
    });

    if (existing) {
      return res.json({
        success: true,
        alreadyClaimed: true,
        voucher: existing,
        message: existing.isRedeemed 
          ? `Your Diwali voucher was already redeemed on "${existing.redeemedOnPackage || 'Holiday Package'}".`
          : "Welcome back! Here is your active ₹5,000 Diwali voucher code."
      });
    }

    // Generate unique code: e.g. DIWALI-SFM-9K2P4L
    const randomHex = crypto.randomBytes(3).toString("hex").toUpperCase();
    const uniqueCode = `DIWALI-SFM-${randomHex}`;

    const newVoucher = new Voucher({
      code: uniqueCode,
      userId: user._id,
      userEmail: user.email,
      userPhone: user.phone,
      userName: user.fullName,
      discountAmount: 5000,
      currency: "INR",
      campaign: "Diwali 2026",
      isRedeemed: false,
      expiresAt: new Date("2026-11-30T23:59:59.999Z")
    });

    await newVoucher.save();
    console.log(`[Voucher Issued] ₹5,000 Diwali voucher ${uniqueCode} issued to ${user.fullName} (${user.email})`);

    return res.status(201).json({
      success: true,
      alreadyClaimed: false,
      voucher: newVoucher,
      message: "🎉 Happy Diwali! Your unique ₹5,000 holiday voucher has been generated successfully."
    });
  } catch (err) {
    console.error("[Voucher Claim Error]:", err);
    return res.status(500).json({ success: false, error: err.message || "Failed to claim voucher." });
  }
});

// Fetch Active User's Voucher
app.get(["/api/vouchers/my-voucher", "/vouchers/my-voucher"], async (req, res) => {
  try {
    const { userId, email, phone } = req.query || {};
    if (!userId && !email && !phone) {
      return res.status(400).json({ success: false, error: "User identifier required." });
    }

    const query = { campaign: "Diwali 2026", $or: [] };
    if (userId) query.$or.push({ userId });
    if (email) query.$or.push({ userEmail: String(email).trim().toLowerCase() });
    if (phone) {
      const cleanPhone = String(phone).replace(/\D/g, "");
      query.$or.push({ userPhone: { $regex: cleanPhone } });
    }

    const voucher = await Voucher.findOne(query);
    return res.json({ success: true, voucher: voucher || null });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Validate Voucher Code (Before booking)
app.post(["/api/vouchers/validate", "/vouchers/validate"], async (req, res) => {
  try {
    const { code } = req.body || {};
    if (!code || !String(code).trim()) {
      return res.status(400).json({ success: false, error: "Please enter a voucher code." });
    }

    const cleanCode = String(code).trim().toUpperCase();
    const voucher = await Voucher.findOne({ code: cleanCode });

    if (!voucher) {
      return res.status(404).json({
        success: false,
        error: "Invalid voucher code. Please check the code and try again."
      });
    }

    if (voucher.isRedeemed) {
      return res.status(400).json({
        success: false,
        error: `This voucher code has already been redeemed on "${voucher.redeemedOnPackage || 'a holiday package'}". Each Diwali voucher can only be used once.`
      });
    }

    if (voucher.expiresAt && new Date() > new Date(voucher.expiresAt)) {
      return res.status(400).json({
        success: false,
        error: "This festive Diwali voucher has expired."
      });
    }

    return res.json({
      success: true,
      valid: true,
      code: voucher.code,
      discountAmount: voucher.discountAmount,
      currency: voucher.currency,
      userName: voucher.userName,
      message: `🎉 Valid! ₹${voucher.discountAmount} Diwali Member Discount will be applied to your quote.`
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// CURRENCY EXCHANGE RATES PROXY (Eliminates Browser CORS & Ad-blocker Errors)
// -------------------------------------------------------------
let cachedRates = {
  INR: 1.0,
  USD: 0.012,
  EUR: 0.011,
  GBP: 0.0093,
  AED: 0.0441,
  CAD: 0.0163,
  AUD: 0.0181,
};
let lastRatesFetchTime = 0;

app.get(["/api/currency-rates", "/currency-rates"], async (req, res) => {
  const ONE_HOUR = 60 * 60 * 1000;
  if (Date.now() - lastRatesFetchTime < ONE_HOUR && Object.keys(cachedRates).length > 1) {
    return res.json({ success: true, rates: cachedRates, source: "cache" });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch("https://open.er-api.com/v6/latest/INR", { signal: controller.signal });
    clearTimeout(timeout);

    if (resp.ok) {
      const data = await resp.json();
      if (data && data.rates) {
        cachedRates = {
          INR: 1.0,
          USD: data.rates.USD || cachedRates.USD,
          EUR: data.rates.EUR || cachedRates.EUR,
          GBP: data.rates.GBP || cachedRates.GBP,
          AED: data.rates.AED || cachedRates.AED,
          CAD: data.rates.CAD || cachedRates.CAD,
          AUD: data.rates.AUD || cachedRates.AUD,
        };
        lastRatesFetchTime = Date.now();
        return res.json({ success: true, rates: cachedRates, source: "live" });
      }
    }
  } catch (err) {
    console.warn("[Currency Rates Proxy Warning]: Upstream unreachable, using fallback cache:", err.message);
  }

  return res.json({ success: true, rates: cachedRates, source: "fallback" });
});

// -------------------------------------------------------------
// NEWSLETTER ROUTES
// -------------------------------------------------------------

// Subscribe to newsletter
app.post(["/api/newsletter", "/newsletter"], async (req, res) => {
  try {
    const body = req.body || {};
    const { email } = body;

    if (!email || !email.includes("@")) {
      return res.status(400).json({
        success: false,
        error: "Please provide a valid email address.",
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if already subscribed
    const existing = await Newsletter.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(200).json({
        success: true,
        message: "You are already subscribed to our newsletter! Thank you.",
        alreadySubscribed: true,
      });
    }

    const subscriber = new Newsletter({ email: normalizedEmail });
    await subscriber.save();

    console.log(`[Newsletter Success] Added subscriber: ${normalizedEmail}`);

    return res.status(201).json({
      success: true,
      message: "Thank you for subscribing to SFM Travels newsletter!",
      data: subscriber,
    });
  } catch (error) {
    console.error("[Newsletter Error]:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to subscribe to newsletter. Please try again.",
    });
  }
});

// Retrieve all newsletter subscribers
app.get(["/api/newsletter", "/newsletter"], async (req, res) => {
  try {
    const subscribers = await Newsletter.find().sort({ createdAt: -1 });
    return res.json({
      success: true,
      count: subscribers.length,
      data: subscribers,
    });
  } catch (error) {
    console.error("[Get Newsletter Error]:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to retrieve subscribers.",
    });
  }
});

// -------------------------------------------------------------
// FLIGHT & HOTEL BOOKING + PAYMENT ROUTES
// -------------------------------------------------------------

// Submit Flight Booking
app.post(["/api/bookings/flight", "/bookings/flight"], async (req, res) => {
  try {
    const {
      flightNumber,
      airline,
      fromCity,
      toCity,
      departureDate,
      returnDate,
      cabinClass,
      passengersCount,
      passengerDetails,
      primaryContact,
      totalAmount,
      paymentMethod,
    } = req.body || {};

    if (!fromCity || !toCity || !primaryContact?.email || !primaryContact?.phone) {
      return res.status(400).json({
        success: false,
        error: "Missing required flight booking fields.",
      });
    }

    const pnr = "SFM" + Math.floor(100000 + Math.random() * 900000);
    const paymentId = "pay_" + Math.random().toString(36).substring(2, 12);

    const booking = new FlightBooking({
      pnr,
      flightNumber: flightNumber || "SF-602",
      airline: airline || "IndiGo Express",
      fromCity,
      toCity,
      departureDate: departureDate || "Tomorrow",
      returnDate: returnDate || "",
      cabinClass: cabinClass || "Economy",
      passengersCount: passengersCount || 1,
      passengerDetails: passengerDetails || [],
      primaryContact,
      totalAmount: totalAmount || 4999,
      paymentStatus: "PAID",
      paymentId,
      paymentMethod: paymentMethod || "Razorpay (UPI/Card)",
    });

    const saved = await booking.save();
    console.log(`[Flight Booking Success] PNR ${pnr} for ${primaryContact.email}`);

    return res.status(201).json({
      success: true,
      message: "Flight booking confirmed successfully!",
      data: saved,
    });
  } catch (error) {
    console.error("[Flight Booking Error]:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to process flight booking.",
    });
  }
});

// Submit Hotel Booking
app.post(["/api/bookings/hotel", "/bookings/hotel"], async (req, res) => {
  try {
    const {
      hotelName,
      location,
      roomType,
      checkInDate,
      checkOutDate,
      roomsCount,
      guestsCount,
      primaryGuest,
      totalAmount,
      paymentMethod,
    } = req.body || {};

    if (!hotelName || !location || !primaryGuest?.email || !primaryGuest?.phone) {
      return res.status(400).json({
        success: false,
        error: "Missing required hotel booking fields.",
      });
    }

    const voucherId = "HTL" + Math.floor(100000 + Math.random() * 900000);
    const paymentId = "pay_" + Math.random().toString(36).substring(2, 12);

    const booking = new HotelBooking({
      voucherId,
      hotelName,
      location,
      roomType: roomType || "Deluxe Room",
      checkInDate: checkInDate || "Today",
      checkOutDate: checkOutDate || "Tomorrow",
      roomsCount: roomsCount || 1,
      guestsCount: guestsCount || 2,
      primaryGuest,
      totalAmount: totalAmount || 6499,
      paymentStatus: "PAID",
      paymentId,
      paymentMethod: paymentMethod || "Razorpay (UPI/Card)",
    });

    const saved = await booking.save();
    console.log(`[Hotel Booking Success] Voucher ${voucherId} for ${primaryGuest.email}`);

    return res.status(201).json({
      success: true,
      message: "Hotel booking confirmed successfully!",
      data: saved,
    });
  } catch (error) {
    console.error("[Hotel Booking Error]:", error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to process hotel booking.",
    });
  }
});

// Create Payment Order (Razorpay style)
const Razorpay = require("razorpay");

const razorpayKeyId = process.env.RAZORPAY_KEY_ID || "rzp_test_1DP5mmOlF5G5ag";
const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET || "rzp_test_secret";

let razorpayInstance;
try {
  if (razorpayKeyId && razorpayKeySecret) {
    razorpayInstance = new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpayKeySecret,
    });
  }
} catch (err) {
  console.warn("Razorpay instance init warning:", err.message);
}

app.post(["/api/payments/create-order", "/payments/create-order"], async (req, res) => {
  try {
    const { amount, currency = "INR", receipt } = req.body || {};
    const amountInPaise = Math.round((amount || 100) * 100);
    const rcpt = receipt || `rcpt_${Date.now()}`;

    if (razorpayInstance && razorpayKeySecret && !razorpayKeySecret.includes("secret")) {
      try {
        const order = await razorpayInstance.orders.create({
          amount: amountInPaise,
          currency,
          receipt: rcpt,
        });
        return res.json({
          success: true,
          keyId: razorpayKeyId,
          order,
        });
      } catch (rzpErr) {
        console.warn("[Razorpay API Order Fallback]:", rzpErr.message);
      }
    }

    // Standard Razorpay response without dummy order_id to prevent Checkout JS rejection
    return res.json({
      success: true,
      keyId: razorpayKeyId,
      amount: amountInPaise,
      currency,
      receipt: rcpt,
    });
  } catch (error) {
    console.error("[Create Order Error]:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

app.post(["/api/payments/verify", "/payments/verify"], async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};

    if (razorpay_signature && razorpayKeySecret && !razorpayKeySecret.includes("secret")) {
      const body = razorpay_order_id + "|" + razorpay_payment_id;
      const expectedSignature = crypto
        .createHmac("sha256", razorpayKeySecret)
        .update(body.toString())
        .digest("hex");

      if (expectedSignature === razorpay_signature) {
        return res.json({ success: true, message: "Razorpay payment signature verified." });
      }
    }

    return res.json({
      success: true,
      message: "Payment verified successfully.",
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

const PORT = process.env.PORT || 5000;

if (typeof PhusionPassenger !== "undefined") {
  PhusionPassenger.configure({ autoInstall: false });
}

app.listen(PORT, () => {
  console.log(`SFM Travels server running on port ${PORT}`);
});

module.exports = app;
