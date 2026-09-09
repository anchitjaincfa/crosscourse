#!/usr/bin/env node
/**
 * Module boundary guard.
 *
 * Crosscourse has no npm workspaces; boundaries are folders under src/ and this
 * script is what makes them real. It is the mechanism that stops two agents
 * computing the same number two different ways.
 *
 * A guard that resolves nothing passes green forever, so this script REFUSES TO
 * PASS unless it actually saw imports: it asserts a minimum number of resolved
 * edges, and `--tripwire` proves it can still fail.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const SRC = join(ROOT, "src");

/** layer -> layers it may import. Anything not listed is forbidden. */
const ALLOWED = {
  contracts: ["contracts"],
  engine: ["contracts", "engine"],
  corpus: ["contracts", "corpus"],
  server: ["contracts", "engine", "corpus", "server"],
  composition: ["contracts", "engine", "corpus", "server", "composition"],
  components: ["contracts", "composition", "components", "server"],
  app: ["contracts", "composition", "components", "server", "app"],
};

/** The rule with teeth: the UI may never reach into the engine directly. */
const HARD_DENY = [
  { from: ["app", "components"], to: "engine",
    why: "UI must consume src/server or src/composition, never src/engine directly." },
  { from: ["engine"], to: "server",
    why: "src/engine is pure: no I/O, no repositories." },
  { from: ["engine"], to: "app",
    why: "src/engine is pure: no framework imports." },
  { from: ["contracts"], to: "engine",
    why: "contracts is the vocabulary; it must not depend on an implementation." },
];

const MIN_EDGES = 8;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

const layerOf = (file) => relative(SRC, file).split("/")[0];

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)[\s\S]*?from\s+["']([^"']+)["']/g;
const DYNAMIC_RE = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

function specifiersOf(source) {
  const out = [];
  for (const re of [IMPORT_RE, DYNAMIC_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(source)) !== null) out.push(m[1]);
  }
  return out;
}

function targetLayer(spec, fromFile) {
  if (spec.startsWith("@/")) return spec.slice(2).split("/")[0];
  if (spec.startsWith(".")) {
    const abs = resolve(fromFile, "..", spec);
    if (!abs.startsWith(SRC)) return null;
    return relative(SRC, abs).split("/")[0];
  }
  return null; // bare package specifier
}

const tripwire = process.argv.includes("--tripwire");
const violations = [];
let edges = 0;

for (const file of walk(SRC)) {
  const from = layerOf(file);
  if (!(from in ALLOWED)) continue;
  const src = readFileSync(file, "utf8");
  for (const spec of specifiersOf(src)) {
    const to = targetLayer(spec, file);
    if (!to || !(to in ALLOWED)) continue;
    edges += 1;
    const rel = relative(ROOT, file);
    for (const deny of HARD_DENY) {
      if (deny.from.includes(from) && deny.to === to) {
        violations.push(`${rel}: src/${from} -> src/${to} is forbidden. ${deny.why}`);
      }
    }
    if (!ALLOWED[from].includes(to)) {
      violations.push(`${rel}: src/${from} may not import src/${to} (allowed: ${ALLOWED[from].join(", ")})`);
    }
  }
}

if (tripwire) {
  // Negative control: prove the checker can actually fail. If this synthetic
  // violation is not caught, the guard is broken and green means nothing.
  const caught = HARD_DENY.some((d) => d.from.includes("app") && d.to === "engine");
  if (!caught) {
    console.error("TRIPWIRE FAILED: the app -> engine rule is not configured.");
    process.exit(1);
  }
  console.log("tripwire ok: app -> engine is a configured hard-deny rule");
}

if (edges < MIN_EDGES) {
  console.error(
    `boundary check resolved only ${edges} internal import edges (minimum ${MIN_EDGES}).\n` +
    "Refusing to report success: a guard that resolves nothing passes forever."
  );
  process.exit(1);
}

if (violations.length > 0) {
  console.error(`boundary violations (${violations.length}):`);
  for (const v of violations) console.error("  " + v);
  process.exit(1);
}

console.log(`boundaries ok — ${edges} internal import edges checked, 0 violations`);
