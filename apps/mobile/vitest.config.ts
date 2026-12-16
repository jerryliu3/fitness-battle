import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const mobileRoot = path.dirname(fileURLToPath(import.meta.url));
const reactNativeShim = path.resolve(mobileRoot, "vitest/react-native-shim.ts");

export default defineConfig({
  resolve: {
    alias: { "react-native": reactNativeShim },
  },
  esbuild: { jsx: "automatic" },
  plugins: [
    {
      name: "stub-react-native",
      enforce: "pre",
      resolveId(source) {
        if (source === "react-native" || source.startsWith("react-native/")) {
          return reactNativeShim;
        }
      },
      load(id) {
        if (/[\\/]react-native[\\/]index\.js$/.test(id)) {
          return `export * from ${JSON.stringify(reactNativeShim)};`;
        }
      },
    },
    {
      name: "stub-assets",
      load(id) {
        if (/\.(png|jpg|jpeg|gif|webp)$/.test(id)) {
          return "export default 1; module.exports = 1;";
        }
      },
    },
  ],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./vitest/react-native-resolve-hook.ts", "./vitest.setup.ts"],
    fileParallelism: false,
    ...(process.env.CI ? { cache: false } : {}),
    server: {
      deps: {
        inline: [/^react-native$/],
      },
    },
  },
  ssr: {
    noExternal: [/^react-native$/],
  },
});