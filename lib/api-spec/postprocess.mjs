import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const targets = [
  resolve(here, "../api-zod/src/generated/api.ts"),
  resolve(here, "../api-client-react/src/generated/api.ts"),
];

const replacements = [
  ["zod.email(", "zod.string().email("],
  ["zod.int(", "zod.number().int("],
];

let changedAny = false;
for (const target of targets) {
  const source = readFileSync(target, "utf8");
  let next = source;
  for (const [from, to] of replacements) {
    next = next.split(from).join(to);
  }
  if (next !== source) {
    writeFileSync(target, next, "utf8");
    console.log(`postprocess: rewrote ${target}`);
    changedAny = true;
  }
}

if (!changedAny) {
  console.log("postprocess: no changes needed");
}