import { defineConfig } from "vitest/config";

const integrationTests = "tests/integration/**/*.test.ts";

export default defineConfig({
	test: {
		projects: [
			{
				test: {
					name: "unit",
					include: ["**/*.test.ts"],
					exclude: ["node_modules/**", integrationTests],
				},
			},
			{
				test: {
					name: "integration",
					include: [integrationTests],
					globalSetup: ["tests/integration/globalSetup.ts"],
					setupFiles: ["tests/integration/setup.ts"],
					// One shared database: test files must not wipe it under each other.
					fileParallelism: false,
				},
			},
		],
	},
});
