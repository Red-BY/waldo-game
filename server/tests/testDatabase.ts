import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";

/**
 * Throws unless the URL names a database with "test" in its name.
 * Integration tests migrate and wipe their database, so this keeps them off the dev and production (Neon) databases.
 */
export function assertTestDatabaseUrl(url: string | undefined): asserts url is string {
	if (!url) {
		throw new Error("DATABASE_URL is not set; integration tests need a dedicated test database (see .env.test.example).");
	}
	const databaseName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
	if (!databaseName.includes("test")) {
		throw new Error(
			`Refusing to run integration tests against database "${databaseName}": its name must contain "test".`,
		);
	}
}

/**
 * The environment integration tests run with: `.env.test` if present, else the process environment (e.g. CI).
 * DATABASE_URL_UNPOOLED is pinned to the test database so Prisma migrations can't follow it elsewhere.
 */
export function loadTestEnv(): Record<string, string> {
	const envFile = path.join(import.meta.dirname, "..", ".env.test");
	const fileEnv = fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)) : {};
	const databaseUrl = fileEnv.DATABASE_URL ?? process.env.DATABASE_URL;
	assertTestDatabaseUrl(databaseUrl);
	return { ...fileEnv, DATABASE_URL: databaseUrl, DATABASE_URL_UNPOOLED: databaseUrl };
}
