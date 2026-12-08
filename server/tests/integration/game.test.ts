import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { pool } from "../../lib/pool.js";
import { prisma } from "../../lib/prisma.js";

const app = createApp({ isProduction: false, pool });

const BEACH = 1;
const SPACE = 2;
const CITY = 3;

/** Character Locations shared by every Board (City adds Wenda); Odlaw's corners are given in reverse order on purpose. */
const characterLocations = [
	{ characterName: "Waldo", x1: 10, y1: 20, x2: 30, y2: 40 },
	{ characterName: "Odlaw", x1: 80, y1: 90, x2: 60, y2: 70 },
	{ characterName: "Wizard", x1: 100, y1: 100, x2: 120, y2: 130 },
];

beforeEach(async () => {
	// Fake only Date: faking every timer would stall the Postgres client and Supertest.
	vi.useFakeTimers({ toFake: ["Date"] });
	for (const [id, name] of [[BEACH, "Beach"], [SPACE, "Space"]] as const) {
		await prisma.board.create({
			data: { id, name, image: "Game1.jpg", characterLocations: { create: characterLocations } },
		});
	}
	await prisma.board.create({
		data: {
			id: CITY,
			name: "City",
			image: "Game1.jpg",
			characterLocations: { create: [...characterLocations, { characterName: "Wenda", x1: 200, y1: 200, x2: 220, y2: 220 }] },
		},
	});
});

afterEach(() => {
	vi.useRealTimers();
});

describe("GET /api/game/:boardNumber (starting a Game)", () => {
	it("returns the Board's character names and image", async () => {
		const response = await request(app).get(`/api/game/${BEACH}`);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			characters: ["Odlaw", "Waldo", "Wizard"],
			image: "/images/Game1.jpg",
		});
	});

	it("returns every character name on a Board with four Character Locations", async () => {
		const response = await request(app).get(`/api/game/${CITY}`);

		expect(response.status).toBe(200);
		expect(response.body.characters).toEqual(["Odlaw", "Waldo", "Wenda", "Wizard"]);
	});

	it("refuses an invalid Board id", async () => {
		const response = await request(app).get("/api/game/not-a-board");

		expect(response.status).toBe(400);
	});

	it("reports an unknown Board as not found", async () => {
		const response = await request(app).get("/api/game/999");

		expect(response.status).toBe(404);
	});
});

function guess(agent: request.Agent, boardNumber: number, body: object) {
	return agent.post(`/api/game/${boardNumber}/check`).send(body);
}

describe("POST /api/game/:boardNumber/check (a Guess)", () => {
	it.each([
		{ where: "inside", x: 20, y: 30 },
		{ where: "on the top-left corner", x: 10, y: 20 },
		{ where: "on the bottom-right corner", x: 30, y: 40 },
		{ where: "on the left edge", x: 10, y: 30 },
		{ where: "on the bottom edge", x: 20, y: 40 },
	])("a Guess $where the Character Location is correct", async ({ x, y }) => {
		const response = await guess(request.agent(app), BEACH, { characterName: "Waldo", x, y });

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ found: true });
	});

	it("a Guess inside a Character Location given with reversed corners is correct", async () => {
		const response = await guess(request.agent(app), BEACH, { characterName: "Odlaw", x: 70, y: 80 });

		expect(response.body).toEqual({ found: true });
	});

	it.each([
		{ where: "just left of", x: 9.99, y: 30 },
		{ where: "just below", x: 20, y: 40.01 },
		{ where: "far from", x: 500, y: 500 },
	])("a Guess $where the Character Location is wrong", async ({ x, y }) => {
		const response = await guess(request.agent(app), BEACH, { characterName: "Waldo", x, y });

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ found: false });
	});

	it("a Guess naming a different character at that point is wrong", async () => {
		const response = await guess(request.agent(app), BEACH, { characterName: "Odlaw", x: 20, y: 30 });

		expect(response.body).toEqual({ found: false });
	});

	it.each([
		{ problem: "a missing character name", body: { x: 20, y: 30 } },
		{ problem: "a blank character name", body: { characterName: "   ", x: 20, y: 30 } },
		{ problem: "a non-numeric x", body: { characterName: "Waldo", x: "20", y: 30 } },
		{ problem: "a non-numeric y", body: { characterName: "Waldo", x: 20, y: "30" } },
		// JSON has no NaN: a client sending NaN puts null on the wire.
		{ problem: "a NaN coordinate", body: { characterName: "Waldo", x: NaN, y: 30 } },
		{ problem: "a missing y", body: { characterName: "Waldo", x: 20 } },
	])("refuses a Guess with $problem", async ({ body }) => {
		const response = await guess(request.agent(app), BEACH, body);

		expect(response.status).toBe(400);
	});

	it("refuses a Guess with an Infinity coordinate", async () => {
		// JSON has no Infinity literal, but an overflowing number such as 1e999 parses to Infinity.
		const response = await request(app)
			.post(`/api/game/${BEACH}/check`)
			.set("Content-Type", "application/json")
			.send('{"characterName":"Waldo","x":1e999,"y":30}');

		expect(response.status).toBe(400);
		expect(response.body).toEqual({ error: "Invalid coordinates" });
	});
});

