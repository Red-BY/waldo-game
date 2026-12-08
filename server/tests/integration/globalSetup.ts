import { execFileSync } from "node:child_process";
import path from "node:path";
import { loadTestEnv } from "../testDatabase.js";

/** Runs once before the integration suite: refuses non-test databases, then brings the schema up to date. */
export default function setup() {
	const env = loadTestEnv();
	// Test workers start after this and inherit the environment, so they connect to the test database too.
	Object.assign(process.env, env);
	const serverDir = path.join(import.meta.dirname, "..", "..");
	execFileSync(path.join(serverDir, "node_modules", ".bin", "prisma"), ["migrate", "deploy"], {
		cwd: serverDir,
		env: process.env,
		stdio: "inherit",
	});
}
