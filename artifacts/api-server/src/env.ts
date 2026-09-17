import { config as loadDotenv } from "dotenv";
import path from "node:path";
import { assertEnvironment } from "./lib/config";

// Prefer a .env at the workspace root; fall back to the process working
// directory so the API can be run directly from anywhere.
loadDotenv({ path: path.resolve(import.meta.dirname, "../../../.env") });
loadDotenv();

assertEnvironment();
