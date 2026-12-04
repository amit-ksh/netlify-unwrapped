import { getDatabase } from "@netlify/database";

const connection = getDatabase();
if (connection.driver !== "server") throw new Error("Wishlist Unwrap requires the Netlify Server database driver");

export const db = connection;

// shortcut: Netlify Dev shares one PGlite session across clients, remove once it isolates transactions by connection.
if (process.env.NETLIFY_DEV === "true") db.pool.options.max = 1;

export interface QueryClient {
  query<Row = never>(statement: string, values?: unknown[]): Promise<{ rows: Row[] }>;
}

interface Client extends QueryClient {
  release(error?: Error): void;
}

export const pool: QueryClient & { connect(): Promise<Client>; end(): Promise<void> } = db.pool;
db.pool.on("error", (error: Error) => console.error("Wishlist database connection lost", error.name));

export async function transaction<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      discard = rollbackError instanceof Error ? rollbackError : new Error("Database rollback failed");
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
