// Resolve hooks that let `node --test` run the web's TypeScript modules
// directly (Node 22.18+ strips types itself): map the "@/" path alias from
// tsconfig.json to src/ and add the ".ts"/".tsx" extension that the bundler
// resolution lets the sources leave out.
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const srcDir = fileURLToPath(new URL("../src/", import.meta.url));

function withExtension(file) {
  if (existsSync(file) && statSync(file).isFile()) return file;
  for (const ext of [".ts", ".tsx", "/index.ts"]) {
    if (existsSync(file + ext)) return file + ext;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  let file = null;
  if (specifier.startsWith("@/")) {
    file = withExtension(path.join(srcDir, specifier.slice(2)));
  } else if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL?.startsWith("file:")
  ) {
    const base = path.dirname(fileURLToPath(context.parentURL));
    file = withExtension(path.resolve(base, specifier));
  }
  if (file) return nextResolve(pathToFileURL(file).href, context);
  return nextResolve(specifier, context);
}
