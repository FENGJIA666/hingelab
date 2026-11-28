import {test} from "node:test";
import assert from "node:assert/strict";
import {evaluateNet, enumerateFreeHexominoes, findOneCellRepairs, foldPose, legalMoves, PRESETS} from "../engine.js";

const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-10);
const edgeIndices = {N: [0,1,3,2], E: [1,2,0,3], S: [3,2,0,1], W: [0,3,1,2]};

test("the two teaching examples close, and the overlap identifies both colliding tiles", () => {
  for (const cells of [PRESETS.cross, PRESETS.staircase]) {
    const result = evaluateNet(cells);
    assert.equal(result.valid, true);
    assert.equal(result.hinges.length, 5);
    assert.equal(new Set(result.faces.map(f => f.faceName)).size, 6);
    for (const face of result.faces) {
      const surfaceCenter = face.normal.map((n, i) => n / 2 + (i === 2 ? -0.5 : 0));
      assert.ok(near(face.center, surfaceCenter));
    }
  }
  assert.deepEqual(evaluateNet(PRESETS.overlap).conflicts, [{faceName: "Front", ids: [0, 5]}]);
  const [a, , , , , f] = foldPose(PRESETS.overlap, 1);
  assert.ok(near(a.center, f.center));
});

test("repairs preserve IDs, leave the starting puzzle intact and reconnect articulation moves", () => {
  const initial = structuredClone(PRESETS.overlap);
  const repairs = findOneCellRepairs(initial);
  assert.equal(repairs.length, 8);
  assert.ok(repairs.some(({id, to}) => id === 5 && String(to) === "1,2"));
  for (const {id, from, to, cells} of repairs) {
    assert.ok(evaluateNet(cells).valid);
    assert.deepEqual(from, initial[id]);
    assert.deepEqual(cells[id], to);
    assert.ok(cells.every((point, i) => i === id || String(point) === String(initial[i])));
  }
  assert.deepEqual(initial, PRESETS.overlap);
  assert.deepEqual(findOneCellRepairs(PRESETS.cross), []);
  const elbow = [[0,0],[1,0],[1,1],[2,1],[3,1],[4,1]];
  assert.ok(legalMoves(elbow, 1).some(to => String(to) === "0,1"));
  assert.ok(!legalMoves(elbow, 1).some(to => String(to) === "5,1"));
});

test("input validation, disconnected islands and cyclic sheets are distinct", () => {
  assert.equal(evaluateNet([]).reason, "count");
  assert.equal(evaluateNet(PRESETS.cross.with(1, [0.1, -1])).reason, "invalid-cell");
  assert.equal(evaluateNet(PRESETS.cross.with(1, PRESETS.cross[0])).reason, "duplicate-cell");
  const island = evaluateNet(PRESETS.cross.with(5, [8, 9]));
  assert.equal(island.reason, "disconnected");
  assert.equal(island.faces[5].normal, null);
  assert.ok(near(foldPose(island, 0.7)[5].center, [7,9,0]));
  const block = evaluateNet([[0,0],[1,0],[2,0],[0,1],[1,1],[2,1]]);
  assert.equal(block.reason, "cycle");
  assert.equal(block.cycleEdges.length, 2);
  assert.equal(evaluateNet(PRESETS.cross.map(([x, y], id) => ({id, x, y}))).valid, true);
});

test("all 35 movements keep each square rigid and each displayed hinge attached", () => {
  for (const shape of enumerateFreeHexominoes()) {
    const result = evaluateNet(shape);
    for (const progress of [0, .25, .5, .75, 1]) {
      const faces = foldPose(result, progress);
      for (const {parentId, childId, direction} of result.hinges) {
        const [p0,p1,c0,c1] = edgeIndices[direction];
        assert.ok(near(faces[parentId].corners[p0], faces[childId].corners[c0]));
        assert.ok(near(faces[parentId].corners[p1], faces[childId].corners[c1]));
      }
      for (const {u, v, center, x, y} of faces) {
        assert.ok(Math.abs(Math.hypot(...u) - 1) < 1e-10);
        assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-10);
        assert.ok(Math.abs(u.reduce((dot, a, i) => dot + a * v[i], 0)) < 1e-10);
        if (progress === 0) assert.ok(near(center, [x - shape[0][0], y - shape[0][1], 0]));
      }
    }
  }
});

