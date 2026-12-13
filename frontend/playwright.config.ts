import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL: "http://localhost:3000" },
  webServer: [
    { command: "uv run uvicorn src.main:app --port 8000", cwd: "../backend", env: { MOCK_MODE: "1" }, url: "http://localhost:8000/health", reuseExistingServer: true },
    { command: "pnpm dev", url: "http://localhost:3000", reuseExistingServer: true },
  ],
});
