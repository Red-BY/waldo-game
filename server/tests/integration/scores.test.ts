import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { pool } from "../../lib/pool.js";
import { prisma } from "../../lib/prisma.js";

const app = createApp({ isProduction: false, pool });

const BEACH = 1;
const SPACE = 2;

/** Character Locations shared by both Boards. */
const characterLocations = [
	{ characterName: "Waldo", x1: 10, y1: 20, x2: 30, y2: 40 },
	{ characterName: "Odlaw", x1: 60, y1: 70, x2: 80, y2: 90 },
];

/** Points inside each character's Character Location. */
const pointsInsideCharacterLocations = {
	Waldo: { x: 20, y: 30 },
	Odlaw: { x: 70, y: 80 },
};

beforeEach(async () => {
	// Fake only Date: faking every timer would stall the Postgres client and Supertest.
	vi.useFakeTimers({ toFake: ["Date"] });
	for (const [id, name] of [[BEACH, "Beach"], [SPACE, "Space"]] as const) {
		await prisma.board.create({
			data: { id, name, image: "Game1.jpg", characterLocations: { create: characterLocations } },
		});
	}
});

afterEach(() => {
	vi.useRealTimers();
});

/** Plays a whole Game on a Board, finding every character, so it completes after exactly elapsedMs. */
async function completeGame(agent: request.Agent, boardNumber: number, elapsedMs: number) {
	const startedAt = Date.now();
	await agent.get(`/api/game/${boardNumber}`);
	for (const [characterName, point] of Object.entries(pointsInsideCharacterLocations)) {
		const guess = await agent.post(`/api/game/${boardNumber}/check`).send({ characterName, ...point });
		expect(guess.body).toEqual({ found: true });
	}
	vi.setSystemTime(startedAt + elapsedMs);
	const response = await agent.post(`/api/game/${boardNumber}/complete`);
	expect(response.body).toEqual({ elapsedMs });
}

function submitScore(agent: request.Agent, body: object) {
	return agent.post("/api/scores").send(body);
}

function getLeaderboard(query: object) {
	return request(app).get("/api/scores").query(query);
}

describe("POST /api/scores (submitting a Score)", () => {
	it("refuses when the player has no completed Game", async () => {
		const agent = request.agent(app);
		await agent.get(`/api/game/${BEACH}`);

		const response = await submitScore(agent, { name: "Ada" });

		expect(response.status).toBe(409);
	});

	it("records the server-measured elapsed time as the Score, ignoring any score in the request", async () => {
		const agent = request.agent(app);
		await completeGame(agent, BEACH, 42_000);

		const response = await submitScore(agent, { name: "Ada", score: 1 });

		expect(response.status).toBe(201);
		expect(response.body).toMatchObject({ playerName: "Ada", score: 42_000 });
		expect((await getLeaderboard({ boardId: BEACH })).body).toMatchObject([{ playerName: "Ada", score: 42_000 }]);
	});

	it("refuses a second Score for the same Game", async () => {
		const agent = request.agent(app);
		await completeGame(agent, BEACH, 42_000);
		await submitScore(agent, { name: "Ada" });

		const response = await submitScore(agent, { name: "Ada again" });

		expect(response.status).toBe(409);
		expect((await getLeaderboard({ boardId: BEACH })).body).toHaveLength(1);
	});

	it.each([
		{ problem: "missing", body: {} },
		{ problem: "blank", body: { name: "   " } },
		{ problem: "longer than 20 characters", body: { name: "A".repeat(21) } },
		{ problem: "profane", body: { name: "fuck" } },
		{ problem: "profane when spaced out", body: { name: "f u c k" } },
	])("refuses a Player Name that is $problem", async ({ body }) => {
		const agent = request.agent(app);
		await completeGame(agent, BEACH, 42_000);

		const response = await submitScore(agent, body);

		expect(response.status).toBe(400);
		// The Game's Score is still unrecorded, so a valid Player Name can claim it.
		expect((await submitScore(agent, { name: "Ada" })).status).toBe(201);
	});

	it("accepts a Player Name of exactly 20 characters", async () => {
		const agent = request.agent(app);
		await completeGame(agent, BEACH, 42_000);

		const response = await submitScore(agent, { name: "A".repeat(20) });

		expect(response.status).toBe(201);
	});
});

async function recordScore(boardNumber: number, name: string, elapsedMs: number) {
	const agent = request.agent(app);
	await completeGame(agent, boardNumber, elapsedMs);
	expect((await submitScore(agent, { name })).status).toBe(201);
}

describe("GET /api/scores?boardId= (a Board's Leaderboard)", () => {
	it("lists only that Board's Scores, fastest first, keeping ties in submission order", async () => {
		await recordScore(BEACH, "Slow", 90_000);
		await recordScore(BEACH, "Tie first", 50_000);
		await recordScore(SPACE, "Other Board", 10_000);
		await recordScore(BEACH, "Fastest", 30_000);
		await recordScore(BEACH, "Tie second", 50_000);

		const response = await getLeaderboard({ boardId: BEACH });

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject([
			{ playerName: "Fastest", score: 30_000 },
			{ playerName: "Tie first", score: 50_000 },
			{ playerName: "Tie second", score: 50_000 },
			{ playerName: "Slow", score: 90_000 },
		]);
		expect(response.body).toHaveLength(4);
	});

	it("lists no Scores for a Board with no completed Game", async () => {
		const response = await getLeaderboard({ boardId: BEACH });

		expect(response.status).toBe(200);
		expect(response.body).toEqual([]);
	});

	it.each([
		{ problem: "missing", query: {} },
		{ problem: "not a number", query: { boardId: "not-a-board" } },
		{ problem: "zero", query: { boardId: "0" } },
		{ problem: "fractional", query: { boardId: "1.5" } },
		{ problem: "blank", query: { boardId: "" } },
	])("refuses a Board id that is $problem", async ({ query }) => {
		const response = await getLeaderboard(query);

		expect(response.status).toBe(400);
	});
});
