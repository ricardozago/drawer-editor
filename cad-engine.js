/**
 * Drawer Editor - Client-Side Parametric CAD Engine
 * Uses manifold-3d (WebAssembly) for 100% watertight CSG geometry directly in the browser.
 */

const MANIFOLD_CDN = "https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5";

let wasmModule = null;
let initPromise = null;

export async function initCadEngine() {
  if (wasmModule) return wasmModule;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const { default: Module } = await import(`${MANIFOLD_CDN}/manifold.js`);
    const wasm = await Module({
      locateFile: (path) => `${MANIFOLD_CDN}/${path}`
    });
    wasm.setup();
    wasmModule = wasm;
    return wasm;
  })();

  return initPromise;
}

export function isCadReady() {
  return !!wasmModule;
}

export function flattenLayout(node, x, y, w, d, wall) {
  const children = node && node.children;
  if (!children || children.length === 0) {
    return [{
      id: (node && node.id) || "cell",
      name: (node && node.name) || "Compartimento",
      x: Number(x),
      y: Number(y),
      w: Number(w),
      d: Number(d),
      partition_height_ratio: Number((node && node.partition_height_ratio) ?? 1.0),
      scoop: node && node.scoop !== undefined ? Boolean(node.scoop) : true
    }];
  }

  const direction = node.direction || "vertical";
  let ratios = Array.isArray(node.ratios) ? node.ratios.slice() : [];
  const k = children.length;

  const sum = ratios.reduce((a, b) => a + b, 0);
  if (ratios.length !== k || sum <= 0) {
    ratios = Array(k).fill(1.0 / k);
  } else {
    ratios = ratios.map(r => r / sum);
  }

  const result = [];
  if (direction === "vertical") {
    const usableW = Math.max(1.0, w - (k - 1) * wall);
    let curX = x;
    for (let i = 0; i < k; i++) {
      const cw = usableW * ratios[i];
      result.push(...flattenLayout(children[i], curX, y, cw, d, wall));
      curX += cw + wall;
    }
  } else {
    const usableD = Math.max(1.0, d - (k - 1) * wall);
    let curY = y;
    for (let i = 0; i < k; i++) {
      const cd = usableD * ratios[i];
      result.push(...flattenLayout(children[i], x, curY, w, cd, wall));
      curY += cd + wall;
    }
  }

  return result;
}

function arange(start, stop, step) {
  const arr = [];
  for (let v = start; v < stop - 1e-6; v += step) {
    arr.push(v);
  }
  return arr;
}

/**
 * Builds the complete watertight Manifold solid for the given config.
 * Caller is responsible for calling `.delete()` on the returned Manifold.
 */
