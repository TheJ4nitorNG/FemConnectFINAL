import dns from "dns";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

// Render does not support outbound IPv6; always prefer IPv4 DNS results
dns.setDefaultResultOrder("ipv4first");

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

const isLocalDb =
  process.env.DATABASE_URL.includes("localhost") ||
  process.env.DATABASE_URL.includes("127.0.0.1");

try {
  const parsed = new URL(process.env.DATABASE_URL);
  console.log(`[db] connecting to host=${parsed.hostname} port=${parsed.port || "5432"}`);
} catch {
  console.warn("[db] DATABASE_URL could not be parsed as URL");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ...(isLocalDb ? {} : { ssl: { rejectUnauthorized: false } }),
});
export const db = drizzle(pool, { schema });
