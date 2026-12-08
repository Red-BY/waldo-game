// Locally settings come from .env (if present); on Render they are real environment variables.
import "dotenv/config";
import { createApp } from "./app.js";
import { pool } from "./lib/pool.js";

const app = createApp({ isProduction: process.env.NODE_ENV === "production", pool });

const PORT = process.env.PORT || 8080;

app.listen(PORT, (error?: Error) => {
	if (error) {
		throw error;
	}
	console.log(`Express app listening on port ${PORT}!`);
});