// Independent oracle: start from a physical cube, cut all but five joining
// edges, and unfold its six actual squares. This reverses the app's algorithm.
const cubeFaces = [];
for (let axis = 0; axis < 3; axis++) {
  for (const level of [0, 1]) {
    const corners = [[0,0],[1,0],[1,1],[0,1]].map(([i, j]) => {
      const vertex = [];
      vertex[axis] = level;
      vertex[(axis + 1) % 3] = i;
      vertex[(axis + 2) % 3] = j;
      return vertex.join("");
    });
    cubeFaces.push(corners);
  }
}
const edgePairs = [];
for (let a = 0; a < 6; a++) {
  for (let b = a + 1; b < 6; b++) {
    const common = cubeFaces[a].filter(v => cubeFaces[b].includes(v));
    if (common.length === 2) edgePairs.push([a, b, common]);
  }
}

function unfoldTree(edges) {
  const planar = new Map([[0, new Map(cubeFaces[0].map((v,i) =>
    [v, [[0,0],[1,0],[1,1],[0,1]][i]]))]]);
  // Map iteration visits the new faces as their planar placements become known.
  for (const [face, position] of planar) {
    for (const [a, b, common] of edges) {
      const next = a === face ? b : b === face ? a : null;
      if (next === null || planar.has(next)) continue;
      const center = [0, 1].map(d => [...position.values()].reduce((sum, v) => sum + v[d] / 4, 0));
      const delta = [0,1].map(d => position.get(common[0])[d] + position.get(common[1])[d] - 2 * center[d]);
      const placed = new Map(common.map(v => [v, position.get(v)]));
      const corners = cubeFaces[next];
      for (const v of common) {
        const i = corners.indexOf(v);
        const outer = [corners[(i+1)%4], corners[(i+3)%4]].find(n => !common.includes(n));
        placed.set(outer, position.get(v).map((value,d) => value + delta[d]));
      }
      planar.set(next, placed);
    }
  }
  if (planar.size !== 6) return null;
  return [...planar.values()].map(position => [0,1].map(d => Math.min(...[...position.values()].map(v => v[d]))));
}

function freeKey(cells) {
  let current = cells, best = null;
  for (let rotation = 0; rotation < 4; rotation++) {
    for (const mirror of [1, -1]) {
      const x0 = Math.min(...current.map(([x]) => x * mirror));
      const y0 = Math.min(...current.map(([, y]) => y));
      const signature = current.map(([x, y]) => [x * mirror - x0, y - y0].join(",")).sort().join("/");
      if (best === null || signature < best) best = signature;
    }
    current = current.map(([x,y]) => [-y,x]);
  }
  return best;
}

test("35 free hexominoes, exactly the 11 nets obtained by independently unfolding the cube", () => {
  assert.equal(edgePairs.length, 12);
  const fromCube = new Set();
  let trees = 0;
  for (let mask = 0; mask < (1 << edgePairs.length); mask++) {
    const chosen = edgePairs.filter((_,i) => mask & (1 << i));
    if (chosen.length !== 5) continue;
    const unfolded = unfoldTree(chosen);
    if (!unfolded) continue;
    trees++;
    fromCube.add(freeKey(unfolded));
  }
  assert.equal(trees, 384);
  assert.equal(fromCube.size, 11);
  const shapes = enumerateFreeHexominoes();
  assert.equal(shapes.length, 35);
  assert.equal(new Set(shapes.map(freeKey)).size, 35);
  assert.deepEqual(new Set(shapes.filter(shape => evaluateNet(shape).valid).map(freeKey)), fromCube);
  for (const shape of shapes) {
    const transformed = shape.toReversed().map(([x,y]) => [9-y, 4-x]);
    assert.equal(evaluateNet(transformed).valid, fromCube.has(freeKey(shape)));
  }
});
