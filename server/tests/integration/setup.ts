import { afterAll, beforeEach } from "vitest";
import { pool } from "../../lib/pool.js";
import { assertTestDatabaseUrl } from "../testDatabase.js";

// Checked again in each worker: this is the database the tests below will wipe.
assertTestDatabaseUrl(process.env.DATABASE_URL);

beforeEach(async () => {
	const { rows } = await pool.query<{ tablename: string }>(
		`SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`,
	);
	if (rows.length > 0) {
		const tables = rows.map(({ tablename }) => `"${tablename}"`).join(", ");
		await pool.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
	}
});

afterAll(() => pool.end());
