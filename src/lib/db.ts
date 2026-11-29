import "server-only";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

declare global {
  var __readsPool: Pool | undefined;
}

function createPool() {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured");
  // Serverless functions each hold a few connections; use the provider's pooled URL in production.
  return new Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000 });
}

function pool(): Pool {
  if (!globalThis.__readsPool) globalThis.__readsPool = createPool();
  return globalThis.__readsPool;
}

/** Parameterised query. Never interpolate user input into `text`. */
export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
