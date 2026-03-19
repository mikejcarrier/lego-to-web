/**
 * LDraw file parser — reads .ldr/.dat files and resolves geometry recursively.
 *
 * Handles sub-file references, color inheritance (color 16), matrix transforms,
 * and case-insensitive part lookups across the LDraw parts library.
 */

import { readFileSync, existsSync, readdirSync } from 'fs';
import { join, dirname, basename } from 'path';

/**
 * Parse an LDraw .dat or .ldr file into raw geometry primitives.
 * @param {string} filepath — Absolute path to the file
 * @returns {{ triangles: Array, lines: Array, subfiles: Array }}
 */
export function parseLDrawFile(filepath) {
  if (!existsSync(filepath)) {
    // Try case-insensitive search (LDraw filenames are case-insensitive)
    const dir = dirname(filepath);
    const base = basename(filepath).toLowerCase();
    if (existsSync(dir)) {
      const files = readdirSync(dir);
      const match = files.find(f => f.toLowerCase() === base);
      if (match) filepath = join(dir, match);
      else {
        console.warn(`  Missing: ${filepath}`);
        return { triangles: [], lines: [], subfiles: [] };
      }
    } else {
      console.warn(`  Missing dir: ${dir}`);
      return { triangles: [], lines: [], subfiles: [] };
    }
  }

  const content = readFileSync(filepath, 'utf-8');
  const result = { triangles: [], lines: [], subfiles: [] };

  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const parts = line.split(/\s+/);
    const type = parseInt(parts[0]);

    if (type === 1) {
      // Sub-file reference: 1 color x y z a b c d e f g h i file.dat
      const color = parseInt(parts[1]);
      const matrix = [
        parseFloat(parts[5]), parseFloat(parts[6]), parseFloat(parts[7]), parseFloat(parts[2]),
        parseFloat(parts[8]), parseFloat(parts[9]), parseFloat(parts[10]), parseFloat(parts[3]),
        parseFloat(parts[11]), parseFloat(parts[12]), parseFloat(parts[13]), parseFloat(parts[4]),
        0, 0, 0, 1
      ];
      const subfile = parts.slice(14).join(' ');
      result.subfiles.push({ color, matrix, file: subfile });
    } else if (type === 3) {
      // Triangle: 3 color x1 y1 z1 x2 y2 z2 x3 y3 z3
      const color = parseInt(parts[1]);
      result.triangles.push({
        color,
        v1: [parseFloat(parts[2]), parseFloat(parts[3]), parseFloat(parts[4])],
        v2: [parseFloat(parts[5]), parseFloat(parts[6]), parseFloat(parts[7])],
        v3: [parseFloat(parts[8]), parseFloat(parts[9]), parseFloat(parts[10])],
      });
    } else if (type === 4) {
      // Quad: split into two triangles
      const color = parseInt(parts[1]);
      const v1 = [parseFloat(parts[2]), parseFloat(parts[3]), parseFloat(parts[4])];
      const v2 = [parseFloat(parts[5]), parseFloat(parts[6]), parseFloat(parts[7])];
      const v3 = [parseFloat(parts[8]), parseFloat(parts[9]), parseFloat(parts[10])];
      const v4 = [parseFloat(parts[11]), parseFloat(parts[12]), parseFloat(parts[13])];
      result.triangles.push({ color, v1, v2, v3 });
      result.triangles.push({ color, v1, v2: v3, v3: v4 });
    } else if (type === 2) {
      // Line: 2 color x1 y1 z1 x2 y2 z2
      const color = parseInt(parts[1]);
      result.lines.push({
        color,
        v1: [parseFloat(parts[2]), parseFloat(parts[3]), parseFloat(parts[4])],
        v2: [parseFloat(parts[5]), parseFloat(parts[6]), parseFloat(parts[7])],
      });
    }
  }

  return result;
}

/**
 * Resolve a part filename to an absolute path, searching the LDraw directory.
 * @param {string} filename — Part filename (e.g. "3001.dat")
 * @param {string} ldrawDir — Root of the LDraw parts library
 * @param {string} [parentDir] — Directory of the referencing file (checked first)
 * @returns {string|null}
 */
