// A cell's ID is its index. Coordinates start at the top left of the flat net.
const directions = [
  { name: "N", dx: 0, dy: -1 },
  { name: "E", dx: 1, dy: 0 },
  { name: "S", dx: 0, dy: 1 },
  { name: "W", dx: -1, dy: 0 },
];
const faceNames = new Map([
  ["1,0,0", "Right"], ["-1,0,0", "Left"],
  ["0,1,0", "Bottom"], ["0,-1,0", "Top"],
  ["0,0,1", "Front"], ["0,0,-1", "Back"],
]);

export const PRESETS = {
  cross: [[1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2]],
  overlap: [[1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [3, 0]],
  staircase: [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]],
};

function coordinates(cell) {
  return Array.isArray(cell) ? [cell[0], cell[1]] : [cell?.x, cell?.y];
}
const key = (x, y) => x + "," + y;
const blend = (a, ka, b, kb) => a.map((v, i) => ka * v + kb * b[i]);
const add = (a, b) => a.map((v, i) => v + b[i]);
const stablePositions = cells => cells.map(coordinates);

function planarGraph(points) {
  const byPosition = new Map(points.map(([x, y], id) => [key(x, y), id]));
  const neighbors = points.map(([x, y]) => directions.flatMap(({name, dx, dy}) => {
    const id = byPosition.get(key(x + dx, y + dy));
    return id === undefined ? [] : [{id, direction: name}];
  }));
  return {byPosition, neighbors};
}

function treeFrom(neighbors) {
  const order = [0], seen = new Set(order), hinges = [];
  for (let i = 0; i < order.length; i++) {
    const parentId = order[i];
    for (const {id, direction} of neighbors[parentId]) {
      if (seen.has(id)) continue;
      seen.add(id);
      order.push(id);
      hinges.push({parentId, childId: id, direction});
    }
  }
  return {order, hinges};
}

function orientChild(parent, direction, cos, sin) {
  const across = direction === "E" || direction === "W";
  const sign = direction === "E" || direction === "S" ? 1 : -1;
  const oldAxis = across ? parent.u : parent.v;
  const axis = blend(oldAxis, cos, parent.normal, -sign * sin);
  const normal = blend(parent.normal, cos, oldAxis, sign * sin);
  // Two half-widths meet at the shared edge, which stays attached throughout.
  const center = add(parent.center, blend(oldAxis, sign / 2, axis, sign / 2));
  return {center, normal, u: across ? axis : parent.u, v: across ? parent.v : axis};
}

function cornersOf({center, u, v}) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
    add(center, blend(u, i / 2, v, j / 2)));
}

function rootFrame(x = 0, y = 0) {
  return {center: [x, y, 0], u: [1, 0, 0], v: [0, 1, 0], normal: [0, 0, 1]};
}

function makePose(faces, hinges, progress) {
  if (!faces.length) return [];
  const t = Math.max(0, Math.min(1, Number(progress) || 0));
  const cos = t === 1 ? 0 : Math.cos(t * Math.PI / 2);
  const sin = t === 1 ? 1 : Math.sin(t * Math.PI / 2);
  const root = faces[0];
  const pose = faces.map(face => ({
    ...face, ...rootFrame(face.x - root.x, face.y - root.y),
  }));
  for (const {parentId, childId, direction} of hinges) {
    Object.assign(pose[childId], orientChild(pose[parentId], direction, cos, sin));
  }
  for (const face of pose) face.corners = cornersOf(face);
  return pose;
}

// Interpolated rigid squares. The first cell lies in z=0. At a full fold the
// cube center is (0,0,-0.5). Disconnected cells remain flat for visualization.
export function foldPose(cellsOrEvaluation, progress) {
  const result = Array.isArray(cellsOrEvaluation) ? evaluateNet(cellsOrEvaluation) : cellsOrEvaluation;
  return makePose(result.faces, result.hinges, progress);
}

