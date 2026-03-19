#!/usr/bin/env node
/**
 * lego-to-web converter
 *
 * Converts a BrickLink Studio / LDraw model (.ldr) to a web-ready .glb file
 * with named groups for animation.
 *
 * Usage:
 *   node convert.mjs --config model-config.mjs
 *
 * The config file exports the model-specific details:
 *   - ldrFile:   path to the .ldr model
 *   - ldrawDir:  path to the LDraw parts library
 *   - outputFile: path for the output .glb
 *   - groups:    array of { name, indices, pivot } defining animation groups
 *   - tweaks:    (optional) function to modify part entries before conversion
 *
 * See example-config.mjs for a complete example.
 */

import { existsSync, mkdirSync } from 'fs';
import { writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { parseLdrTopLevel, resolvePartPath, resolveGeometry } from './lib/ldraw-parser.mjs';
import { buildGLB } from './lib/glb-builder.mjs';

// --- Parse CLI args ---
const args = process.argv.slice(2);
let configPath = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--config' && args[i + 1]) {
    configPath = resolve(args[i + 1]);
    i++;
  }
}

if (!configPath) {
  console.error('Usage: node convert.mjs --config <config-file.mjs>');
  console.error('');
  console.error('See example-config.mjs for the config format.');
  process.exit(1);
}

// --- Load config ---
const config = await import(configPath);
const { ldrFile, ldrawDir, outputFile, groups: groupDefs } = config;

if (!ldrFile || !ldrawDir || !outputFile || !groupDefs) {
  console.error('Config must export: ldrFile, ldrawDir, outputFile, groups');
  process.exit(1);
}

if (!existsSync(ldrFile)) {
  console.error(`LDR file not found: ${ldrFile}`);
  process.exit(1);
}

if (!existsSync(ldrawDir)) {
  console.error(`LDraw directory not found: ${ldrawDir}`);
  console.error('If you use BrickLink Studio, it\'s usually at:');
  console.error('  Windows: C:\\Program Files\\Studio 2.0\\ldraw\\');
  console.error('  macOS:   /Applications/Studio 2.0/ldraw/');
  process.exit(1);
}

// --- Parse model ---
console.log('Parsing LDraw model...');
const partEntries = parseLdrTopLevel(ldrFile);
console.log(`Found ${partEntries.length} parts`);

// Apply model-specific tweaks (part swaps, position adjustments, etc.)
if (config.tweaks) {
  config.tweaks(partEntries);
}

// --- Resolve geometry per group ---
const groups = [];

for (const gDef of groupDefs) {
  const groupTriangles = [];

  for (const idx of gDef.indices) {
    const entry = partEntries[idx];
    if (!entry) {
      console.warn(`  Part index ${idx} out of range (model has ${partEntries.length} parts)`);
      continue;
    }

    const subPath = resolvePartPath(entry.file, ldrawDir);
    if (!subPath) {
      console.warn(`  Skipping unresolved: ${entry.file}`);
      continue;
    }

    console.log(`  ${gDef.name}: ${entry.file} (color ${entry.color})`);
    const tris = resolveGeometry(subPath, entry.matrix, entry.color, ldrawDir);
    groupTriangles.push(...tris);
  }

  groups.push({
    name: gDef.name,
    triangles: groupTriangles,
    pivot: gDef.pivot || [0, 0, 0],
  });

  console.log(`Group "${gDef.name}": ${groupTriangles.length} triangles`);
}

const totalTris = groups.reduce((s, g) => s + g.triangles.length, 0);
console.log(`Total triangles: ${totalTris}`);

// --- Build GLB ---
console.log('Building GLB...');
const glb = buildGLB(groups);

// Ensure output directory exists
const outDir = dirname(outputFile);
if (!existsSync(outDir)) {
  mkdirSync(outDir, { recursive: true });
}

writeFileSync(outputFile, glb);
console.log(`Written: ${outputFile} (${(glb.length / 1024).toFixed(1)} KB)`);
