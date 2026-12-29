// @ts-check

/** @typedef {string | number} NodeId */
/** @typedef {{ from: NodeId, to: NodeId, weight?: number, data?: unknown }} InputEdge */
/** @typedef {{ toIndex: number, to: NodeId, weight: number, data: unknown }} GraphEdge */

const compareIds = (a, b) => typeof a === 'number' && typeof b === 'number'
  ? a - b
  : String(a).localeCompare(String(b));

/** @param {Iterable<InputEdge>} edges @param {{ directed?: boolean }} [options] */
export function createGraph(edges, options = { directed: false }) {
  const directed = options.directed ?? false;
  const ids = new Set();
  const source = [];
  for (const edge of edges) {
    ids.add(edge.from); ids.add(edge.to);
    source.push({ from: edge.from, to: edge.to, weight: edge.weight ?? 1, data: edge.data });
    if (!directed && edge.from !== edge.to) source.push({ from: edge.to, to: edge.from, weight: edge.weight ?? 1, data: edge.data });
  }
  const nodeIds = [...ids].sort(compareIds);
  const idToIndex = new Map(nodeIds.map((id, i) => [id, i]));
  const adj = nodeIds.map(() => /** @type {GraphEdge[]} */ ([]));
  for (const edge of source) adj[idToIndex.get(edge.from)].push({ toIndex: idToIndex.get(edge.to), to: edge.to, weight: edge.weight, data: edge.data });
  for (const list of adj) list.sort((a, b) => a.toIndex - b.toIndex || a.weight - b.weight);
  return { nodeIds, idToIndex, adj, directed };
}

class MinHeap {
  /** @type {{ index: number, cost: number }[]} */ items = [];
  push(index, cost) {
    const a = this.items; let i = a.length; a.push({ index, cost });
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].cost < cost || (a[p].cost === cost && a[p].index <= index)) break; a[i] = a[p]; i = p; }
    a[i] = { index, cost };
  }
  pop() {
    const a = this.items; if (!a.length) return undefined;
    const first = a[0]; const last = a.pop();
    if (a.length && last) { let i = 0; while (true) { let c = i * 2 + 1; if (c >= a.length) break; if (c + 1 < a.length && (a[c + 1].cost < a[c].cost || (a[c + 1].cost === a[c].cost && a[c + 1].index < a[c].index))) c++; if (a[c].cost > last.cost || (a[c].cost === last.cost && a[c].index >= last.index)) break; a[i] = a[c]; i = c; } a[i] = last; }
    return first;
  }
}

/** @param {ReturnType<typeof createGraph>} graph @param {NodeId} fromId @param {NodeId} toId @param {{ edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean, edgeCost?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => number }} [options] */
export function shortestPath(graph, fromId, toId, options = {}) {
  const start = graph.idToIndex.get(fromId); const goal = graph.idToIndex.get(toId);
  if (start === undefined || goal === undefined) return { found: false, path: [], cost: Infinity, edges: [] };
  if (fromId === toId) return { found: true, path: [fromId], cost: 0, edges: [] };
  const costs = Array(graph.nodeIds.length).fill(Infinity); const previous = Array(graph.nodeIds.length).fill(-1); const via = Array(graph.nodeIds.length);
  const heap = new MinHeap(); costs[start] = 0; heap.push(start, 0);
  while (heap.items.length) {
    const item = heap.pop(); if (!item || item.cost !== costs[item.index]) continue;
    if (item.index === goal) break;
    const from = graph.nodeIds[item.index];
    for (const edge of graph.adj[item.index]) {
      if (options.edgeFilter && !options.edgeFilter(edge, from, edge.to)) continue;
      if (edge.weight < 0) throw new RangeError('Dijkstra does not support negative edge weights');
      const cost = options.edgeCost ? options.edgeCost(edge, from, edge.to) : edge.weight;
      if (cost < 0 && Number.isFinite(cost)) throw new RangeError('Dijkstra does not support negative edge costs');
      if (!Number.isFinite(cost)) continue;
      const next = item.cost + cost;
      if (next < costs[edge.toIndex]) { costs[edge.toIndex] = next; previous[edge.toIndex] = item.index; via[edge.toIndex] = edge; heap.push(edge.toIndex, next); }
    }
  }
  if (!Number.isFinite(costs[goal])) return { found: false, path: [], cost: Infinity, edges: [] };
  const path = []; const edges = []; let at = goal;
  while (at !== -1) { path.push(graph.nodeIds[at]); if (previous[at] !== -1) edges.push(via[at]); at = previous[at]; }
  path.reverse(); edges.reverse();
  return { found: true, path, cost: costs[goal], edges };
}

/** @param {ReturnType<typeof createGraph>} graph @param {NodeId} startId @param {number} [maxDepth] @param {{ maxNodes?: number, edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean }} [options] */
export function bfsBounded(graph, startId, maxDepth = Infinity, options = {}) {
  const start = graph.idToIndex.get(startId); if (start === undefined) return { visited: [], truncated: false };
  const limit = options.maxNodes ?? Infinity; const visited = [{ id: startId, depth: 0, parent: null }]; const seen = new Set([start]); const queue = [start]; const depths = [0]; let head = 0; let truncated = false;
  while (head < queue.length) {
    const index = queue[head++]; const depth = depths[index];
    for (const edge of graph.adj[index]) {
      if (options.edgeFilter && !options.edgeFilter(edge, graph.nodeIds[index], edge.to)) continue;
      if (seen.has(edge.toIndex)) continue;
      if (depth >= maxDepth) { truncated = true; continue; }
      if (visited.length >= limit) { truncated = true; continue; }
      seen.add(edge.toIndex); visited.push({ id: edge.to, depth: depth + 1, parent: graph.nodeIds[index] }); queue.push(edge.toIndex); depths[edge.toIndex] = depth + 1;
    }
  }
  return { visited, truncated };
}

/** @param {ReturnType<typeof createGraph>} graph */
export function hasCycle(graph) {
  const n = graph.nodeIds.length;
  if (graph.directed) {
    const color = new Uint8Array(n);
    for (let root = 0; root < n; root++) { if (color[root]) continue; color[root] = 1; const stack = [{ index: root, next: 0 }];
      while (stack.length) { const top = stack[stack.length - 1]; const list = graph.adj[top.index]; if (top.next >= list.length) { color[top.index] = 2; stack.pop(); continue; } const to = list[top.next++].toIndex; if (color[to] === 1) return true; if (color[to] === 0) { color[to] = 1; stack.push({ index: to, next: 0 }); } }
    }
    return false;
  }
  const seen = new Uint8Array(n);
  for (let root = 0; root < n; root++) { if (seen[root]) continue; seen[root] = 1; const stack = [{ index: root, parent: -1, parentSkipped: false, next: 0 }];
    while (stack.length) { const top = stack[stack.length - 1]; const list = graph.adj[top.index]; if (top.next >= list.length) { stack.pop(); continue; } const to = list[top.next++].toIndex; if (to === top.index) return true; if (!seen[to]) { seen[to] = 1; stack.push({ index: to, parent: top.index, parentSkipped: false, next: 0 }); } else if (to === top.parent && !top.parentSkipped) top.parentSkipped = true; else return true; }
  }
  return false;
}
