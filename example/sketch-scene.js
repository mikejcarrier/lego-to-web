/**
 * Minimal Three.js sketch viewer for lego-to-web GLB output.
 *
 * Renders a GLB model with an architectural sketch aesthetic:
 *   - Transparent color fills per material
 *   - Navy edge outlines via EdgesGeometry
 *   - Paper-colored background (transparent canvas over CSS background)
 *
 * Replace MODEL_PATH with your own .glb from the converter.
 * Edit colorMap to match your model's material names.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.162.0/examples/jsm/loaders/GLTFLoader.js';

// --- Configuration ---

/** Path to the .glb file produced by convert.mjs */
const MODEL_PATH = 'model.glb';

/** Outline color (navy blue for sketch look) */
const LINE_COLOR = 0x1a1a6e;
const LINE_OPACITY = 0.65;

/**
 * Map GLB material names to sketch fill colors and opacities.
 * The converter preserves LDraw color names (e.g. "Dark Gray", "Red").
 * Low opacities give a transparent/watercolor feel on a light background.
 */
const colorMap = {
  'Dark Gray':   { fill: '#e8ecf0', opacity: 0.15 },
  'Red':         { fill: '#00b4b6', opacity: 0.25 },  // Teal tint
  'Tan':         { fill: '#d0d4d8', opacity: 0.20 },
  'Medium Gray': { fill: '#f0f2f4', opacity: 0.12 },
};

/** Fallback for materials not in the color map */
const DEFAULT_FILL = { fill: '#f0f2f4', opacity: 0.12 };

// --- Scene setup ---

const canvas = document.getElementById('viewer');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
camera.position.set(0, 400, 80);
camera.up.set(-0.2, 0, 1).normalize();
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.sortObjects = false; // Prevents transparent face sorting flicker

// Lighting
scene.add(new THREE.DirectionalLight(0xffffff, 1.5).translateX(80).translateY(120).translateZ(100));
scene.add(new THREE.DirectionalLight(0xffffff, 0.8).translateX(-60).translateY(40).translateZ(-40));
scene.add(new THREE.AmbientLight(0xffffff, 0.6));

// --- Load model and apply sketch materials ---

new GLTFLoader().load(MODEL_PATH, function (gltf) {
  const model = gltf.scene;

  // Center model at origin
  const box = new THREE.Box3().setFromObject(model);
  model.position.sub(box.getCenter(new THREE.Vector3()));

  // Replace PBR materials with sketch materials
  model.traverse(function (child) {
    if (!child.isMesh) return;

    const matName = child.material.name || '';
    let config = DEFAULT_FILL;
    for (const [key, val] of Object.entries(colorMap)) {
      if (matName.includes(key)) { config = val; break; }
    }

    // Transparent flat fill
    child.material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(config.fill),
      transparent: config.opacity < 1,
      opacity: config.opacity,
      side: THREE.DoubleSide,
      depthWrite: config.opacity >= 1,
    });

    // Edge outlines
    const edges = new THREE.EdgesGeometry(child.geometry, 30);
    const lineMat = new THREE.LineBasicMaterial({
      color: LINE_COLOR,
      transparent: true,
      opacity: LINE_OPACITY,
    });
    child.add(new THREE.LineSegments(edges, lineMat));
  });

  scene.add(model);

  // --- Animation example (remove or replace with your own) ---
  // This rotates the whole model. For grouped animation (like a universal
  // joint), find child nodes by name:
  //   const shaft = model.getObjectByName('shaft_a');
  //   shaft.quaternion.setFromAxisAngle(axis, angle);
  function animate() {
    requestAnimationFrame(animate);
    model.rotation.y += 0.005;
    renderer.render(scene, camera);
  }
  animate();
});

// --- Resize handling ---

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