export function evaluateNet(cells) {
  const result = {
    valid: false, connected: false, reason: "count", rootId: null,
    faces: [], hinges: [], conflicts: [], conflictIds: [], cycleEdges: [],
  };
  if (!Array.isArray(cells) || cells.length !== 6) return result;
  const points = stablePositions(cells);
  if (!points.every(point => point.every(Number.isSafeInteger))) {
    return {...result, reason: "invalid-cell"};
  }
  const {byPosition, neighbors} = planarGraph(points);
  if (byPosition.size !== cells.length) return {...result, reason: "duplicate-cell"};
  const {order, hinges} = treeFrom(neighbors);
  const faces = points.map(([x, y], id) => ({
    id, x, y, parentId: null, direction: null, depth: null, faceName: null,
    center: null, normal: null, u: null, v: null, corners: null,
  }));
  faces[0].depth = 0;
  for (const {parentId, childId, direction} of hinges) {
    Object.assign(faces[childId], {parentId, direction, depth: faces[parentId].depth + 1});
  }
  const folded = makePose(faces, hinges, 1);
  const occupied = new Map();
  for (const id of order) {
    const face = folded[id];
    face.faceName = faceNames.get(face.normal.join(","));
    faces[id] = face;
    if (!occupied.has(face.faceName)) occupied.set(face.faceName, []);
    occupied.get(face.faceName).push(id);
  }
  const conflicts = [...occupied].filter(([, ids]) => ids.length > 1)
    .map(([faceName, ids]) => ({faceName, ids: ids.sort((a, b) => a - b)}));
  const cycleEdges = [];
  for (const id of order) {
    for (const {id: other} of neighbors[id]) {
      if (id < other && faces[id].parentId !== other && faces[other].parentId !== id) {
        cycleEdges.push([id, other]);
      }
    }
  }
  const connected = order.length === cells.length;
  let reason = "valid";
  if (!connected) reason = "disconnected";
  else if (cycleEdges.length) reason = "cycle";
  else if (conflicts.length) reason = "overlap";
  return {
    valid: reason === "valid", connected, reason, rootId: 0, faces, hinges, conflicts, cycleEdges,
    conflictIds: conflicts.flatMap(group => group.ids).sort((a, b) => a - b),
  };
}

// Only final connectivity matters: an articulation tile may move if its new
// position reconnects all six cells. ID and order are preserved by every move.
export function legalMoves(cells, id) {
  if (!Number.isInteger(id) || id < 0 || id >= cells.length || cells.length !== 6) return [];
  const points = stablePositions(cells);
  if (!points.every(point => point.every(Number.isSafeInteger))) return [];
  const occupied = new Set(points.map(([x, y]) => key(x, y)));
  if (occupied.size !== points.length) return [];
  const targets = new Map();
  for (const [index, [x, y]] of points.entries()) {
    if (index === id) continue;
    for (const {dx, dy} of directions) {
      const nx = x + dx, ny = y + dy, pos = key(nx, ny);
      if (!occupied.has(pos)) targets.set(pos, [nx, ny]);
    }
  }
  return [...targets.values()].filter(to => {
    const moved = points.with(id, to);
    return treeFrom(planarGraph(moved).neighbors).order.length === moved.length;
  }).sort(([ax, ay], [bx, by]) => ay - by || ax - bx);
}

export function findOneCellRepairs(cells) {
  const points = stablePositions(cells), repairs = [];
  if (evaluateNet(points).valid) return repairs;
  for (let id = 0; id < points.length; id++) {
    for (const to of legalMoves(points, id)) {
      const moved = points.with(id, to);
      if (evaluateNet(moved).valid) repairs.push({id, from: points[id], to, cells: moved});
    }
  }
  return repairs;
}

// Free polyominoes treat translations, quarter turns, and reflections as the
// same shape. Grow distinct shapes one neighboring cell at a time.
function canonicalShape(points) {
  let best = null;
  for (const swap of [false, true]) {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const oriented = points.map(([x, y]) => [sx * (swap ? y : x), sy * (swap ? x : y)]);
        const minX = Math.min(...oriented.map(p => p[0]));
        const minY = Math.min(...oriented.map(p => p[1]));
        const normalized = oriented.map(([x, y]) => [x - minX, y - minY])
          .sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
        const label = normalized.map(p => p.join(",")).join(";");
        if (!best || label < best.label) best = {label, normalized};
      }
    }
  }
  return best;
}

export function enumerateFreeHexominoes() {
  let shapes = [[[0, 0]]];
  for (let size = 2; size <= 6; size++) {
    const next = new Map();
    for (const shape of shapes) {
      const occupied = new Set(shape.map(([x, y]) => key(x, y)));
      for (const [x, y] of shape) {
        for (const {dx, dy} of directions) {
          if (occupied.has(key(x + dx, y + dy))) continue;
          const {label, normalized} = canonicalShape([...shape, [x + dx, y + dy]]);
          next.set(label, normalized);
        }
      }
    }
    shapes = [...next.values()];
  }
  return shapes;
}
