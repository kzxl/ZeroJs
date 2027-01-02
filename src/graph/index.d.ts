export type NodeId = string | number;
export interface InputEdge { from: NodeId; to: NodeId; weight?: number; data?: unknown }
export interface GraphEdge { toIndex: number; to: NodeId; weight: number; data: unknown }
export interface Graph { nodeIds: NodeId[]; idToIndex: Map<NodeId, number>; adj: GraphEdge[][]; directed: boolean }
export function createGraph(edges: Iterable<InputEdge>, options?: { directed?: boolean }): Graph;
export interface PathResult { found: boolean; path: NodeId[]; cost: number; edges: GraphEdge[] }
export interface PathScratch {
  costs: Float64Array;
  prev: Int32Array;
  via: GraphEdge[];
  heapIdx: Int32Array;
  heapCost: Float64Array;
  heapScore: Float64Array;
}
export function createPathScratch(graph: Graph): PathScratch;
export function shortestPath(graph: Graph, fromId: NodeId, toId: NodeId, options?: { edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean; edgeCost?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => number; scratch?: PathScratch }): PathResult;
export interface BfsResult { visited: { id: NodeId; depth: number; parent: NodeId | null }[]; truncated: boolean }
export function bfsBounded(graph: Graph, startId: NodeId, maxDepth?: number, options?: { maxNodes?: number; edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean }): BfsResult;
export function hasCycle(graph: Graph): boolean;
export function aStar(graph: Graph, fromId: NodeId, toId: NodeId, heuristic?: (nodeId: NodeId, toId: NodeId) => number, options?: { edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean; edgeCost?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => number; scratch?: PathScratch }): PathResult;
export type TopologicalResult = { ok: true; order: NodeId[]; cycleNodes: [] } | { ok: false; order: []; cycleNodes: NodeId[] };
export function topologicalSort(graph: Graph): TopologicalResult;
export function connectedComponents(graph: Graph): NodeId[][];
