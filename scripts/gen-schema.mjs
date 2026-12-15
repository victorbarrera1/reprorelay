// Generate JSON Schema files from the Zod schemas used at runtime.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CaseSchema, ConfigSchema } from "../dist/index.js";
import { projectRoot } from "./lib.mjs";

const out = path.join(projectRoot, "schema");
fs.mkdirSync(out, { recursive: true });
const write = (name, schema, title) => {
  const json = { title, ...z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) };
  fs.writeFileSync(path.join(out, name), JSON.stringify(json, null, 2) + "\n");
  console.log(`wrote schema/${name}`);
};
write("case.schema.json", CaseSchema, "ReproRelay case (reprorelay.case/v1)");
write("config.schema.json", ConfigSchema, "ReproRelay config (reprorelay.config/v1)");