async function createTrayManifold(config) {
  const { Manifold, CrossSection } = await initCadEngine();
  const garbage = [];
  const track = (obj) => {
    if (obj && typeof obj.delete === "function") garbage.push(obj);
    return obj;
  };

  try {
    const width = Number(config.width ?? 160.0);
    const depth = Number(config.depth ?? 120.0);
    const height = Number(config.height ?? 40.0);
    const wall = Number(config.wall_thickness ?? 2.0);
    const floor = Number(config.floor_thickness ?? 2.0);
    let rOut = Number(config.outer_radius ?? 4.0);
    let rIn = Number(config.inner_radius ?? 2.0);
    let scoopRadius = Number(config.scoop_radius ?? 2.5);

    let globalPartRatio = Number(config.partition_height ?? 100.0) / 100.0;
    globalPartRatio = Math.max(0.1, Math.min(1.0, globalPartRatio));

    const stackable = Boolean(config.stackable ?? true);
    const stackLipHeight = Number(config.stack_lip_height ?? 2.5);
    const stackLipInset = Number(config.stack_lip_inset ?? 1.2);

    const fingerPull = Boolean(config.finger_pull ?? false);
    const fingerPullWidth = Number(config.finger_pull_width ?? 32.0);
    const fingerPullDepth = Number(config.finger_pull_depth ?? 12.0);

    const labelHolder = Boolean(config.label_holder ?? false);
    const labelWidth = Number(config.label_width ?? 60.0);
    const labelHeight = Number(config.label_height ?? 14.0);

    const wallPattern = config.wall_pattern || "solid";
    const patternHoleSize = Number(config.pattern_hole_size ?? 3.0);
    const patternSpacing = Number(config.pattern_spacing ?? 8.0);
    const patternWalls = config.pattern_walls || "all";

    const layout = (config.layout && Object.keys(config.layout).length > 0)
      ? config.layout
      : { id: "root", name: "Compartimento Principal" };

    rOut = Math.min(rOut, width / 2.1, depth / 2.1);
    rIn = Math.max(0.2, Math.min(rIn, 8.0));
    scoopRadius = Math.max(0.0, Math.min(scoopRadius, 8.0, height - floor - 1.0));

    // 1. Base Outer Solid
    const rOutSafe = Math.max(0.5, rOut);
    const outer2d = track(
      track(CrossSection.square([width - 2 * rOutSafe, depth - 2 * rOutSafe], true))
        .offset(rOutSafe, "Round", 2, 16)
    );
    let tray = track(outer2d.extrude(height));

    // 2. Stacking Features
    let topShelf2d = null;
    const canStack = stackable && height > (stackLipHeight * 2 + floor);
    if (canStack) {
      const botInset = stackLipInset;
      const rBot = Math.max(0.5, rOutSafe - botInset);
      const botRecess2d = track(
        track(CrossSection.square([
          Math.max(1.0, width - 2 * botInset - 2 * rBot),
          Math.max(1.0, depth - 2 * botInset - 2 * rBot)
        ], true)).offset(rBot, "Round", 2, 16)
      );

      const diff2d = track(outer2d.subtract(botRecess2d));
      const cutStep = track(track(diff2d.extrude(stackLipHeight + 0.1)).translate([0, 0, -0.1]));
      tray = track(tray.subtract(cutStep));

      const tol = 0.3;
      const topStepInset = Math.max(0.5, botInset - tol);
      const rTop = Math.max(0.5, rOutSafe - topStepInset);
      topShelf2d = track(
        track(CrossSection.square([
          Math.max(1.0, width - 2 * topStepInset - 2 * rTop),
          Math.max(1.0, depth - 2 * topStepInset - 2 * rTop)
        ], true)).offset(rTop, "Round", 2, 16)
      );
    }

    // 3. Inner Compartment Cells
    const innerW = width - 2 * wall;
    const innerD = depth - 2 * wall;
    const cells = flattenLayout(layout, 0, 0, innerW, innerD, wall);

    const xOffset = -innerW / 2.0;
    const yOffset = -innerD / 2.0;

    const pocketManifolds = [];
    const maxCavityHeight = height - floor;

    for (const cell of cells) {
      const cw = Math.max(1.0, cell.w);
      const cd = Math.max(1.0, cell.d);
      const cx = xOffset + cell.x + cw / 2.0;
      const cy = yOffset + cell.y + cd / 2.0;

      const cellR = Math.max(0.1, Math.min(rIn, cw / 2.2, cd / 2.2));
      const p2d = track(
        track(CrossSection.square([
          Math.max(0.2, cw - 2 * cellR),
          Math.max(0.2, cd - 2 * cellR)
        ], true)).offset(cellR, "Round", 2, 12)
      );

      const hasScoop = cell.scoop && scoopRadius > 0.5;
      const sRad = hasScoop ? Math.min(scoopRadius, cw / 4.0, cd / 4.0, maxCavityHeight / 3.0) : 0.0;

      let pocket;
      if (sRad > 0.4) {
        const botW = Math.max(0.2, cw - 2 * (cellR + sRad));
        const botD = Math.max(0.2, cd - 2 * (cellR + sRad));
        const p2dBot = track(
          track(CrossSection.square([botW, botD], true)).offset(cellR, "Round", 2, 12)
        );
        const pBot = track(p2dBot.extrude(0.1));
        const pMid = track(track(p2d.extrude(0.1)).translate([0, 0, sRad]));
        const scoopBase = track(Manifold.hull([pBot, pMid]));
        const topPart = track(track(p2d.extrude(maxCavityHeight - sRad + 2.0)).translate([0, 0, sRad]));
        pocket = track(track(scoopBase.add(topPart)).translate([cx, cy, floor]));
      } else {
        pocket = track(track(p2d.extrude(maxCavityHeight + 2.0)).translate([cx, cy, floor]));
      }
      pocketManifolds.push(pocket);
    }

    if (pocketManifolds.length > 0) {
      const allPockets = track(Manifold.union(pocketManifolds));
      tray = track(tray.subtract(allPockets));
    }

    // 4. Partition Divider Height Adjustment
    if (globalPartRatio < 0.98) {
      const partH = Math.max(3.0, maxCavityHeight * globalPartRatio);
      const cavityH = maxCavityHeight - partH + 2.0;

      const cavR = Math.max(0.5, rOutSafe - wall);
      const cav2d = track(
        track(CrossSection.square([
          Math.max(1.0, innerW - 2 * cavR),
          Math.max(1.0, innerD - 2 * cavR)
        ], true)).offset(cavR, "Round", 2, 12)
      );

      const lowerCut = track(track(cav2d.extrude(cavityH)).translate([0, 0, floor + partH]));
      tray = track(tray.subtract(lowerCut));
    }

    // Apply top shelf rebate if stackable
    if (canStack && topShelf2d) {
      const innerRect = track(CrossSection.square([innerW, innerD], true));
      const shelfRing = track(topShelf2d.subtract(innerRect));
      const cavClear = track(
        track(shelfRing.extrude(stackLipHeight + 0.1)).translate([0, 0, height - stackLipHeight])
      );
      tray = track(tray.subtract(cavClear));
    }

    // 5. Front Finger Pull Notch
    if (fingerPull) {
      const fpW = Math.min(fingerPullWidth, width * 0.7);
      const fpH = Math.min(fingerPullDepth, height * 0.7);
      const fpR = fpW / 2.0;
      const circ = track(track(CrossSection.circle(fpR, 24)).translate([0, fpR]));
      const rect = track(
        track(CrossSection.square([fpW, fpH + 4.0], false)).translate([-fpW / 2.0, fpR])
      );
      const notch2d = track(circ.add(rect));
      const notch = track(
        track(track(notch2d.extrude(wall * 6)).rotate([90, 0, 0]))
          .translate([0, -depth / 2.0 + wall * 3, height - fpH])
      );
      tray = track(tray.subtract(notch));
    }

    // 6. Front Angled Label Tab
    if (labelHolder) {
      const lw = Math.min(labelWidth, width * 0.8);
      const lh = Math.min(labelHeight, height * 0.7);
      const lt = 2.4;
      const plate = track(
        track(
          track(track(CrossSection.square([lw, lt], true)).extrude(lh)).rotate([-40, 0, 0])
        ).translate([0, -depth / 2.0 - lt * 0.6, height - lh * 0.4])
      );
      tray = track(tray.add(plate));
    }

    // 7. Wall Pattern (Hex / Circular / Slots)
    if (wallPattern && wallPattern !== "solid") {
      const holeSize = Math.max(1.5, Math.min(8.0, patternHoleSize));
      const spacing = Math.max(holeSize * 1.5, patternSpacing);

      let zMin = floor + 4.0;
      let zMax = height - 5.0;
      if (canStack) {
        zMin = Math.max(zMin, stackLipHeight + 2.0);
        zMax = Math.min(zMax, height - stackLipHeight - 2.0);
      }

      if (zMax > zMin + holeSize) {
        const xMin = -width / 2.0 + rOutSafe + 5.0;
        const xMax = width / 2.0 - rOutSafe - 5.0;
        const yMin = -depth / 2.0 + rOutSafe + 5.0;
        const yMax = depth / 2.0 - rOutSafe - 5.0;

        const cutters = [];
        const includeFB = patternWalls === "all" || patternWalls === "front_back";
        const includeLR = patternWalls === "all" || patternWalls === "sides";

        if (wallPattern === "hex" || wallPattern === "honeycomb") {
          const r = holeSize;
          const spacingZ = Math.max(4.0, spacing * 0.866);
          const baseCylFB = track(
            track(Manifold.cylinder(wall * 4, r, r, 6)).rotate([90, 0, 30])
          );
          const baseCylLR = track(
            track(Manifold.cylinder(wall * 4, r, r, 6)).rotate([0, 90, 0])
          );

          let row = 0;
          for (const z of arange(zMin + r, zMax, spacingZ)) {
            const off = (row % 2 === 1) ? (spacing / 2.0) : 0.0;
            if (includeFB) {
              for (const x of arange(xMin + off, xMax, spacing)) {
                cutters.push(track(baseCylFB.translate([x, -depth / 2.0 + wall / 2, z])));
                cutters.push(track(baseCylFB.translate([x, depth / 2.0 - wall / 2, z])));
              }
            }
            if (includeLR) {
              for (const y of arange(yMin + off, yMax, spacing)) {
                cutters.push(track(baseCylLR.translate([-width / 2.0 + wall / 2, y, z])));
                cutters.push(track(baseCylLR.translate([width / 2.0 - wall / 2, y, z])));
              }
            }
            row++;
          }
        } else if (wallPattern === "circular") {
          const r = holeSize;
          const baseCylFB = track(
            track(Manifold.cylinder(wall * 4, r, r, 16)).rotate([90, 0, 0])
          );
          const baseCylLR = track(
            track(Manifold.cylinder(wall * 4, r, r, 16)).rotate([0, 90, 0])
          );

          let row = 0;
          for (const z of arange(zMin + r, zMax, spacing)) {
            const off = (row % 2 === 1) ? (spacing / 2.0) : 0.0;
            if (includeFB) {
              for (const x of arange(xMin + off, xMax, spacing)) {
                cutters.push(track(baseCylFB.translate([x, -depth / 2.0 + wall / 2, z])));
                cutters.push(track(baseCylFB.translate([x, depth / 2.0 - wall / 2, z])));
              }
            }
            if (includeLR) {
              for (const y of arange(yMin + off, yMax, spacing)) {
                cutters.push(track(baseCylLR.translate([-width / 2.0 + wall / 2, y, z])));
                cutters.push(track(baseCylLR.translate([width / 2.0 - wall / 2, y, z])));
              }
            }
            row++;
          }
        } else if (wallPattern === "slots") {
          const slotW = holeSize;
          const slotH = Math.max(6.0, zMax - zMin);
          const zC = (zMin + zMax) / 2.0;
          const rCap = slotW / 2.0;
          const c1 = track(track(CrossSection.circle(rCap, 12)).translate([0, -slotH / 2 + rCap]));
          const c2 = track(track(CrossSection.circle(rCap, 12)).translate([0, slotH / 2 - rCap]));
          const mid = track(CrossSection.square([slotW, slotH - 2 * rCap], true));
          const capsule = track(Manifold.hull([
            track(c1.extrude(0.1)),
            track(c2.extrude(0.1)),
            track(mid.extrude(0.1))
          ]));
          const slotFB = track(track(capsule.scale([1, 1, wall * 4])).rotate([90, 0, 0]));
          const slotLR = track(track(capsule.scale([1, 1, wall * 4])).rotate([0, 90, 0]));

          if (includeFB) {
            for (const x of arange(xMin + slotW, xMax, spacing)) {
              cutters.push(track(slotFB.translate([x, -depth / 2.0 + wall / 2, zC])));
              cutters.push(track(slotFB.translate([x, depth / 2.0 - wall / 2, zC])));
            }
          }
          if (includeLR) {
            for (const y of arange(yMin + slotW, yMax, spacing)) {
              cutters.push(track(slotLR.translate([-width / 2.0 + wall / 2, y, zC])));
              cutters.push(track(slotLR.translate([width / 2.0 - wall / 2, y, zC])));
            }
          }
        }

        if (cutters.length > 0) {
          const patternCut = track(Manifold.union(cutters));
          tray = track(tray.subtract(patternCut));
        }
      }
    }

    // Remove final tray from garbage list so only intermediates are freed
    const idx = garbage.indexOf(tray);
    if (idx !== -1) garbage.splice(idx, 1);

    return { manifold: tray, cells };
  } finally {
    for (let i = garbage.length - 1; i >= 0; i--) {
      try {
        garbage[i].delete();
      } catch (_) {}
    }
  }
}

