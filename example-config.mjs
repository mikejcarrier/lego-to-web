/**
 * Example config for lego-to-web converter.
 *
 * This shows the universal joint model (MOC-209136) as an example.
 * Copy this file and edit it for your own model.
 */

import { resolve } from 'path';

// --- Paths ---

/** The .ldr file exported from BrickLink Studio */
export const ldrFile = resolve('path/to/your-model.ldr');

/**
 * LDraw parts library directory.
 * BrickLink Studio ships one — find it at:
 *   Windows: C:\Program Files\Studio 2.0\ldraw\
 *   macOS:   /Applications/Studio 2.0/ldraw/
 */
export const ldrawDir = resolve('C:/Program Files/Studio 2.0/ldraw');

/** Where to write the output .glb */
export const outputFile = resolve('output/model.glb');

// --- Animation groups ---

/**
 * Split your model into named groups for animation.
 *
 * Open your .ldr in a text editor — each type-1 line is a part.
 * Count them (0-indexed) and assign indices to groups.
 *
 * Each group becomes a separate node in the GLB, so you can
 * rotate/animate them independently in Three.js.
 *
 * `pivot` is the point the group rotates around (in LDraw units).
 * All geometry in the group gets offset by the pivot, and the node's
 * translation is set to the pivot position.
 */
export const groups = [
  {
    name: 'shaft_a',
    indices: [0, 1, 2, 3, 4, 5, 6],
    pivot: [0, -6, 0],
  },
  {
    name: 'cross',
    indices: [7],
    pivot: [0, -6, 0],
  },
  {
    name: 'shaft_b',
    indices: [8, 9, 10, 11, 12, 13, 14, 15],
    pivot: [0, -6, 0],
  },
];

// --- Optional tweaks ---

/**
 * Modify part entries before conversion.
 * Use this for part swaps, position adjustments, etc.
 *
 * @param {Array<{ color: number, matrix: number[], file: string }>} parts
 */
export function tweaks(parts) {
  // Example: swap long axles for short ones and shift them inward
  // parts[0].file = '3704.dat';        // Axle 4L -> Axle 2L
  // parts[0].matrix[3] += 20;          // shift +X by 20 LDU
}
