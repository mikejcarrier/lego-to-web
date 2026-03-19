/**
 * GLB (binary glTF) builder — assembles geometry groups into a .glb file.
 *
 * Takes named groups of triangles with per-group pivot points and produces
 * a single .glb binary buffer ready to write to disk.
 */

/**
 * LDraw color definitions. Add entries here as you use new colors.
 * Color 16 = "inherit from parent" (handled by the parser, not here).
 */
const LDRAW_COLORS = {
  0:  { name: 'Dark Gray',   hex: '#4A4F54' },
  1:  { name: 'Blue',        hex: '#1E5AA8' },
  2:  { name: 'Green',       hex: '#00852B' },
  4:  { name: 'Red',         hex: '#E03020' },
  5:  { name: 'Dark Pink',   hex: '#DF6695' },
  7:  { name: 'Light Gray',  hex: '#9BA19D' },
  14: { name: 'Yellow',      hex: '#FFD700' },
  15: { name: 'White',       hex: '#F2F3F2' },
  19: { name: 'Tan',         hex: '#F0D8A0' },
  25: { name: 'Orange',      hex: '#FE8A18' },
  70: { name: 'Dark Brown',  hex: '#583927' },
  71: { name: 'Light Gray 2', hex: '#A0A5A9' },
  72: { name: 'Medium Gray', hex: '#8B9098' },
};

/**
 * Build a .glb (binary glTF) from named geometry groups.
 *
 * @param {Array<{ name: string, triangles: Array, pivot?: number[] }>} groups
 *   Each group becomes a child node of the root. Triangles have
 *   { color, v1, v2, v3 } with color being an LDraw color code.
 *   Pivot (optional) offsets geometry so the node rotates around that point.
 *
 * @returns {Buffer} — Complete .glb binary, ready to writeFileSync
 */
export function buildGLB(groups) {
  const gltf = {
    asset: { version: '2.0', generator: 'lego-to-web' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ children: [], name: 'Model' }],
    meshes: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
    materials: [],
  };

  const materialCache = {};
  function getMaterial(colorId) {
    if (materialCache[colorId] !== undefined) return materialCache[colorId];
    const info = LDRAW_COLORS[colorId] || { hex: '#888888', name: `Color_${colorId}` };
    const hex = info.hex;
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const idx = gltf.materials.length;
    gltf.materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: [r, g, b, 1.0],
        metallicFactor: 0.1,
        roughnessFactor: 0.7,
      },
      name: info.name || `Color_${colorId}`,
    });
    materialCache[colorId] = idx;
    return idx;
  }

  const allBufferData = [];
  let byteOffset = 0;
  let nodeIndex = 1;

  for (const group of groups) {
    if (group.triangles.length === 0) continue;

    // Group triangles by LDraw color for multi-primitive meshes
    const byColor = {};
    for (const tri of group.triangles) {
      if (!byColor[tri.color]) byColor[tri.color] = [];
      byColor[tri.color].push(tri);
    }

    const primitives = [];

    for (const [colorId, tris] of Object.entries(byColor)) {
      const matIndex = getMaterial(colorId);
      const positions = [];
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

      const px = group.pivot ? group.pivot[0] : 0;
      const py = group.pivot ? group.pivot[1] : 0;
      const pz = group.pivot ? group.pivot[2] : 0;

      for (const tri of tris) {
        for (const v of [tri.v1, tri.v2, tri.v3]) {
          const vx = v[0] - px, vy = v[1] - py, vz = v[2] - pz;
          positions.push(vx, vy, vz);
          minX = Math.min(minX, vx); maxX = Math.max(maxX, vx);
          minY = Math.min(minY, vy); maxY = Math.max(maxY, vy);
          minZ = Math.min(minZ, vz); maxZ = Math.max(maxZ, vz);
        }
      }

      const posBuffer = new Float32Array(positions);
      const posBytes = Buffer.from(posBuffer.buffer);
      const padding = (4 - (posBytes.length % 4)) % 4;
      const paddedPosBytes = padding > 0
        ? Buffer.concat([posBytes, Buffer.alloc(padding)])
        : posBytes;

      gltf.bufferViews.push({
        buffer: 0,
        byteOffset,
        byteLength: posBytes.length,
        target: 34962,
      });

      gltf.accessors.push({
        bufferView: gltf.bufferViews.length - 1,
        componentType: 5126,
        count: positions.length / 3,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      });

      primitives.push({
        attributes: { POSITION: gltf.accessors.length - 1 },
        material: matIndex,
      });

      allBufferData.push(paddedPosBytes);
      byteOffset += paddedPosBytes.length;
    }

    gltf.meshes.push({ primitives });

    const node = { mesh: gltf.meshes.length - 1, name: group.name };
    if (group.pivot) node.translation = group.pivot;
    gltf.nodes.push(node);
    gltf.nodes[0].children.push(nodeIndex++);
  }

  // Assemble binary
  const binBuffer = Buffer.concat(allBufferData);
  gltf.buffers.push({ byteLength: binBuffer.length });

  const jsonStr = JSON.stringify(gltf);
  const jsonBuffer = Buffer.from(jsonStr);
  const jsonPadding = (4 - (jsonBuffer.length % 4)) % 4;
  const paddedJsonBuffer = Buffer.concat([jsonBuffer, Buffer.alloc(jsonPadding, 0x20)]);

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546C67, 0); // glTF magic
  header.writeUInt32LE(2, 4);          // version

  const jsonChunkHeader = Buffer.alloc(8);
  jsonChunkHeader.writeUInt32LE(paddedJsonBuffer.length, 0);
  jsonChunkHeader.writeUInt32LE(0x4E4F534A, 4); // JSON

  const binPadding = (4 - (binBuffer.length % 4)) % 4;
  const paddedBinBuffer = binPadding > 0
    ? Buffer.concat([binBuffer, Buffer.alloc(binPadding)])
    : binBuffer;

  const binChunkHeader = Buffer.alloc(8);
  binChunkHeader.writeUInt32LE(paddedBinBuffer.length, 0);
  binChunkHeader.writeUInt32LE(0x004E4942, 4); // BIN

  const totalLength = 12 + 8 + paddedJsonBuffer.length + 8 + paddedBinBuffer.length;
  header.writeUInt32LE(totalLength, 8);

  return Buffer.concat([header, jsonChunkHeader, paddedJsonBuffer, binChunkHeader, paddedBinBuffer]);
}
