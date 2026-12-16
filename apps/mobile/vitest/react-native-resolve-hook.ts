import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const mobileRoot = path.dirname(fileURLToPath(import.meta.url));
const reactNativeShim = path.resolve(mobileRoot, "react-native-shim.ts");

// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
const nodeModule = createRequire(import.meta.url)("node:module") as any;
const resolveFilename = nodeModule._resolveFilename as (
  request: string,
  parent: unknown,
  ...rest: unknown[]
) => string;

nodeModule._resolveFilename = function (
  request: string,
  parent: unknown,
  ...rest: unknown[]
): string {
  if (
    request === "react-native" ||
    request.startsWith("react-native/") ||
    /(?:^|[\\/])react-native(?:[\\/]index\.js)?$/.test(request)
  ) {
    return resolveFilename.call(this, reactNativeShim, parent, ...rest);
  }
  return resolveFilename.call(this, request, parent, ...rest);
};