import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { pool } from "../../lib/pool.js";
import { prisma } from "../../lib/prisma.js";

const app = createApp({ isProduction: false, pool });

describe("GET /api/boards", () => {
	it("lists every Board, sorted by name", async () => {
		await prisma.board.createMany({
			data: [
				{ id: 7, name: "Space", image: "Game1.jpg" },
				{ id: 3, name: "Beach", image: "Beach.jpg" },
			],
		});

		const response = await request(app).get("/api/boards");

		expect(response.status).toBe(200);
		expect(response.body).toEqual([
			{ id: 3, name: "Beach" },
			{ id: 7, name: "Space" },
		]);
	});

	it("returns no Boards when none exist, as tables are cleared between tests", async () => {
		const response = await request(app).get("/api/boards");

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});
});
