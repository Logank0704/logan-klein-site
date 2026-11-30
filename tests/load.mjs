import { readFileSync } from "node:fs";
import { hydrate, mergeLab } from "../src/lab/lab.js";
import { mergeRipple } from "../src/injury-ripple/model.js";
const rd = (p) => JSON.parse(readFileSync(new URL("../src/" + p, import.meta.url)));
export function loadLabSync() { const meta = rd("lab/meta.json"); return hydrate(mergeLab(meta, Array.from({ length: meta.parts }, (_, i) => rd(`lab/p${i + 1}.json`)))); }
export const loadRipple = () => mergeRipple(rd("injury-ripple/core.json"), rd("injury-ripple/base.json"), rd("injury-ripple/pairs.json"));
export const loadProj = () => rd("lab/proj.json");
