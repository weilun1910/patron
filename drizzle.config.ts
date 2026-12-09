import "./src/core/env";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  dbCredentials: { url: process.env.DATABASE_URL! },
  strict: false,
  verbose: false,
});
