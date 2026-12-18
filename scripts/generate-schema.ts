import { mkdirSync, writeFileSync } from "node:fs";
import { generateDotJsonSchema } from "../src/config/schema.ts";

mkdirSync("schemas", { recursive: true });
writeFileSync(
  "schemas/dot.schema.json",
  `${JSON.stringify(generateDotJsonSchema(), null, 2)}\n`,
  "utf8",
);
