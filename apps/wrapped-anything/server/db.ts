import { getDatabase } from "@netlify/database";

const connection = getDatabase();
if (connection.driver !== "server") throw new Error("Wrapped Anything requires the Netlify Server database driver");
export const db = connection;
if (process.env.NETLIFY_DEV === "true") db.pool.options.max = 1;

export interface QueryClient {
  query<Row = never>(statement: string, values?: unknown[]): Promise<{ rows: Row[] }>;
}
export const pool: QueryClient & { end(): Promise<void> } = db.pool;
