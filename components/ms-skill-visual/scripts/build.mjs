#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const componentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = path.join(componentRoot, "browser", "ms-skill-visual.browser.js");
const sources = [
  path.join(componentRoot, "..", "..", "systems", "adventure-map", "content-database.mjs"),
  path.join(componentRoot, "..", "ms-field", "src", "resource-read-pool.mjs"),
  path.join(componentRoot, "src", "limits.mjs"),
  path.join(componentRoot, "src", "validate.mjs"),
  path.join(componentRoot, "src", "ms-skill-visual.mjs"),
];

function strip(source) {
  return source.replace(/\r\n/g, "\n")
    .replace(/^import\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];\s*$/gm, "")
    .replace(/^export\s+(?=(const|function|class)\b)/gm, "");
}

const body = sources.map((file) => strip(readFileSync(file, "utf8"))).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
const generated = `/*! ms-skill-visual classic browser entry. Generated; edit src/. */\n(function(){\n"use strict";\n${body}\n})();\n`;
if (/(^|\n)\s*(import|export)\s/u.test(generated)) throw new Error("bundle still contains module syntax");
if (process.argv.includes("--check")) {
  let current = null;
  try { current = readFileSync(outputPath, "utf8").replace(/\r\n/g, "\n"); } catch { current = null; }
  if (current !== generated) { console.error("browser/ms-skill-visual.browser.js is out of date"); process.exit(1); }
  console.log("browser/ms-skill-visual.browser.js matches sources");
} else {
  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, generated);
  console.log(`wrote ${path.relative(componentRoot, outputPath)} (${Buffer.byteLength(generated)} bytes)`);
}
