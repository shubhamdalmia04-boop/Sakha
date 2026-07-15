// Sakha root resolution imports fs through this facade so tests can replace
// filesystem behavior without mocking node:fs globally.
export { default as openSakhaRootFsSync } from "node:fs";
export { default as openSakhaRootFs } from "node:fs/promises";
