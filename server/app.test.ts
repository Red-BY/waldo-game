import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("createApp", () => {
	// A session pool that is never connected to: an unknown route never loads a session.
	const pool = new pg.Pool({ connectionString: "postgres://unused@127.0.0.1:1/unused" });

	afterAll(() => pool.end());

	it("builds an app the caller can serve in-process", async () => {
		const app = createApp({ isProduction: false, pool });
		const server = app.listen(0);
		try {
			await new Promise<void>((resolve) => server.once("listening", resolve));
			const { port } = server.address() as AddressInfo;

			const response = await fetch(`http://127.0.0.1:${port}/api/no-such-route`);

			expect(response.status).toBe(404);
		} finally {
			await new Promise((resolve) => server.close(resolve));
		}
	});
});
