import {
  initCadEngine,
  generateMeshData,
  exportBinarySTL as cadExportSTL,
  export3MF as cadExport3MF
} from "./cad-engine.js";

/**
 * Bento3D Parametric Tray Generator - Frontend Application
 * Handles 2D Interactive Layout Plan, Three.js 3D Viewport, Drag Dividers, History (Undo/Redo),
 * Presets, Printability Stats, and STL/3MF Generation.
 */

// Global State
const state = {
  config: {
    width: 160.0,
    depth: 120.0,
    height: 40.0,
    wall_thickness: 2.0,
    floor_thickness: 2.0,
    outer_radius: 4.0,
    inner_radius: 2.0,
    scoop_radius: 2.5,
    partition_height: 100.0,
    stackable: true,
    stack_lip_height: 2.5,
    stack_lip_inset: 1.2,
    finger_pull: false,
    finger_pull_width: 32.0,
    finger_pull_depth: 12.0,
    label_holder: false,
    label_width: 60.0,
    label_height: 14.0,
    wall_pattern: "solid",
    pattern_hole_size: 3.0,
    pattern_spacing: 8.0,
    pattern_walls: "all",
    layout: {
      id: "root",
      direction: "vertical",
      ratios: [0.45, 0.55],
      children: [
        {
          id: "col-1",
          name: "Canetas / Lápis",
          scoop: true,
          partition_height_ratio: 1.0
        },
        {
          id: "col-2",
          direction: "horizontal",
          ratios: [0.5, 0.5],
          children: [
            {
              id: "cell-top-right",
              name: "Clips / Miudezas",
              scoop: true,
              partition_height_ratio: 1.0
            },
            {
              id: "cell-bot-right",
              name: "Post-it / Fita",
              scoop: true,
              partition_height_ratio: 1.0
            }
          ]
        }
      ]
    }
  },
  history: [],
  historyIndex: -1,
  selectedCellId: null,
  hoveredCellId: null,
  hoveredDivider: null, // { parentNode, index, direction, rect }
  dragDivider: null,
  printerBed: [256, 256],
  filamentColor: "#e65100",
  showStackGhost: false,
  xrayMode: false,
  activeTab: "split",
  isFetchingStats: false
};

// Flatten Tree Helper for 2D & 3D
function computeCells(node, x, y, w, d, wall) {
  if (!node.children || node.children.length === 0) {
    return [{
      ...node,
      x: x,
      y: y,
      w: w,
      d: d
    }];
  }

  const direction = node.direction || "vertical";
  const children = node.children;
  const ratios = node.ratios && node.ratios.length === children.length ? [...node.ratios] : children.map(() => 1 / children.length);
  const k = children.length;
  let result = [];

  if (direction === "vertical") {
    const usableW = Math.max(1, w - (k - 1) * wall);
    let curX = x;
    for (let i = 0; i < k; i++) {
      const cw = usableW * ratios[i];
      result = result.concat(computeCells(children[i], curX, y, cw, d, wall));
      curX += cw + wall;
    }
  } else {
    const usableD = Math.max(1, d - (k - 1) * wall);
    let curY = y;
    for (let i = 0; i < k; i++) {
      const cd = usableD * ratios[i];
      result = result.concat(computeCells(children[i], x, curY, w, cd, wall));
      curY += cd + wall;
    }
  }
  return result;
}

// Find Dividers in Tree for Dragging
function findDividers(node, x, y, w, d, wall) {
  let dividers = [];
  if (!node.children || node.children.length < 2) return dividers;

  const direction = node.direction || "vertical";
  const children = node.children;
  const ratios = node.ratios && node.ratios.length === children.length ? node.ratios : children.map(() => 1 / children.length);
  const k = children.length;

  if (direction === "vertical") {
    const usableW = Math.max(1, w - (k - 1) * wall);
    let curX = x;
    for (let i = 0; i < k; i++) {
      const cw = usableW * ratios[i];
      if (i < k - 1) {
        dividers.push({
          parentNode: node,
          index: i,
          direction: "vertical",
          x: curX + cw,
          y: y,
          w: wall,
          d: d,
          totalSpan: usableW,
          startPos: x
        });
      }
      dividers = dividers.concat(findDividers(children[i], curX, y, cw, d, wall));
      curX += cw + wall;
    }
  } else {
    const usableD = Math.max(1, d - (k - 1) * wall);
    let curY = y;
    for (let i = 0; i < k; i++) {
      const cd = usableD * ratios[i];
      if (i < k - 1) {
        dividers.push({
          parentNode: node,
          index: i,
          direction: "horizontal",
          x: x,
          y: curY + cd,
          w: w,
          d: wall,
          totalSpan: usableD,
          startPos: y
        });
      }
      dividers = dividers.concat(findDividers(children[i], x, curY, w, cd, wall));
      curY += cd + wall;
    }
  }
  return dividers;
}

// Node Finder & Mutator
function findNodeById(node, id) {
  if (node.id === id) return node;
  if (node.children) {
    for (const child of node.children) {
      const found = findNodeById(child, id);
      if (found) return found;
    }
  }
  return null;
}

function findParentNode(parent, childId) {
  if (!parent.children) return null;
  for (const child of parent.children) {
    if (child.id === childId) return parent;
    const found = findParentNode(child, childId);
    if (found) return found;
  }
  return null;
}

// History Stack (Undo / Redo)
function pushHistory() {
  if (state.historyIndex < state.history.length - 1) {
    state.history = state.history.slice(0, state.historyIndex + 1);
  }
  state.history.push(JSON.parse(JSON.stringify(state.config)));
  if (state.history.length > 30) state.history.shift();
  state.historyIndex = state.history.length - 1;
  updateHistoryButtons();
}

function undo() {
  if (state.historyIndex > 0) {
    state.historyIndex--;
    state.config = JSON.parse(JSON.stringify(state.history[state.historyIndex]));
    syncControlsFromConfig();
    renderAll();
    updateHistoryButtons();
  }
}

function redo() {
  if (state.historyIndex < state.history.length - 1) {
    state.historyIndex++;
    state.config = JSON.parse(JSON.stringify(state.history[state.historyIndex]));
    syncControlsFromConfig();
    renderAll();
    updateHistoryButtons();
  }
}

function updateHistoryButtons() {
  const btnUndo = document.getElementById("btnUndo");
  const btnRedo = document.getElementById("btnRedo");
  if (btnUndo) btnUndo.disabled = state.historyIndex <= 0;
  if (btnRedo) btnRedo.disabled = state.historyIndex >= state.history.length - 1;
}

// ----------------------------------------------------
// 2D Interactive Canvas Editor
// ----------------------------------------------------
let canvas, ctx;
let canvasScale = 1;
let canvasOffsetX = 0;
let canvasOffsetY = 0;

function init2DCanvas() {
  canvas = document.getElementById("canvas2d");
  ctx = canvas.getContext("2d");

  window.addEventListener("resize", resize2DCanvas);
  resize2DCanvas();

  // Mouse interaction
  canvas.addEventListener("mousemove", onCanvasMouseMove);
  canvas.addEventListener("mousedown", onCanvasMouseDown);
  window.addEventListener("mouseup", onCanvasMouseUp);

  // Touch interaction for smartphones / tablets
  canvas.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    onCanvasMouseMove(touch, 14);
    onCanvasMouseDown(touch);
    if (state.dragDivider || state.hoveredCellId) {
      e.preventDefault();
    }
  }, { passive: false });

  canvas.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 1 || !state.dragDivider) return;
    e.preventDefault();
    onCanvasMouseMove(e.touches[0], 14);
  }, { passive: false });

  canvas.addEventListener("touchend", () => {
    onCanvasMouseUp();
  });
  canvas.addEventListener("touchcancel", () => {
    onCanvasMouseUp();
  });
}

