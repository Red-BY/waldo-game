import { describe, expect, it } from "vitest";
import { assertTestDatabaseUrl } from "./testDatabase.js";

describe("assertTestDatabaseUrl", () => {
	it("accepts a database whose name contains 'test'", () => {
		expect(() => assertTestDatabaseUrl("postgresql://mark@localhost:5432/waldo_test")).not.toThrow();
	});

	it("rejects the dev database", () => {
		expect(() => assertTestDatabaseUrl("postgresql://mark@localhost:5432/waldo?schema=public")).toThrow(/waldo/);
	});

	it("rejects a database that only has 'test' elsewhere in the URL", () => {
		expect(() => assertTestDatabaseUrl("postgresql://test:test@test-host.example.com/neondb")).toThrow(/neondb/);
	});

	it("rejects a missing URL", () => {
		expect(() => assertTestDatabaseUrl(undefined)).toThrow(/DATABASE_URL/);
	});
});