function computeStats(manifoldObj, mesh, cells) {
  const volMm3 = manifoldObj.volume();
  const volCm3 = volMm3 / 1000.0;
  const plaG = volCm3 * 1.24;
  const petgG = volCm3 * 1.27;
  const absG = volCm3 * 1.04;
  const printTimeMins = Math.round(volCm3 * 0.9 + 15);
  const bbox = manifoldObj.boundingBox();
  const triCount = mesh.triVerts.length / 3;
  const vertCount = mesh.vertProperties.length / mesh.numProp;

  return {
    volume_cm3: Number(volCm3.toFixed(2)),
    volume_mm3: Number(volMm3.toFixed(1)),
    weight_pla_g: Number(plaG.toFixed(1)),
    weight_petg_g: Number(petgG.toFixed(1)),
    weight_abs_g: Number(absG.toFixed(1)),
    print_time_minutes: printTimeMins,
    is_watertight: !manifoldObj.isEmpty(),
    triangle_count: triCount,
    vertex_count: vertCount,
    bounds: {
      x: Number((bbox.max[0] - bbox.min[0]).toFixed(2)),
      y: Number((bbox.max[1] - bbox.min[1]).toFixed(2)),
      z: Number((bbox.max[2] - bbox.min[2]).toFixed(2))
    },
    compartments_count: cells.length,
    cells: cells.map(c => ({
      id: c.id,
      name: c.name,
      width_mm: Number(c.w.toFixed(1)),
      depth_mm: Number(c.d.toFixed(1)),
      x_mm: Number(c.x.toFixed(1)),
      y_mm: Number(c.y.toFixed(1))
    }))
  };
}

