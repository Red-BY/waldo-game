# Waldo Game

A timed hide-and-seek picture game: find every character hidden in a large illustration, then race for the fastest time on a public leaderboard.

[![CI](https://github.com/Red-BY/waldo-game/actions/workflows/ci.yml/badge.svg)](https://github.com/Red-BY/waldo-game/actions/workflows/ci.yml)

**Live demo: [waldo-game-ys0u.onrender.com](https://waldo-game-ys0u.onrender.com)**

> The demo runs on Render's free tier, which sleeps when idle. The first load can take about a minute while it wakes up.

<!-- Screenshots: save captures to docs/images/ (see the shot list below), then uncomment.
![A Board with the character picker open](docs/images/board.png)
![The Leaderboard for a Board](docs/images/leaderboard.png)
![Playing a Game from start to Leaderboard](docs/images/demo.gif)
-->

<details>
<summary>Shot list (for the maintainer)</summary>

| File | What to capture |
| --- | --- |
| `docs/images/board.png` | A Board mid-Game: the timer running, one character already found, and the character picker open at a clicked point. |
| `docs/images/leaderboard.png` | The Leaderboard for the Space Board with several Scores, fastest first. |
| `docs/images/demo.gif` | About 15–20 seconds: start a Game, make one wrong Guess and the correct ones, reach the victory screen, enter a Player Name, land on the Leaderboard. |

Capture at a desktop width (about 1280px) so the illustration stays legible, and keep the GIF under about 5 MB so GitHub renders it inline.

</details>

## Tech stack

- **Client:** React 19, TypeScript, Vite, React Router, Tailwind CSS, shadcn/ui
- **Server:** Node.js 24, Express 5, TypeScript, Prisma 7
- **Database:** PostgreSQL ([Neon](https://neon.tech) in production), also storing sessions
- **Tooling:** Vitest, Supertest, oxlint, GitHub Actions, Docker
- **Hosting:** Render (one web service for the API and the built client)

## Architecture

```mermaid
flowchart LR
    Browser["React client<br/>(Vite build)"]
    API["Express API<br/>(Node.js)"]
    DB[("PostgreSQL<br/>Neon in production")]

    Browser -- "JSON over /api<br/>+ session cookie" --> API
    API -- "Prisma<br/>Boards, Character Locations, Scores" --> DB
    API -- "connect-pg-simple<br/>sessions" --> DB
```

In production a single Express process serves both the API and the built React client from one origin, so the session cookie needs no CORS setup. In development, Vite's dev server proxies `/api` and `/images` to Express.

Sessions live in Postgres, not in memory, so a player's Game survives server restarts and the free tier's sleeps.

## How it works

The terms in **bold** come from the project's [glossary](GLOSSARY.md).

- **Board**: one illustration and the characters hidden in it. Each character has a **Character Location**, a rectangle on the Board.
- **Checking a Guess (hit detection).** When a player clicks a point and picks a name, the client sends a **Guess** to the server. The server checks whether the point lies inside that character's Character Location. Character Locations never reach the browser, so they can't be read from the page source or network traffic.
- **Server-measured time (anti-tamper timing).** Opening a Board starts a **Game**, and the server records the start time in the player's session. The Game can be completed only once every character on the Board has been found by a correct Guess. The server then stops the clock. The client shows a timer, but never reports a time.
- **One Score per Game.** A **Score** is the elapsed time the server measured for a completed Game. The player submits only a **Player Name**, which is checked for length and profanity. Each Game has a unique id, and the database accepts at most one Score per id, so no Game can be submitted twice.
- **Leaderboard**: one Board's Scores, fastest first.

## Testing

The server has two kinds of tests, both run with Vitest:

- **Unit tests** cover the game rules, Player Name validation, and the test-database guard (`*.test.ts` outside `server/tests/integration/`).
- **Integration tests** drive the real Express app in-process with Supertest against a real Postgres database (`server/tests/integration/`): listing Boards, playing a Game and checking Guesses, and submitting Scores to the Leaderboard.

The integration tests migrate and wipe their database, so they refuse to run against any database whose name doesn't contain `test`.

After the server setup under [Running locally](#with-pnpm-and-a-local-postgres):

```sh
cd server
cp .env.test.example .env.test   # then point DATABASE_URL at a database named like waldo_test
pnpm test                        # everything
pnpm test:unit                   # unit tests only, no database needed
pnpm test:integration            # integration tests only
```

CI runs lint, typecheck, and build for the client, and lint, typecheck, and the full test suite for the server against a Postgres service container. See [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

## Running locally

### With Docker

You need Docker with Compose.

```sh
docker compose up
```

Then play at <http://localhost:8080>. This builds the app, starts Postgres, runs the migrations and seed data, and serves the client and API together.

Compose publishes Postgres on host port `5433` so it doesn't clash with a local Postgres (set `POSTGRES_PORT` to change it). On a fresh volume it also creates a `waldo_test` database for the integration tests (on an older volume, `docker compose down -v` recreates it but deletes its data). To use it, set this line in `server/.env.test`:

```sh
DATABASE_URL="postgresql://waldo:waldo@localhost:5433/waldo_test"
```

### With pnpm and a local Postgres

You need Node.js 24, a running PostgreSQL, and pnpm. Each package's `package.json` pins the pnpm version, and `corepack enable` installs it.

```sh
corepack enable
createdb waldo
createdb waldo_test   # only for the integration tests
```

**Server** (API on <http://localhost:8080>):

```sh
cd server
pnpm install
cp .env.example .env              # then set DATABASE_URL for your Postgres
pnpm exec prisma generate
pnpm exec prisma migrate deploy
pnpm seed
pnpm start
```

**Client** (in a second terminal, then open <http://localhost:5173>):

```sh
cd client
pnpm install
pnpm dev
```

## Project structure

```text
client/            React app (pages, UI components)
server/
  app.ts           Express app; server.ts starts it
  routes/          /api/boards, /api/game, /api/scores
  controllers/     Request handling
  lib/             Game rules, Player Name rules, database access, sessions
  prisma/          Schema, migrations, seed data (Boards and Character Locations)
  tests/           Integration tests and their database harness
compose.yaml       Local stack: Postgres + app
Dockerfile         One image: built client served by the API
render.yaml        Render Blueprint for production
GLOSSARY.md        Domain language
```

## Disclaimer

This is a non-commercial fan project, built for learning. *Where's Waldo?* and its artwork and characters are © their respective owners. This project is not affiliated with or endorsed by them.