export function resolvePartPath(filename, ldrawDir, parentDir) {
  const normalized = filename.replace(/\\/g, '/');

  const candidates = [
    parentDir ? join(parentDir, normalized) : null,
    join(ldrawDir, 'parts', normalized),
    join(ldrawDir, 'parts', 's', normalized),
    join(ldrawDir, 'p', normalized),
    join(ldrawDir, 'p', '48', normalized),
    join(ldrawDir, normalized),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
    // Case-insensitive fallback
    const dir = dirname(candidate);
    const base = basename(candidate).toLowerCase();
    if (existsSync(dir)) {
      try {
        const files = readdirSync(dir);
        const match = files.find(f => f.toLowerCase() === base);
        if (match) return join(dir, match);
      } catch {}
    }
  }

  console.warn(`Could not resolve: ${filename}`);
  return null;
}

/** Transform a vertex by a 4x4 row-major matrix. */
export function transformVertex(v, m) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[3],
    m[4] * v[0] + m[5] * v[1] + m[6] * v[2] + m[7],
    m[8] * v[0] + m[9] * v[1] + m[10] * v[2] + m[11],
  ];
}

/** Multiply two 4x4 row-major matrices. */
export function multiplyMatrices(a, b) {
  const r = new Array(16).fill(0);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      for (let k = 0; k < 4; k++) {
        r[row * 4 + col] += a[row * 4 + k] * b[k * 4 + col];
      }
    }
  }
  return r;
}

/**
 * Recursively resolve all sub-parts into flattened world-space triangles.
 * @param {string} filepath — Absolute path to the part file
 * @param {number[]} parentMatrix — 4x4 transform (row-major, 16 elements)
 * @param {number} parentColor — Inherited LDraw color code
 * @param {string} ldrawDir — LDraw parts library root
 * @param {number} [depth=0] — Recursion depth (max 20)
 * @returns {Array<{ color: number, v1: number[], v2: number[], v3: number[] }>}
 */
export function resolveGeometry(filepath, parentMatrix, parentColor, ldrawDir, depth = 0) {
  if (depth > 20) return [];

  const parsed = parseLDrawFile(filepath);
  const allTriangles = [];

  for (const tri of parsed.triangles) {
    const color = tri.color === 16 ? parentColor : tri.color;
    allTriangles.push({
      color,
      v1: transformVertex(tri.v1, parentMatrix),
      v2: transformVertex(tri.v2, parentMatrix),
      v3: transformVertex(tri.v3, parentMatrix),
    });
  }

  for (const sub of parsed.subfiles) {
    const subPath = resolvePartPath(sub.file, ldrawDir, dirname(filepath));
    if (!subPath) continue;

    const combinedMatrix = multiplyMatrices(parentMatrix, sub.matrix);
    const subColor = sub.color === 16 ? parentColor : sub.color;
    const subTris = resolveGeometry(subPath, combinedMatrix, subColor, ldrawDir, depth + 1);
    allTriangles.push(...subTris);
  }

  return allTriangles;
}

/**
 * Parse a top-level .ldr file into part entries (type-1 lines only).
 * @param {string} ldrPath — Path to the .ldr file
 * @returns {Array<{ color: number, matrix: number[], file: string }>}
 */
export function parseLdrTopLevel(ldrPath) {
  const content = readFileSync(ldrPath, 'utf-8');
  const entries = [];

  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parseInt(parts[0]) !== 1) continue;

    entries.push({
      color: parseInt(parts[1]),
      matrix: [
        parseFloat(parts[5]), parseFloat(parts[6]), parseFloat(parts[7]), parseFloat(parts[2]),
        parseFloat(parts[8]), parseFloat(parts[9]), parseFloat(parts[10]), parseFloat(parts[3]),
        parseFloat(parts[11]), parseFloat(parts[12]), parseFloat(parts[13]), parseFloat(parts[4]),
        0, 0, 0, 1
      ],
      file: parts.slice(14).join(' '),
    });
  }

  return entries;
}