function resize2DCanvas() {
  const wrapper = document.getElementById("canvasWrapper");
  if (!wrapper || !canvas) return;
  const rect = wrapper.getBoundingClientRect();
  canvas.width = rect.width;
  canvas.height = rect.height;
  draw2D();
}

function getTrayInnerBounds() {
  const cfg = state.config;
  const innerW = cfg.width - 2 * cfg.wall_thickness;
  const innerD = cfg.depth - 2 * cfg.wall_thickness;
  return { innerW, innerD };
}

function draw2D() {
  if (!canvas || !ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const cfg = state.config;
  const padding = canvas.width < 460 ? 28 : 45;
  const availW = canvas.width - padding * 2;
  const availH = canvas.height - padding * 2;

  // Fit tray in canvas preserving aspect ratio
  canvasScale = Math.min(availW / cfg.width, availH / cfg.depth);
  canvasOffsetX = (canvas.width - cfg.width * canvasScale) / 2;
  canvasOffsetY = (canvas.height - cfg.depth * canvasScale) / 2;

  // Helper for coordinates
  const toX = (val) => canvasOffsetX + val * canvasScale;
  const toY = (val) => canvasOffsetY + val * canvasScale;
  const toDim = (val) => val * canvasScale;

  // 1. Draw Outer Tray Shell
  const trayX = toX(0);
  const trayY = toY(0);
  const trayW = toDim(cfg.width);
  const trayH = toDim(cfg.depth);
  const rOut = Math.min(toDim(cfg.outer_radius), trayW / 2, trayH / 2);

  ctx.save();
  ctx.fillStyle = "#1e242c";
  ctx.strokeStyle = "#384556";
  ctx.lineWidth = 2;
  roundRect(ctx, trayX, trayY, trayW, trayH, rOut, true, true);
  ctx.restore();

  // 2. Draw Floor / Wall Border
  const wallPx = toDim(cfg.wall_thickness);
  const innerX = trayX + wallPx;
  const innerY = trayY + wallPx;
  const innerW_px = trayW - 2 * wallPx;
  const innerH_px = trayH - 2 * wallPx;

  // 3. Draw Inner Leaf Cells
  const { innerW, innerD } = getTrayInnerBounds();
  const cells = computeCells(cfg.layout, 0, 0, innerW, innerD, cfg.wall_thickness);

  cells.forEach((cell) => {
    const cx = innerX + toDim(cell.x);
    const cy = innerY + toDim(cell.y);
    const cw = toDim(cell.w);
    const ch = toDim(cell.d);
    const cellR = Math.min(toDim(cfg.inner_radius), cw / 4, ch / 4);

    const isSelected = state.selectedCellId === cell.id;
    const isHovered = state.hoveredCellId === cell.id && !state.dragDivider;

    ctx.save();
    if (isSelected) {
      ctx.fillStyle = "rgba(249, 115, 22, 0.22)";
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = 2.5;
    } else if (isHovered) {
      ctx.fillStyle = "rgba(249, 115, 22, 0.1)";
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 1.5;
    } else {
      ctx.fillStyle = "#161b22";
      ctx.strokeStyle = "#2b3442";
      ctx.lineWidth = 1;
    }

    roundRect(ctx, cx, cy, cw, ch, cellR, true, true);

    // Bottom scoop visual indicator (dashed contour inside)
    if (cell.scoop && cfg.scoop_radius > 0.5 && cw > 30 && ch > 30) {
      const scoopPx = Math.min(toDim(cfg.scoop_radius), cw / 6, ch / 6);
      ctx.strokeStyle = "rgba(6, 182, 212, 0.35)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      roundRect(ctx, cx + scoopPx, cy + scoopPx, cw - 2 * scoopPx, ch - 2 * scoopPx, Math.max(0, cellR - scoopPx), false, true);
      ctx.setLineDash([]);
    }

    // Cell Text: Name and Dimensions
    if (cw > 45 && ch > 24) {
      ctx.fillStyle = isSelected ? "#ffffff" : "#cbd5e1";
      ctx.font = `600 ${Math.max(10, Math.min(13, cw / 8))}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const displayName = cell.name || "Compartimento";
      ctx.fillText(displayName, cx + cw / 2, cy + ch / 2 - (ch > 36 ? 8 : 0));

      if (ch > 36) {
        ctx.fillStyle = isSelected ? "#fed7aa" : "#94a3b8";
        ctx.font = `500 ${Math.max(9, Math.min(11, cw / 9))}px JetBrains Mono, monospace`;
        const dimText = `${cell.w.toFixed(1)} × ${cell.d.toFixed(1)} mm`;
        ctx.fillText(dimText, cx + cw / 2, cy + ch / 2 + 10);
      }
    }

    ctx.restore();
  });

  // 4. Draw Dividers & Highlight Hovered Divider
  const dividers = findDividers(cfg.layout, 0, 0, innerW, innerD, cfg.wall_thickness);
  dividers.forEach((div) => {
    const dx = innerX + toDim(div.x);
    const dy = innerY + toDim(div.y);
    const dw = toDim(div.w);
    const dh = toDim(div.d);

    const isHovered = state.hoveredDivider &&
      state.hoveredDivider.parentNode === div.parentNode &&
      state.hoveredDivider.index === div.index;

    ctx.save();
    if (isHovered || (state.dragDivider && state.dragDivider.divider.parentNode === div.parentNode && state.dragDivider.divider.index === div.index)) {
      ctx.fillStyle = "#f97316";
      ctx.shadowColor = "#f97316";
      ctx.shadowBlur = 8;
    } else {
      ctx.fillStyle = "#334155";
    }
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();
  });

  // 5. Draw Outer Dimension Annotation Tags
  ctx.save();
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 11px JetBrains Mono, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`${cfg.width} mm (Largura)`, trayX + trayW / 2, trayY - 14);

  ctx.save();
  ctx.translate(trayX - 16, trayY + trayH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(`${cfg.depth} mm (Prof.)`, 0, 0);
  ctx.restore();

  ctx.restore();
}

function roundRect(ctx, x, y, width, height, radius, fill, stroke) {
  if (typeof radius === 'undefined') radius = 5;
  radius = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

// Canvas Mouse Handlers
function getCanvasMousePos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top
  };
}

function onCanvasMouseMove(e, hitPadding = 5) {
  const pos = getCanvasMousePos(e);
  const cfg = state.config;
  const { innerW, innerD } = getTrayInnerBounds();
  const toX = (val) => canvasOffsetX + val * canvasScale;
  const toY = (val) => canvasOffsetY + val * canvasScale;
  const toDim = (val) => val * canvasScale;
  const innerX = toX(cfg.wall_thickness);
  const innerY = toY(cfg.wall_thickness);

  // If currently dragging a divider
  if (state.dragDivider) {
    const { divider, startMouseX, startMouseY, initialRatios } = state.dragDivider;
    const parent = divider.parentNode;
    const idx = divider.index;

    if (divider.direction === "vertical") {
      const deltaMm = (pos.x - startMouseX) / canvasScale;
      const deltaRatio = deltaMm / divider.totalSpan;
      
      const newR0 = Math.max(0.1, initialRatios[idx] + deltaRatio);
      const newR1 = Math.max(0.1, initialRatios[idx + 1] - deltaRatio);
      const totalTwo = initialRatios[idx] + initialRatios[idx + 1];

      if (newR0 + newR1 > 0.05 && newR0 > 0.05 && newR1 > 0.05) {
        parent.ratios[idx] = newR0;
        parent.ratios[idx + 1] = newR1;
        draw2D();
        update3DMeshDebounced();
      }
    } else {
      const deltaMm = (pos.y - startMouseY) / canvasScale;
      const deltaRatio = deltaMm / divider.totalSpan;

      const newR0 = Math.max(0.1, initialRatios[idx] + deltaRatio);
      const newR1 = Math.max(0.1, initialRatios[idx + 1] - deltaRatio);

      if (newR0 + newR1 > 0.05 && newR0 > 0.05 && newR1 > 0.05) {
        parent.ratios[idx] = newR0;
        parent.ratios[idx + 1] = newR1;
        draw2D();
        update3DMeshDebounced();
      }
    }
    return;
  }

  // Check hover over dividers
  const dividers = findDividers(cfg.layout, 0, 0, innerW, innerD, cfg.wall_thickness);
  let foundDiv = null;

  for (const div of dividers) {
    const dx = innerX + toDim(div.x) - (div.direction === "vertical" ? hitPadding : 0);
    const dy = innerY + toDim(div.y) - (div.direction === "horizontal" ? hitPadding : 0);
    const dw = toDim(div.w) + (div.direction === "vertical" ? hitPadding * 2 : 0);
    const dh = toDim(div.d) + (div.direction === "horizontal" ? hitPadding * 2 : 0);

    if (pos.x >= dx && pos.x <= dx + dw && pos.y >= dy && pos.y <= dy + dh) {
      foundDiv = div;
      break;
    }
  }

  if (foundDiv) {
    state.hoveredDivider = foundDiv;
    state.hoveredCellId = null;
    canvas.style.cursor = foundDiv.direction === "vertical" ? "col-resize" : "row-resize";
    draw2D();
    return;
  } else {
    state.hoveredDivider = null;
  }

  // Check hover over cells
  const cells = computeCells(cfg.layout, 0, 0, innerW, innerD, cfg.wall_thickness);
  let foundCell = null;

  for (const cell of cells) {
    const cx = innerX + toDim(cell.x);
    const cy = innerY + toDim(cell.y);
    const cw = toDim(cell.w);
    const ch = toDim(cell.d);

    if (pos.x >= cx && pos.x <= cx + cw && pos.y >= cy && pos.y <= cy + ch) {
      foundCell = cell;
      break;
    }
  }

  if (foundCell) {
    state.hoveredCellId = foundCell.id;
    canvas.style.cursor = "pointer";
  } else {
    state.hoveredCellId = null;
    canvas.style.cursor = "default";
  }
  draw2D();
}

function onCanvasMouseDown(e) {
  const pos = getCanvasMousePos(e);

  if (state.hoveredDivider) {
    state.dragDivider = {
      divider: state.hoveredDivider,
      startMouseX: pos.x,
      startMouseY: pos.y,
      initialRatios: [...state.hoveredDivider.parentNode.ratios]
    };
    return;
  }

  if (state.hoveredCellId) {
    selectCell(state.hoveredCellId);
  } else {
    selectCell(null);
  }
}

function onCanvasMouseUp() {
  if (state.dragDivider) {
    state.dragDivider = null;
    pushHistory();
    renderAll();
  }
}

function selectCell(cellId) {
  state.selectedCellId = cellId;
  const toolbar = document.getElementById("cellToolbar");
  const badge = document.getElementById("cellSelectionBadge");
  const inputName = document.getElementById("inputCellName");

  if (cellId) {
    const node = findNodeById(state.config.layout, cellId);
    if (node) {
      badge.textContent = `Célula: ${node.name || "Selecionada"}`;
      inputName.value = node.name || "";
      toolbar.style.display = "flex";
    }
  } else {
    badge.textContent = "Nenhuma célula selecionada";
    toolbar.style.display = "none";
  }

  draw2D();
  updateCellsListUI();
  updateSelectedCellDimInputs();
}

function findAxisSplitForCell(node, cellId, axisDir, x, y, w, d, wall) {
  if (!node.children || node.children.length === 0) {
    return null;
  }
  const dir = node.direction || "vertical";
  const k = node.children.length;
  let ratios = Array.isArray(node.ratios) ? node.ratios.slice() : [];
  const sum = ratios.reduce((a, b) => a + b, 0);
  ratios = (ratios.length === k && sum > 0) ? ratios.map(r => r / sum) : Array(k).fill(1 / k);

  let foundMatch = null;
  if (dir === "vertical") {
    const usableW = Math.max(1, w - (k - 1) * wall);
    let curX = x;
    for (let i = 0; i < k; i++) {
      const cw = usableW * ratios[i];
      const child = node.children[i];
      if (child.id === cellId || findNodeById(child, cellId)) {
        const deeper = findAxisSplitForCell(child, cellId, axisDir, curX, y, cw, d, wall);
        if (deeper) return deeper;
        if (axisDir === "vertical" && k > 1) {
          foundMatch = { parentNode: node, childIndex: i, usableSpan: usableW, ratios };
        }
        return foundMatch;
      }
      curX += cw + wall;
    }
  } else {
    const usableD = Math.max(1, d - (k - 1) * wall);
    let curY = y;
    for (let i = 0; i < k; i++) {
      const cd = usableD * ratios[i];
      const child = node.children[i];
      if (child.id === cellId || findNodeById(child, cellId)) {
        const deeper = findAxisSplitForCell(child, cellId, axisDir, x, curY, w, cd, wall);
        if (deeper) return deeper;
        if (axisDir === "horizontal" && k > 1) {
          foundMatch = { parentNode: node, childIndex: i, usableSpan: usableD, ratios };
        }
        return foundMatch;
      }
      curY += cd + wall;
    }
  }
  return null;
}

function updateSelectedCellDimInputs() {
  const inputW = document.getElementById("inputCellW");
  const inputD = document.getElementById("inputCellD");
  if (!inputW || !inputD) return;
  if (!state.selectedCellId) {
    inputW.value = "";
    inputD.value = "";
    return;
  }
  const { innerW, innerD } = getTrayInnerBounds();
  const cells = computeCells(state.config.layout, 0, 0, innerW, innerD, state.config.wall_thickness);
  const cell = cells.find(c => c.id === state.selectedCellId);
  if (!cell) return;

  const canResizeW = !!findAxisSplitForCell(state.config.layout, state.selectedCellId, "vertical", 0, 0, innerW, innerD, state.config.wall_thickness);
  const canResizeD = !!findAxisSplitForCell(state.config.layout, state.selectedCellId, "horizontal", 0, 0, innerW, innerD, state.config.wall_thickness);

  if (document.activeElement !== inputW) inputW.value = cell.w.toFixed(1);
  if (document.activeElement !== inputD) inputD.value = cell.d.toFixed(1);
  inputW.disabled = !canResizeW;
  inputD.disabled = !canResizeD;
  inputW.title = canResizeW ? "Largura do compartimento (mm)" : "Largura total da bandeja — ajuste em Dimensões Externas";
  inputD.title = canResizeD ? "Profundidade do compartimento (mm)" : "Profundidade total da bandeja — ajuste em Dimensões Externas";
}

function resizeSelectedCellAxis(axisDir, targetMm, commit = false) {
  if (!state.selectedCellId || isNaN(targetMm) || targetMm <= 0) return;
  const { innerW, innerD } = getTrayInnerBounds();
  const split = findAxisSplitForCell(state.config.layout, state.selectedCellId, axisDir, 0, 0, innerW, innerD, state.config.wall_thickness);
  if (!split) return;

  const { parentNode, childIndex, usableSpan, ratios } = split;
  const k = ratios.length;
  const minRatio = Math.min(0.08, 5.0 / usableSpan);
  const maxRatio = Math.max(minRatio, 1.0 - minRatio * (k - 1));
  const targetRatio = Math.max(minRatio, Math.min(maxRatio, targetMm / usableSpan));

  const otherSum = ratios.reduce((acc, r, idx) => idx === childIndex ? acc : acc + r, 0);
  const remaining = 1.0 - targetRatio;
  const newRatios = ratios.map((r, idx) => {
    if (idx === childIndex) return targetRatio;
    return otherSum > 0 ? (r / otherSum) * remaining : remaining / (k - 1);
  });

  parentNode.ratios = newRatios;
  draw2D();
  updateCellsListUI();
  if (commit) {
    pushHistory();
    renderAll();
  } else {
    update3DMeshDebounced();
  }
}

// ----------------------------------------------------
// Cell Operations: Split, Merge, Rename
// ----------------------------------------------------
function splitSelectedCell(direction, parts = 2) {
  if (!state.selectedCellId) return;
  const node = findNodeById(state.config.layout, state.selectedCellId);
  if (!node) return;

  const ratios = Array(parts).fill(1 / parts);
  const originalName = node.name || "Parte";

  const children = [];
  for (let i = 1; i <= parts; i++) {
    children.push({
      id: "c-" + Math.random().toString(36).substr(2, 7),
      name: `${originalName} ${i}`,
      scoop: node.scoop !== undefined ? node.scoop : true,
      partition_height_ratio: node.partition_height_ratio || 1.0
    });
  }

  node.direction = direction;
  node.ratios = ratios;
  node.children = children;
  delete node.name;

  selectCell(children[0].id);
  pushHistory();
  renderAll();
}

function splitSelectedGrid2x2() {
  if (!state.selectedCellId) return;
  const node = findNodeById(state.config.layout, state.selectedCellId);
  if (!node) return;

  const baseName = node.name || "Célula";

  node.direction = "horizontal";
  node.ratios = [0.5, 0.5];
  node.children = [
    {
      id: "row-1-" + Math.random().toString(36).substr(2, 6),
      direction: "vertical",
      ratios: [0.5, 0.5],
      children: [
        { id: "g1-" + Math.random().toString(36).substr(2, 6), name: `${baseName} 1`, scoop: true },
        { id: "g2-" + Math.random().toString(36).substr(2, 6), name: `${baseName} 2`, scoop: true }
      ]
    },
    {
      id: "row-2-" + Math.random().toString(36).substr(2, 6),
      direction: "vertical",
      ratios: [0.5, 0.5],
      children: [
        { id: "g3-" + Math.random().toString(36).substr(2, 6), name: `${baseName} 3`, scoop: true },
        { id: "g4-" + Math.random().toString(36).substr(2, 6), name: `${baseName} 4`, scoop: true }
      ]
    }
  ];
  delete node.name;

  selectCell(node.children[0].children[0].id);
  pushHistory();
  renderAll();
}

function mergeSelectedCell() {
  if (!state.selectedCellId || state.selectedCellId === "root") return;
  const parent = findParentNode(state.config.layout, state.selectedCellId);
  if (!parent || !parent.children) return;

  const idx = parent.children.findIndex(c => c.id === state.selectedCellId);
  if (idx === -1) return;

  if (parent.children.length === 2) {
    // Replace parent with the other child
    const remainingChild = parent.children[idx === 0 ? 1 : 0];
    Object.keys(parent).forEach(k => delete parent[k]);
    Object.assign(parent, remainingChild);
    selectCell(parent.id);
  } else {
    // Remove one child and re-balance ratios
    parent.children.splice(idx, 1);
    parent.ratios.splice(idx, 1);
    const sum = parent.ratios.reduce((a, b) => a + b, 0);
    parent.ratios = parent.ratios.map(r => r / sum);
    selectCell(parent.children[0].id);
  }

  pushHistory();
  renderAll();
}

// ----------------------------------------------------
// Three.js 3D Viewport
// ----------------------------------------------------
let scene, camera, renderer, controls;
let trayMeshGroup, ghostMeshGroup, bedGridGroup, dimRulersGroup;
let trayMaterial, ghostMaterial;

function initThree() {
  const container = document.getElementById("threeContainer");
  if (!container) return;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f1216);

  camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 1, 2000);
  camera.position.set(160, 220, 260);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2 + 0.1;

  // Lighting
  const ambLight = new THREE.AmbientLight(0xffffff, 0.45);
  scene.add(ambLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
  dirLight.position.set(200, 400, 250);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 1024;
  dirLight.shadow.mapSize.height = 1024;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0x90caf9, 0.35);
  fillLight.position.set(-200, 100, -200);
  scene.add(fillLight);

  // Mesh Groups
  trayMeshGroup = new THREE.Group();
  scene.add(trayMeshGroup);

  ghostMeshGroup = new THREE.Group();
  scene.add(ghostMeshGroup);

  bedGridGroup = new THREE.Group();
  scene.add(bedGridGroup);

  dimRulersGroup = new THREE.Group();
  scene.add(dimRulersGroup);

  // Default Materials
  trayMaterial = new THREE.MeshStandardMaterial({
    color: state.filamentColor,
    roughness: 0.35,
    metalness: 0.1,
    side: THREE.DoubleSide
  });

  ghostMaterial = new THREE.MeshStandardMaterial({
    color: 0x90caf9,
    roughness: 0.2,
    transparent: true,
    opacity: 0.35,
    wireframe: false
  });

  updatePrinterBedGrid();

  window.addEventListener("resize", onThreeResize);
  animate();
}

function onThreeResize() {
  const container = document.getElementById("threeContainer");
  if (!container || !renderer || !camera) return;
  if (container.clientWidth === 0 || container.clientHeight === 0) return;
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
}

function animate() {
  requestAnimationFrame(animate);
  if (controls) controls.update();
  if (renderer && scene && camera) renderer.render(scene, camera);
}

function updatePrinterBedGrid() {
  while (bedGridGroup.children.length > 0) {
    bedGridGroup.remove(bedGridGroup.children[0]);
  }

  const [bw, bd] = state.printerBed;

  // Grid floor with 10mm intervals
  const gridHelper = new THREE.GridHelper(Math.max(bw, bd), Math.floor(Math.max(bw, bd) / 10), 0x334155, 0x1e293b);
  gridHelper.position.y = -0.1;
  bedGridGroup.add(gridHelper);

  // Printer Bed Border Line
  const points = [
    new THREE.Vector3(-bw / 2, 0, -bd / 2),
    new THREE.Vector3(bw / 2, 0, -bd / 2),
    new THREE.Vector3(bw / 2, 0, bd / 2),
    new THREE.Vector3(-bw / 2, 0, bd / 2),
    new THREE.Vector3(-bw / 2, 0, -bd / 2)
  ];
  const borderGeo = new THREE.BufferGeometry().setFromPoints(points);
  const borderMat = new THREE.LineBasicMaterial({ color: 0x06b6d4, linewidth: 2 });
  const bedBorder = new THREE.Line(borderGeo, borderMat);
  bedGridGroup.add(bedBorder);
}

// Client-Side Fast Procedural 3D Mesh for 60fps Interaction
function buildFastClientMesh(cfg) {
  const group = new THREE.Group();
  const w = cfg.width;
  const d = cfg.depth;
  const h = cfg.height;
  const wall = cfg.wall_thickness;
  const floor = cfg.floor_thickness;
  const rOut = Math.min(cfg.outer_radius, w / 2, d / 2);
  const wallH = Math.max(1, h - floor);

  // 1. Bottom base plate with rounded corners
  const baseShape = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  baseShape.moveTo(x + rOut, y);
  baseShape.lineTo(x + w - rOut, y);
  baseShape.quadraticCurveTo(x + w, y, x + w, y + rOut);
  baseShape.lineTo(x + w, y + d - rOut);
  baseShape.quadraticCurveTo(x + w, y + d, x + w - rOut, y + d);
  baseShape.lineTo(x + rOut, y + d);
  baseShape.quadraticCurveTo(x, y + d, x, y + d - rOut);
  baseShape.lineTo(x, y + rOut);
  baseShape.quadraticCurveTo(x, y, x + rOut, y);

  const baseGeo = new THREE.ExtrudeGeometry(baseShape, { steps: 1, depth: floor, bevelEnabled: false });
  baseGeo.rotateX(-Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, trayMaterial);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // 2. Outer Perimeter Walls
  // Back Wall (Z = -d/2 + wall/2)
  const backGeo = new THREE.BoxGeometry(w, wallH, wall);
  const backMesh = new THREE.Mesh(backGeo, trayMaterial);
  backMesh.position.set(0, floor + wallH / 2, -d / 2 + wall / 2);
  backMesh.castShadow = true;
  group.add(backMesh);

  // Left Wall (X = -w/2 + wall/2)
  const leftGeo = new THREE.BoxGeometry(wall, wallH, d - 2 * wall);
  const leftMesh = new THREE.Mesh(leftGeo, trayMaterial);
  leftMesh.position.set(-w / 2 + wall / 2, floor + wallH / 2, 0);
  leftMesh.castShadow = true;
  group.add(leftMesh);

  // Right Wall (X = w/2 - wall/2)
  const rightGeo = new THREE.BoxGeometry(wall, wallH, d - 2 * wall);
  const rightMesh = new THREE.Mesh(rightGeo, trayMaterial);
  rightMesh.position.set(w / 2 - wall / 2, floor + wallH / 2, 0);
  rightMesh.castShadow = true;
  group.add(rightMesh);

  // Front Wall (Z = d/2 - wall/2) - with Finger Pull notch if enabled
  const frontZ = d / 2 - wall / 2;
  if (cfg.finger_pull) {
    const fp_w = Math.min(cfg.finger_pull_width || 32, w * 0.7);
    const fp_h = Math.min(cfg.finger_pull_depth || 12, wallH * 0.85);
    const sideW = (w - fp_w) / 2;

    // Left side of front wall
    if (sideW > 1) {
      const fLeftGeo = new THREE.BoxGeometry(sideW, wallH, wall);
      const fLeftMesh = new THREE.Mesh(fLeftGeo, trayMaterial);
      fLeftMesh.position.set(-w / 2 + sideW / 2, floor + wallH / 2, frontZ);
      group.add(fLeftMesh);
    }
    // Right side of front wall
    if (sideW > 1) {
      const fRightGeo = new THREE.BoxGeometry(sideW, wallH, wall);
      const fRightMesh = new THREE.Mesh(fRightGeo, trayMaterial);
      fRightMesh.position.set(w / 2 - sideW / 2, floor + wallH / 2, frontZ);
      group.add(fRightMesh);
    }
    // Bottom part below notch
    const underH = wallH - fp_h;
    if (underH > 1) {
      const fUnderGeo = new THREE.BoxGeometry(fp_w, underH, wall);
      const fUnderMesh = new THREE.Mesh(fUnderGeo, trayMaterial);
      fUnderMesh.position.set(0, floor + underH / 2, frontZ);
      group.add(fUnderMesh);
    }
  } else {
    const frontGeo = new THREE.BoxGeometry(w, wallH, wall);
    const frontMesh = new THREE.Mesh(frontGeo, trayMaterial);
    frontMesh.position.set(0, floor + wallH / 2, frontZ);
    frontMesh.castShadow = true;
    group.add(frontMesh);
  }

  // 3. Front Label Holder (Angled 45° plate on top front edge)
  if (cfg.label_holder) {
    const lw = Math.min(cfg.label_width || 60, w * 0.8);
    const lh = Math.min(cfg.label_height || 14, wallH * 0.7);
    const lt = 2.4;
    const labelGeo = new THREE.BoxGeometry(lw, lh, lt);
    const labelMesh = new THREE.Mesh(labelGeo, trayMaterial);
    labelMesh.position.set(0, floor + wallH - lh * 0.2, frontZ + lt);
    labelMesh.rotation.x = -Math.PI / 4.5;
    labelMesh.castShadow = true;
    group.add(labelMesh);
  }

  // 4. Inner Compartment Dividers (Respecting Partition Height)
  const partRatio = Math.max(0.2, Math.min(1.0, (cfg.partition_height || 100) / 100.0));
  const dividerH = wallH * partRatio;

  const { innerW, innerD } = getTrayInnerBounds();
  const dividers = findDividers(cfg.layout, 0, 0, innerW, innerD, wall);

  const xStart = -innerW / 2;
  const yStart = -innerD / 2;

  dividers.forEach(div => {
    let divGeo;
    let px, pz;
    if (div.direction === "vertical") {
      // Divider runs along depth (Three.js Z)
      divGeo = new THREE.BoxGeometry(wall, dividerH, div.d);
      px = xStart + div.x + wall / 2;
      pz = yStart + div.y + div.d / 2;
    } else {
      // Divider runs along width (Three.js X)
      divGeo = new THREE.BoxGeometry(div.w, dividerH, wall);
      px = xStart + div.x + div.w / 2;
      pz = yStart + div.y + wall / 2;
    }
    const divMesh = new THREE.Mesh(divGeo, trayMaterial);
    divMesh.position.set(px, floor + dividerH / 2, pz);
    divMesh.castShadow = true;
    divMesh.receiveShadow = true;
    group.add(divMesh);
  });

  return group;
}

let update3DTimeout = null;
function update3DMeshDebounced() {
  if (update3DTimeout) clearTimeout(update3DTimeout);
  update3DTimeout = setTimeout(update3DMesh, 80);
}

function update3DMesh() {
  if (!trayMeshGroup) return;

  // Clear existing
  while (trayMeshGroup.children.length > 0) {
    trayMeshGroup.remove(trayMeshGroup.children[0]);
  }
  while (ghostMeshGroup.children.length > 0) {
    ghostMeshGroup.remove(ghostMeshGroup.children[0]);
  }

  // Instant fast client procedural mesh (includes finger pull, lowered dividers, label holder)
  const clientMesh = buildFastClientMesh(state.config);
  trayMeshGroup.add(clientMesh);

  // Ghost stacking tray
  if (state.showStackGhost) {
    const ghostMesh = buildFastClientMesh(state.config);
    ghostMesh.traverse((child) => {
      if (child.isMesh) child.material = ghostMaterial;
    });
    ghostMesh.position.y = state.config.height - (state.config.stack_lip_height || 2.5);
    ghostMeshGroup.add(ghostMesh);
  }

  update3DRulers();
  fetchServerMeshDebounced();
}

function update3DRulers() {
  while (dimRulersGroup.children.length > 0) {
    dimRulersGroup.remove(dimRulersGroup.children[0]);
  }

  const w = state.config.width;
  const d = state.config.depth;
  const h = state.config.height;

  // X dimension line in front
  const xPts = [
    new THREE.Vector3(-w / 2, 1, d / 2 + 12),
    new THREE.Vector3(w / 2, 1, d / 2 + 12)
  ];
  const xGeo = new THREE.BufferGeometry().setFromPoints(xPts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x94a3b8 });
  dimRulersGroup.add(new THREE.Line(xGeo, lineMat));

  // Z dimension line on corner
  const zPts = [
    new THREE.Vector3(w / 2 + 12, 0, d / 2),
    new THREE.Vector3(w / 2 + 12, h, d / 2)
  ];
  const zGeo = new THREE.BufferGeometry().setFromPoints(zPts);
  dimRulersGroup.add(new THREE.Line(zGeo, lineMat));
}

// Client-Side Manifold3D WASM CAD Mesh & Stats Sync (Debounced 200ms)
let cadMeshTimeout = null;
let cadRenderTicket = 0;

function fetchServerMeshDebounced() {
  if (cadMeshTimeout) clearTimeout(cadMeshTimeout);
  cadMeshTimeout = setTimeout(buildClientCadMesh, 200);
}

async function buildClientCadMesh() {
  const ticket = ++cadRenderTicket;
  try {
    const data = await generateMeshData(state.config);
    if (ticket !== cadRenderTicket) return; // stale render
    if (data.success && data.vertices && data.faces && data.vertices.length > 0) {
      applyCadMesh(data);
    }
  } catch (err) {
    console.warn("WASM CAD mesh fallback to procedural preview:", err);
  }
}

function applyCadMesh(data) {
  if (!trayMeshGroup) return;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
  geo.setIndex(new THREE.BufferAttribute(data.faces, 1));
  geo.computeVertexNormals();

  // Convert from CAD orientation (Z up, Y depth) to Three.js (Y up, -Z depth)
  geo.rotateX(-Math.PI / 2);

  const cadMesh = new THREE.Mesh(geo, trayMaterial);
  cadMesh.castShadow = true;
  cadMesh.receiveShadow = true;

  // Replace fast preview with exact watertight CAD mesh
  while (trayMeshGroup.children.length > 0) {
    trayMeshGroup.remove(trayMeshGroup.children[0]);
  }
  trayMeshGroup.add(cadMesh);

  if (state.showStackGhost) {
    while (ghostMeshGroup.children.length > 0) {
      ghostMeshGroup.remove(ghostMeshGroup.children[0]);
    }
    const ghost = new THREE.Mesh(geo.clone(), ghostMaterial);
    ghost.position.y = state.config.height - (state.config.stack_lip_height || 2.5);
    ghostMeshGroup.add(ghost);
  }

  if (data.stats) {
    updateStatsUI(data.stats);
  }
}

function updateStatsUI(stats) {
  document.getElementById("statWeightPla").textContent = `${stats.weight_pla_g} g`;
  document.getElementById("statWeightPetg").textContent = `${stats.weight_petg_g} g`;
  document.getElementById("statWeightAbs").textContent = `${stats.weight_abs_g} g`;
  document.getElementById("statVolume").textContent = `${stats.volume_cm3} cm³`;
  document.getElementById("statPrintTime").textContent = `~${stats.print_time_minutes} min`;
  document.getElementById("statTriangles").textContent = stats.triangle_count ? stats.triangle_count.toLocaleString() : "--";
  document.getElementById("statCompartments").textContent = `${stats.compartments_count} Compartimento${stats.compartments_count > 1 ? 's' : ''}`;
}

function updateCellsListUI() {
  const container = document.getElementById("cellsList");
  if (!container) return;
  container.innerHTML = "";

  const { innerW, innerD } = getTrayInnerBounds();
  const cells = computeCells(state.config.layout, 0, 0, innerW, innerD, state.config.wall_thickness);

  cells.forEach(c => {
    const div = document.createElement("div");
    div.className = `cell-list-item ${state.selectedCellId === c.id ? "selected" : ""}`;
    div.innerHTML = `
      <span class="c-name">${c.name || "Compartimento"}</span>
      <span class="c-dim">${c.w.toFixed(1)} × ${c.d.toFixed(1)} mm</span>
    `;
    div.onclick = () => selectCell(c.id);
    container.appendChild(div);
  });
}

function checkPrinterBedFootprint() {
  const [bw, bd] = state.printerBed;
  const statusEl = document.getElementById("printerBedStatus");
  const exceeds = state.config.width > bw || state.config.depth > bd;

  if (exceeds) {
    statusEl.className = "bed-status warning";
    statusEl.textContent = `⚠️ Excede a mesa (${state.config.width}x${state.config.depth} > ${bw}x${bd} mm)`;
  } else {
    statusEl.className = "bed-status ok";
    statusEl.textContent = `✓ Cabe na mesa da impressora (${state.config.width}x${state.config.depth} mm)`;
  }
}

// ----------------------------------------------------
// UI Bindings & Event Listeners
// ----------------------------------------------------
function bindInputs() {
  // Sync Range and Number inputs
  function bindPair(rangeId, inputId, badgeId, key, suffix = " mm", callback = null) {
    const range = document.getElementById(rangeId);
    const input = document.getElementById(inputId);
    const badge = document.getElementById(badgeId);

    function update(val, pushHist = true) {
      let num = parseFloat(val);
      if (isNaN(num)) {
        input.value = state.config[key];
        return;
      }
      const minVal = parseFloat(input.min);
      const maxVal = parseFloat(input.max);
      if (!isNaN(minVal)) num = Math.max(minVal, num);
      if (!isNaN(maxVal)) num = Math.min(maxVal, num);

      range.value = num;
      input.value = num;
      badge.textContent = `${num}${suffix}`;
      state.config[key] = num;
      if (callback) callback(num);
      if (pushHist) pushHistory();
      renderAll();
    }

    range.addEventListener("input", (e) => {
      const num = parseFloat(e.target.value);
      badge.textContent = `${num}${suffix}`;
      input.value = num;
      state.config[key] = num;
      if (callback) callback(num);
      renderAll(false);
    });

    range.addEventListener("change", (e) => update(e.target.value, true));

    input.addEventListener("focus", () => input.select());
    input.addEventListener("input", (e) => {
      const num = parseFloat(e.target.value);
      const minVal = parseFloat(input.min);
      const maxVal = parseFloat(input.max);
      if (isNaN(num) || num <= 0) return;
      if (!isNaN(minVal) && num < minVal) return;
      if (!isNaN(maxVal) && num > maxVal) return;
      range.value = num;
      badge.textContent = `${num}${suffix}`;
      state.config[key] = num;
      if (callback) callback(num);
      renderAll(false);
    });
    input.addEventListener("change", (e) => update(e.target.value, true));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        update(e.target.value, true);
        input.blur();
      }
    });
  }

  bindPair("rangeWidth", "inputWidth", "valWidth", "width", " mm", checkPrinterBedFootprint);
  bindPair("rangeDepth", "inputDepth", "valDepth", "depth", " mm", checkPrinterBedFootprint);
  bindPair("rangeHeight", "inputHeight", "valHeight", "height", " mm");
  bindPair("rangeWall", "inputWall", "valWall", "wall_thickness", " mm");
  bindPair("rangeFloor", "inputFloor", "valFloor", "floor_thickness", " mm");
  bindPair("rangeOuterRadius", "inputOuterRadius", "valOuterRadius", "outer_radius", " mm");
  bindPair("rangeScoopRadius", "inputScoopRadius", "valScoopRadius", "scoop_radius", " mm");
  bindPair("rangePartHeight", "inputPartHeight", "valPartHeight", "partition_height", "%", (val) => {
    const mm = ((state.config.height - state.config.floor_thickness) * (val / 100.0)).toFixed(1);
    document.getElementById("valPartHeight").textContent = `${val}% (${mm} mm)`;
  });

  // Wall Pattern Inputs
  const selPattern = document.getElementById("selectWallPattern");
  const patternOpts = document.getElementById("patternOptions");
  const valPattern = document.getElementById("valWallPattern");

  selPattern.addEventListener("change", (e) => {
    state.config.wall_pattern = e.target.value;
    const isSolid = e.target.value === "solid";
    patternOpts.style.display = isSolid ? "none" : "flex";
    valPattern.textContent = selPattern.options[selPattern.selectedIndex].text;
    pushHistory();
    renderAll();
  });

  bindPair("rangeHoleSize", "inputHoleSize", "valHoleSize", "pattern_hole_size", " mm");
  bindPair("rangeSpacing", "inputSpacing", "valSpacing", "pattern_spacing", " mm");

  document.getElementById("selectPatternWalls").addEventListener("change", (e) => {
    state.config.pattern_walls = e.target.value;
    pushHistory();
    renderAll();
  });

  // Finger Pull & Sub-options
  const checkFP = document.getElementById("checkFingerPull");
  const fpOpts = document.getElementById("fingerPullOptions");
  checkFP.addEventListener("change", (e) => {
    state.config.finger_pull = e.target.checked;
    fpOpts.style.display = e.target.checked ? "flex" : "none";
    pushHistory();
    renderAll();
  });
  bindPair("rangeFingerPullW", "inputFingerPullW", "valFingerPullW", "finger_pull_width", " mm");
  bindPair("rangeFingerPullD", "inputFingerPullD", "valFingerPullD", "finger_pull_depth", " mm");

  // Label Holder & Sub-options
  const checkLH = document.getElementById("checkLabelHolder");
  const lhOpts = document.getElementById("labelHolderOptions");
  checkLH.addEventListener("change", (e) => {
    state.config.label_holder = e.target.checked;
    lhOpts.style.display = e.target.checked ? "flex" : "none";
    pushHistory();
    renderAll();
  });
  bindPair("rangeLabelW", "inputLabelW", "valLabelW", "label_width", " mm");

  // Checkboxes
  document.getElementById("checkStackable").addEventListener("change", (e) => {
    state.config.stackable = e.target.checked;
    pushHistory();
    renderAll();
  });

  // Printer Bed
  document.getElementById("selectPrinter").addEventListener("change", (e) => {
    const [w, d] = e.target.value.split(",").map(Number);
    state.printerBed = [w, d];
    updatePrinterBedGrid();
    checkPrinterBedFootprint();
  });

  // Color Palette
  document.querySelectorAll(".color-dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      document.querySelectorAll(".color-dot").forEach(d => d.classList.remove("active"));
      dot.classList.add("active");
      state.filamentColor = dot.dataset.color;
      trayMaterial.color.set(state.filamentColor);
    });
  });

  // Cell Action Toolbar
  document.getElementById("btnSplitV").addEventListener("click", () => splitSelectedCell("vertical", 2));
  document.getElementById("btnSplitH").addEventListener("click", () => splitSelectedCell("horizontal", 2));
  document.getElementById("btnSplitGrid").addEventListener("click", splitSelectedGrid2x2);
  document.getElementById("btnMergeCell").addEventListener("click", mergeSelectedCell);

  document.getElementById("inputCellName").addEventListener("input", (e) => {
    if (!state.selectedCellId) return;
    const node = findNodeById(state.config.layout, state.selectedCellId);
    if (node) {
      node.name = e.target.value;
      draw2D();
      updateCellsListUI();
    }
  });

  document.getElementById("inputCellName").addEventListener("change", () => {
    pushHistory();
  });

  const inputCellW = document.getElementById("inputCellW");
  const inputCellD = document.getElementById("inputCellD");
  if (inputCellW) {
    inputCellW.addEventListener("focus", () => inputCellW.select());
    inputCellW.addEventListener("input", (e) => resizeSelectedCellAxis("vertical", parseFloat(e.target.value), false));
    inputCellW.addEventListener("change", (e) => resizeSelectedCellAxis("vertical", parseFloat(e.target.value), true));
    inputCellW.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        resizeSelectedCellAxis("vertical", parseFloat(e.target.value), true);
        inputCellW.blur();
      }
    });
  }
  if (inputCellD) {
    inputCellD.addEventListener("focus", () => inputCellD.select());
    inputCellD.addEventListener("input", (e) => resizeSelectedCellAxis("horizontal", parseFloat(e.target.value), false));
    inputCellD.addEventListener("change", (e) => resizeSelectedCellAxis("horizontal", parseFloat(e.target.value), true));
    inputCellD.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        resizeSelectedCellAxis("horizontal", parseFloat(e.target.value), true);
        inputCellD.blur();
      }
    });
  }

  // Top Toolbar
  document.getElementById("btnUndo").addEventListener("click", undo);
  document.getElementById("btnRedo").addEventListener("click", redo);
  document.getElementById("btnReset").addEventListener("click", () => {
    if (confirm("Deseja redefinir para a configuração inicial padrão?")) {
      state.config = JSON.parse(JSON.stringify(window.DEFAULT_CONFIG));
      syncControlsFromConfig();
      pushHistory();
      renderAll();
    }
  });

  // Keyboard Shortcuts: Ctrl+Z / Ctrl+Y
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
      e.preventDefault();
      undo();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.shiftKey && e.key === "z"))) {
      e.preventDefault();
      redo();
    }
  });

  // View Tabs
  document.querySelectorAll(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".view-tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      const mode = tab.dataset.tab;
      state.activeTab = mode;
      const container = document.getElementById("viewsContainer");
      container.className = `views-container ${mode === "split" ? "split-mode" : "tab-" + mode}`;
      setTimeout(() => {
        resize2DCanvas();
        onThreeResize();
      }, 50);
    });
  });

  // Viewport Tools
  document.getElementById("btnToggleStackGhost").addEventListener("click", (e) => {
    state.showStackGhost = !state.showStackGhost;
    e.target.classList.toggle("active", state.showStackGhost);
    update3DMesh();
  });

  document.getElementById("btnToggleXRay").addEventListener("click", (e) => {
    state.xrayMode = !state.xrayMode;
    e.target.classList.toggle("active", state.xrayMode);
    trayMaterial.transparent = state.xrayMode;
    trayMaterial.opacity = state.xrayMode ? 0.45 : 1.0;
  });

  document.getElementById("btnResetCamera").addEventListener("click", () => {
    camera.position.set(160, 220, 260);
    controls.target.set(0, state.config.height / 2, 0);
  });

  // Camera Overlay Shortcuts
  document.querySelectorAll(".cam-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      const targetY = state.config.height / 2;
      controls.target.set(0, targetY, 0);
      if (view === "iso") {
        camera.position.set(160, 220, 260);
      } else if (view === "top") {
        camera.position.set(0, 360, 0);
      } else if (view === "front") {
        camera.position.set(0, targetY, 320);
      }
    });
  });

  // Presets
  loadPresets();

  // Export Buttons
  document.getElementById("btnExportSTL").addEventListener("click", exportSTL);
  document.getElementById("btnExport3MF").addEventListener("click", export3MF);
  document.getElementById("btnSaveJson").addEventListener("click", saveProjectJson);
  document.getElementById("fileLoadJson").addEventListener("change", loadProjectJson);
}

function syncControlsFromConfig() {
  const cfg = state.config;
  const setVal = (id, badgeId, val, suffix) => {
    const el = document.getElementById(id);
    const range = document.getElementById(id.replace("input", "range"));
    const badge = document.getElementById(badgeId);
    if (el) el.value = val;
    if (range) range.value = val;
    if (badge) badge.textContent = `${val}${suffix}`;
  };

  setVal("inputWidth", "valWidth", cfg.width, " mm");
  setVal("inputDepth", "valDepth", cfg.depth, " mm");
  setVal("inputHeight", "valHeight", cfg.height, " mm");
  setVal("inputWall", "valWall", cfg.wall_thickness, " mm");
  setVal("inputFloor", "valFloor", cfg.floor_thickness, " mm");
  setVal("inputOuterRadius", "valOuterRadius", cfg.outer_radius, " mm");
  setVal("inputScoopRadius", "valScoopRadius", cfg.scoop_radius, " mm");

  const partH = cfg.partition_height !== undefined ? cfg.partition_height : 100;
  const mm = ((cfg.height - cfg.floor_thickness) * (partH / 100.0)).toFixed(1);
  const partEl = document.getElementById("inputPartHeight");
  const partRange = document.getElementById("rangePartHeight");
  if (partEl) partEl.value = partH;
  if (partRange) partRange.value = partH;
  document.getElementById("valPartHeight").textContent = `${partH}% (${mm} mm)`;

  // Wall Pattern
  const selPattern = document.getElementById("selectWallPattern");
  if (selPattern) {
    selPattern.value = cfg.wall_pattern || "solid";
    document.getElementById("valWallPattern").textContent = selPattern.options[selPattern.selectedIndex].text;
    document.getElementById("patternOptions").style.display = cfg.wall_pattern && cfg.wall_pattern !== "solid" ? "flex" : "none";
  }
  setVal("inputHoleSize", "valHoleSize", cfg.pattern_hole_size || 3.0, " mm");
  setVal("inputSpacing", "valSpacing", cfg.pattern_spacing || 8.0, " mm");
  const selWalls = document.getElementById("selectPatternWalls");
  if (selWalls) selWalls.value = cfg.pattern_walls || "all";

  // Finger pull
  const checkFP = document.getElementById("checkFingerPull");
  checkFP.checked = !!cfg.finger_pull;
  document.getElementById("fingerPullOptions").style.display = cfg.finger_pull ? "flex" : "none";
  setVal("inputFingerPullW", "valFingerPullW", cfg.finger_pull_width || 32, " mm");
  setVal("inputFingerPullD", "valFingerPullD", cfg.finger_pull_depth || 12, " mm");

  // Label holder
  const checkLH = document.getElementById("checkLabelHolder");
  checkLH.checked = !!cfg.label_holder;
  document.getElementById("labelHolderOptions").style.display = cfg.label_holder ? "flex" : "none";
  setVal("inputLabelW", "valLabelW", cfg.label_width || 60, " mm");

  document.getElementById("checkStackable").checked = !!cfg.stackable;

  checkPrinterBedFootprint();
}

function loadPresets() {
  try {
    const presets = window.DRAWER_PRESETS || [];
    const select = document.getElementById("presetSelect");
    select.innerHTML = '<option value="">-- Escolha um modelo --</option>';

    presets.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      select.appendChild(opt);
    });

    select.addEventListener("change", (e) => {
      const found = presets.find(p => p.id === e.target.value);
      if (found) {
        state.config = JSON.parse(JSON.stringify(found.config));
        syncControlsFromConfig();
        pushHistory();
        renderAll();
      }
    });
  } catch (e) {
    console.error("Erro ao carregar presets:", e);
  }
}

// Export Handlers (100% Client-Side via Manifold3D WASM)
async function exportSTL() {
  const btn = document.getElementById("btnExportSTL");
  const loader = document.getElementById("meshLoader");
  const originalText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = "Gerando STL...";
  loader.style.display = "flex";

  try {
    const { blob, stats, filename } = await cadExportSTL(state.config);
    updateStatsUI(stats);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    alert("Erro ao exportar STL: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
    loader.style.display = "none";
  }
}

async function export3MF() {
  const btn = document.getElementById("btnExport3MF");
  const loader = document.getElementById("meshLoader");
  const originalText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = "...";
  loader.style.display = "flex";

  try {
    const { blob, stats, filename } = await cadExport3MF(state.config);
    updateStatsUI(stats);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    alert("Erro ao exportar 3MF: " + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
    loader.style.display = "none";
  }
}

function saveProjectJson() {
  const jsonStr = JSON.stringify(state.config, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `drawer_editor_${state.config.width}x${state.config.depth}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function loadProjectJson(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const cfg = JSON.parse(evt.target.result);
      state.config = cfg;
      syncControlsFromConfig();
      pushHistory();
      renderAll();
    } catch (err) {
      alert("Arquivo JSON inválido.");
    }
  };
  reader.readAsText(file);
}

function renderAll(update3D = true) {
  draw2D();
  updateCellsListUI();
  updateSelectedCellDimInputs();
  if (update3D) {
    update3DMeshDebounced();
  }
}

// Initialization on DOM Ready
window.addEventListener("DOMContentLoaded", () => {
  if (window.innerWidth <= 768) {
    state.activeTab = "2d";
    const container = document.getElementById("viewsContainer");
    if (container) container.className = "views-container tab-2d";
    document.querySelectorAll(".view-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === "2d");
    });
  }

  init2DCanvas();
  try {
    initThree();
  } catch (err) {
    console.warn("WebGL init warning:", err);
  }
  bindInputs();
  pushHistory();
  renderAll();
  initCadEngine().catch(err => console.warn("Manifold WASM init warning:", err));
});