/** Points inside each character's Character Location. */
const pointsInsideCharacterLocations = {
	Waldo: { x: 20, y: 30 },
	Odlaw: { x: 70, y: 80 },
	Wizard: { x: 110, y: 115 },
	Wenda: { x: 210, y: 210 },
};

async function findCharacters(agent: request.Agent, boardNumber: number, names: (keyof typeof pointsInsideCharacterLocations)[]) {
	for (const characterName of names) {
		const response = await guess(agent, boardNumber, { characterName, ...pointsInsideCharacterLocations[characterName] });
		expect(response.body).toEqual({ found: true });
	}
}

function complete(agent: request.Agent, boardNumber: number) {
	return agent.post(`/api/game/${boardNumber}/complete`);
}

describe("POST /api/game/:boardNumber/complete (completing a Game)", () => {
	it("refuses while any character is still hidden", async () => {
		const agent = request.agent(app);
		await agent.get(`/api/game/${BEACH}`);
		await findCharacters(agent, BEACH, ["Waldo", "Odlaw"]);

		const response = await complete(agent, BEACH);

		expect(response.status).toBe(400);
		// Same Game, now with nothing hidden: proves the refusal was about the hidden character.
		await findCharacters(agent, BEACH, ["Wizard"]);
		expect((await complete(agent, BEACH)).status).toBe(200);
	});

	it("on a Board with four Character Locations, refuses after three are found and completes once all four are", async () => {
		const agent = request.agent(app);
		await agent.get(`/api/game/${CITY}`);
		await findCharacters(agent, CITY, ["Odlaw", "Waldo", "Wenda"]);

		expect((await complete(agent, CITY)).status).toBe(400);

		await findCharacters(agent, CITY, ["Wizard"]);
		expect((await complete(agent, CITY)).status).toBe(200);
	});

	it("returns the Score, the exact server-measured elapsed time, once every character is found", async () => {
		const agent = request.agent(app);
		const startedAt = Date.now();
		await agent.get(`/api/game/${BEACH}`);

		vi.setSystemTime(startedAt + 10_000);
		await findCharacters(agent, BEACH, ["Waldo", "Odlaw"]);
		vi.setSystemTime(startedAt + 42_000);
		await findCharacters(agent, BEACH, ["Wizard"]);

		const response = await complete(agent, BEACH);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ elapsedMs: 42_000 });
	});

	it("returns the same Score when completed again, as the clock stays stopped", async () => {
		const agent = request.agent(app);
		const startedAt = Date.now();
		await agent.get(`/api/game/${BEACH}`);
		await findCharacters(agent, BEACH, ["Waldo", "Odlaw", "Wizard"]);
		vi.setSystemTime(startedAt + 42_000);
		await complete(agent, BEACH);

		vi.setSystemTime(startedAt + 60_000);
		const response = await complete(agent, BEACH);

		expect(response.status).toBe(200);
		expect(response.body).toEqual({ elapsedMs: 42_000 });
	});

	it("refuses to complete a different Board from the one being played", async () => {
		const agent = request.agent(app);
		await agent.get(`/api/game/${BEACH}`);
		await findCharacters(agent, BEACH, ["Waldo", "Odlaw", "Wizard"]);

		const response = await complete(agent, SPACE);

		expect(response.status).toBe(400);
		expect((await complete(agent, BEACH)).status).toBe(200);
	});
});