/**
 * Generates mesh arrays and stats for Three.js rendering.
 */
export async function generateMeshData(config) {
  const { manifold, cells } = await createTrayManifold(config);
  try {
    const mesh = manifold.getMesh();
    const numProp = mesh.numProp;
    const vertCount = mesh.vertProperties.length / numProp;
    let vertices;
    if (numProp === 3) {
      vertices = new Float32Array(mesh.vertProperties);
    } else {
      vertices = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount; i++) {
        vertices[i * 3] = mesh.vertProperties[i * numProp];
        vertices[i * 3 + 1] = mesh.vertProperties[i * numProp + 1];
        vertices[i * 3 + 2] = mesh.vertProperties[i * numProp + 2];
      }
    }
    const faces = new Uint32Array(mesh.triVerts);
    const stats = computeStats(manifold, mesh, cells);

    return {
      success: true,
      vertices,
      faces,
      stats
    };
  } finally {
    manifold.delete();
  }
}

/**
 * Exports a binary STL Blob in Z-up CAD coordinates (ready for Bambu Studio / PrusaSlicer / Cura).
 */
export async function exportBinarySTL(config) {
  const { manifold, cells } = await createTrayManifold(config);
  try {
    const mesh = manifold.getMesh();
    const stats = computeStats(manifold, mesh, cells);
    const numProp = mesh.numProp;
    const vp = mesh.vertProperties;
    const tv = mesh.triVerts;
    const triCount = tv.length / 3;

    const bufferLength = 84 + triCount * 50;
    const buffer = new ArrayBuffer(bufferLength);
    const view = new DataView(buffer);

    // 80-byte ASCII header
    const header = "Drawer Editor - Watertight Binary STL (Manifold3D WASM)";
    for (let i = 0; i < 80; i++) {
      view.setUint8(i, i < header.length ? header.charCodeAt(i) : 32);
    }
    view.setUint32(80, triCount, true);

    let offset = 84;
    for (let t = 0; t < triCount; t++) {
      const i0 = tv[t * 3] * numProp;
      const i1 = tv[t * 3 + 1] * numProp;
      const i2 = tv[t * 3 + 2] * numProp;

      const ax = vp[i0], ay = vp[i0 + 1], az = vp[i0 + 2];
      const bx = vp[i1], by = vp[i1 + 1], bz = vp[i1 + 2];
      const cx = vp[i2], cy = vp[i2 + 1], cz = vp[i2 + 2];

      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len; ny /= len; nz /= len;

      view.setFloat32(offset, nx, true); offset += 4;
      view.setFloat32(offset, ny, true); offset += 4;
      view.setFloat32(offset, nz, true); offset += 4;

      view.setFloat32(offset, ax, true); offset += 4;
      view.setFloat32(offset, ay, true); offset += 4;
      view.setFloat32(offset, az, true); offset += 4;

      view.setFloat32(offset, bx, true); offset += 4;
      view.setFloat32(offset, by, true); offset += 4;
      view.setFloat32(offset, bz, true); offset += 4;

      view.setFloat32(offset, cx, true); offset += 4;
      view.setFloat32(offset, cy, true); offset += 4;
      view.setFloat32(offset, cz, true); offset += 4;

      view.setUint16(offset, 0, true); offset += 2;
    }

    const blob = new Blob([buffer], { type: "model/stl" });
    const filename = `drawer_editor_${Math.round(config.width)}x${Math.round(config.depth)}x${Math.round(config.height)}.stl`;
    return { blob, stats, filename };
  } finally {
    manifold.delete();
  }
}

