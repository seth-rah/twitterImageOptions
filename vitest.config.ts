import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    environmentOptions: { happyDOM: { url: "https://x.com/home" } },
    include: ["test/**/*.test.ts"],
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Entry points only wire platform APIs together; the build and web-ext lint check them.
      exclude: [
        "src/extension/{background,content,main-world,messages,options}.ts",
        "src/userscript/index.ts",
      ],
      thresholds: { lines: 90, branches: 85 },
    },
  },
});
