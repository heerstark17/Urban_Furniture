require("dotenv").config();

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { pool, connectDB } = require("./config/db");
const { authenticateToken, requireRole } = require("./middleware/authMiddleware");
const {
  requestContext,
  notFoundHandler,
  errorHandler,
} = require("./middleware/errorMiddleware");

const authRoutes = require("./routes/authRoutes");
const contactRoutes = require("./routes/contactRoutes");
const productRoutes = require("./routes/productRoutes");
const chartOfAccountRoutes = require("./routes/chartOfAccountRoutes");
const taxRoutes = require("./routes/taxRoutes");
const journalRoutes = require("./routes/journalRoutes");
const analyticAccountRoutes = require("./routes/analyticAccountRoutes");
const budgetRoutes = require("./routes/budgetRoutes");
const salesOrderRoutes = require("./routes/salesOrderRoutes");
const customerInvoiceRoutes = require("./routes/customerInvoiceRoutes");
const purchaseOrderRoutes = require("./routes/purchaseOrderRoutes");
const vendorBillRoutes = require("./routes/vendorBillRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const journalEntryRoutes = require("./routes/journalEntryRoutes");
const userRoutes = require("./routes/userRoutes");
const reportRoutes = require("./routes/reportRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);

const allowedOrigins = (process.env.CORS_ORIGINS
  || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(requestContext);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const error = new Error("Origin is not allowed by CORS");
    error.statusCode = 403;
    return callback(error);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
  exposedHeaders: ["X-Request-Id", "Content-Disposition"],
  maxAge: 86_400,
}));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());

function serviceInfo() {
  return {
    status: "ok",
    service: "Urban Furniture Accounting API",
    version: process.env.npm_package_version || "1.0.0",
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

app.get("/", (req, res) => {
  res.json(serviceInfo());
});

app.get("/api/health", (req, res) => {
  res.json(serviceInfo());
});

app.get("/api/health/db", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT NOW() AS database_time");
    res.json({
      status: "ok",
      database: "connected",
      databaseTime: result.rows[0].database_time,
    });
  } catch (error) {
    next(error);
  }
});

// Kept for backwards compatibility with the original health check.
app.get("/db-test", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT NOW() AS database_time");
    res.json({ message: "PostgreSQL connected", databaseTime: result.rows[0].database_time });
  } catch (error) {
    next(error);
  }
});

app.use("/api/auth", authRoutes);

app.use("/api/contacts", authenticateToken, contactRoutes);
app.use("/api/products", authenticateToken, requireRole("admin", "accountant"), productRoutes);
app.use("/api/chart-of-accounts", authenticateToken, requireRole("admin", "accountant"), chartOfAccountRoutes);
app.use("/api/taxes", authenticateToken, requireRole("admin", "accountant"), taxRoutes);
app.use("/api/journals", authenticateToken, requireRole("admin", "accountant"), journalRoutes);
app.use("/api/analytic-accounts", authenticateToken, requireRole("admin", "accountant"), analyticAccountRoutes);
app.use("/api/budgets", authenticateToken, requireRole("admin", "accountant"), budgetRoutes);
app.use("/api/sales-orders", authenticateToken, salesOrderRoutes);
app.use("/api/invoices", authenticateToken, customerInvoiceRoutes);
app.use("/api/purchase-orders", authenticateToken, purchaseOrderRoutes);
app.use("/api/vendor-bills", authenticateToken, vendorBillRoutes);
app.use("/api/payments", authenticateToken, paymentRoutes);
app.use("/api/journal-entries", authenticateToken, requireRole("admin", "accountant"), journalEntryRoutes);
app.use("/api/users", authenticateToken, requireRole("admin", "accountant"), userRoutes);
app.use("/api/reports", authenticateToken, requireRole("admin", "accountant"), reportRoutes);
app.use("/api/dashboard", authenticateToken, requireRole("admin", "accountant"), dashboardRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 5000;

let server;
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received, shutting down gracefully...`);

  const finish = async () => {
    try {
      await pool.end();
      console.log("Database pool closed");
      process.exit(0);
    } catch (error) {
      console.error("Error while closing database pool:", error.message);
      process.exit(1);
    }
  };

  if (!server) return finish();

  server.close((error) => {
    if (error) {
      console.error("Error while closing HTTP server:", error.message);
      process.exit(1);
    }
    finish();
  });

  setTimeout(() => {
    console.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10_000).unref();
}

async function startServer() {
  await connectDB();
  server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  server.on("error", (error) => {
    console.error("HTTP server error:", error.message);
    process.exit(1);
  });

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  return server;
}

process.on("unhandledRejection", (reason) => {
  console.error("[process] unhandled rejection:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("[process] uncaught exception:", error);
  if (!server) process.exit(1);
});

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  });
}

module.exports = { app, startServer };