/**
 * Exports a 3MF Blob using JSZip.
 */
export async function export3MF(config) {
  if (typeof window.JSZip === "undefined") {
    throw new Error("JSZip não carregado. Verifique sua conexão com a internet.");
  }

  const { manifold, cells } = await createTrayManifold(config);
  try {
    const mesh = manifold.getMesh();
    const stats = computeStats(manifold, mesh, cells);
    const numProp = mesh.numProp;
    const vp = mesh.vertProperties;
    const tv = mesh.triVerts;
    const vertCount = vp.length / numProp;
    const triCount = tv.length / 3;

    const vertLines = new Array(vertCount);
    for (let i = 0; i < vertCount; i++) {
      const base = i * numProp;
      vertLines[i] = `          <vertex x="${vp[base].toFixed(4)}" y="${vp[base + 1].toFixed(4)}" z="${vp[base + 2].toFixed(4)}"/>`;
    }

    const triLines = new Array(triCount);
    for (let t = 0; t < triCount; t++) {
      const base = t * 3;
      triLines[t] = `          <triangle v1="${tv[base]}" v2="${tv[base + 1]}" v3="${tv[base + 2]}"/>`;
    }

    const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">Drawer Editor Parametric Tray</metadata>
  <metadata name="Application">Drawer Editor</metadata>
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>
${vertLines.join("\n")}
        </vertices>
        <triangles>
${triLines.join("\n")}
        </triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="1"/>
  </build>
</model>`;

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2015/02/3dmodel"/>
</Relationships>`;

    const zip = new window.JSZip();
    zip.file("[Content_Types].xml", contentTypesXml);
    zip.folder("_rels").file(".rels", relsXml);
    zip.folder("3D").file("3dmodel.model", modelXml);

    const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    const filename = `drawer_editor_${Math.round(config.width)}x${Math.round(config.depth)}x${Math.round(config.height)}.3mf`;
    return { blob, stats, filename };
  } finally {
    manifold.delete();
  }
}
