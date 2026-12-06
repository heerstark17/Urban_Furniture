require("dotenv").config();

const { Pool, types } = require("pg");

// SQL DATE columns are calendar dates, not instants. Returning them as plain
// YYYY-MM-DD strings keeps them from drifting across server/browser timezones.
types.setTypeParser(1082, (value) => value);

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: "urban-furniture-api",
});

pool.on("error", (error) => {
  console.error("[db] unexpected idle client error:", error.message);
});

async function connectDB({ retries = 5, delayMs = 1_000 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      console.log("PostgreSQL connected");
      return;
    } catch (error) {
      if (attempt === retries) {
        throw new Error(`PostgreSQL connection failed: ${error.message}`, { cause: error });
      }
      console.warn(`[db] connection attempt ${attempt} failed, retrying...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}

async function withTransaction(handler) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await handler(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("[db] rollback failed:", rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  connectDB,
  withTransaction,
};
