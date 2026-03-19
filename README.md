# lego-to-web

Convert BrickLink Studio / LDraw models into animated Three.js scenes with an architectural sketch aesthetic.

**Live example:** [michaelcarrier.ca](https://michaelcarrier.ca) (the universal joint animation in the hero section)

![Pipeline: Studio .io > LDraw .ldr > convert.mjs > .glb > Three.js sketch viewer](https://img.shields.io/badge/pipeline-Studio_%E2%86%92_LDraw_%E2%86%92_GLB_%E2%86%92_Three.js-blue)

## What this does

Takes a Lego model built in [BrickLink Studio](https://www.bricklink.com/v3/studio/download.page), converts it to a `.glb` file with named animation groups, and provides a Three.js rendering technique that makes it look like a hand-drawn architectural sketch.

The pipeline:

```
BrickLink Studio (.io)
  --> Export as LDraw (.ldr)
    --> convert.mjs (this tool)
      --> .glb with named groups
        --> Three.js + sketch materials
```

## Why not just use the Three.js LDrawLoader?

Three.js has an LDraw loader, but it doesn't give you:

- **Animation groups** -- Split your model into named nodes (e.g. `shaft_a`, `cross`, `shaft_b`) that you can rotate independently in Three.js
- **Pivot points** -- Each group's geometry is offset so it rotates around the correct point, not the world origin
- **Part swaps** -- Swap parts at conversion time (e.g. replace long axles with short ones) without re-exporting from Studio
- **Offline conversion** -- Produce a static `.glb` that loads instantly, no runtime LDraw parsing

## Quick start

### 1. Export your model from BrickLink Studio

Open your model in Studio, then **File > Export As > LDraw (.ldr)**.

### 2. Find your LDraw parts library

BrickLink Studio ships with an LDraw parts library. You need the path:

| OS | Typical path |
|---------|----------------------------------------------|
| Windows | `C:\Program Files\Studio 2.0\ldraw\` |
| macOS | `/Applications/Studio 2.0/ldraw/` |

### 3. Create a config file

Copy `example-config.mjs` and edit it for your model:

```js
import { resolve } from 'path';

export const ldrFile   = resolve('my-model.ldr');
export const ldrawDir  = resolve('C:/Program Files/Studio 2.0/ldraw');
export const outputFile = resolve('output/my-model.glb');

// Split your model into animation groups.
// Open the .ldr in a text editor -- each type-1 line is a part (0-indexed).
export const groups = [
  { name: 'base',  indices: [0, 1, 2, 3], pivot: [0, 0, 0] },
  { name: 'arm',   indices: [4, 5, 6],    pivot: [0, 20, 0] },
];

// Optional: swap parts, adjust positions before conversion
export function tweaks(parts) {
  // parts[0].file = '3704.dat';  // swap a part
  // parts[0].matrix[3] += 20;    // shift it
}
```

### 4. Run the converter

```bash
node convert.mjs --config my-config.mjs
```

### 5. Use the GLB in Three.js

See `example/sketch-scene.js` for a complete working viewer. The key technique:

```js
model.traverse(function (child) {
  if (!child.isMesh) return;

  // Replace PBR material with flat transparent fill
  child.material = new THREE.MeshBasicMaterial({
    color: '#e8ecf0',
    transparent: true,
    opacity: 0.15,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Add edge outlines
  const edges = new THREE.EdgesGeometry(child.geometry, 30);
  child.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
    color: 0x1a1a6e,
    transparent: true,
    opacity: 0.65,
  })));
});
```

For grouped animation, access nodes by name:

```js
const arm = model.getObjectByName('arm');
arm.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
```

## How to figure out your animation groups

This is the part that takes some thought.

1. **Open your `.ldr` file in a text editor.** Each line starting with `1` is a part reference. They're in order, 0-indexed.

2. **Identify which parts move together.** A hinge has two groups. A universal joint has three (input shaft, cross, output shaft). A static display model has one group.

3. **Find the pivot point.** This is where the rotation axis passes through, in LDraw units (LDU). Look at the placement coordinates of the parts near the joint.

4. **Write your `groups` array** with names, part indices, and pivot.

Tip: BrickLink Studio's part list panel shows parts in the same order as the `.ldr` file.

## Sketch aesthetic tips

The architectural sketch look comes from combining:

- **Low-opacity fills** (0.1-0.25) on a light background, giving a watercolor feel
- **Dark edge lines** at threshold angle, mimicking pen strokes
- **MeshBasicMaterial** (not lit) for flat, graphic fills
- **Paper background color** (`#f4f6f8`) showing through the transparent fills

You can tint different parts by mapping LDraw color names to your palette:

```js
const colorMap = {
  'Red':       { fill: '#00b4b6', opacity: 0.25 },  // Teal tint
  'Dark Gray': { fill: '#e8ecf0', opacity: 0.15 },  // Cool gray
};
```

The converter preserves LDraw color names in the GLB materials, so you can match on `child.material.name`.

## Transparent rendering gotcha

If transparent parts flicker as the model rotates, add this after creating your renderer:

```js
renderer.sortObjects = false;
```

This prevents Three.js from re-sorting transparent faces every frame (which causes the flicker). The trade-off is that overlapping transparent objects won't layer perfectly, but for the sketch aesthetic with low opacities, it's not noticeable.

For materials that should be fully opaque, set `transparent: false` and `depthWrite: true`.

## Project structure

```
lego-to-web/
  convert.mjs           CLI converter
  example-config.mjs    Example config (universal joint)
  lib/
    ldraw-parser.mjs    LDraw file parsing + geometry resolution
    glb-builder.mjs     GLB binary assembly
  example/
    index.html          Minimal sketch viewer
    sketch-scene.js     Three.js sketch material setup
```

## Requirements

- Node.js 18+ (uses top-level await and ES modules)
- BrickLink Studio (for building and exporting models)
- No npm dependencies -- the converter is pure Node.js

## License

MIT
