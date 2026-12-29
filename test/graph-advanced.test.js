import test from 'node:test';
import assert from 'node:assert/strict';
import { createGraph, createPathScratch, shortestPath, aStar, topologicalSort, connectedComponents } from '../src/graph/index.js';
test('A* path, filters and negative costs',()=>{const g=createGraph([{from:'a',to:'b',weight:2},{from:'b',to:'c',weight:2},{from:'a',to:'c',weight:9}],{directed:true});assert.deepEqual(aStar(g,'a','c',()=>0).path,['a','b','c']);assert.equal(aStar(g,'a','c',()=>0,{edgeFilter:e=>e.to!=='b'}).cost,9);assert.throws(()=>aStar(g,'a','c',()=>0,{edgeCost:()=>-1}),RangeError);});
test('topological sort is deterministic and reports cycles',()=>{const g=createGraph([{from:1,to:3},{from:2,to:3}],{directed:true});assert.deepEqual(topologicalSort(g),{ok:true,order:[1,2,3],cycleNodes:[]});const c=createGraph([{from:'a',to:'b'},{from:'b',to:'a'}],{directed:true});assert.equal(topologicalSort(c).ok,false);assert.throws(()=>topologicalSort(createGraph([])),RangeError);});
test('connected components include isolated nodes represented by graph edges',()=>{const g=createGraph([{from:3,to:4},{from:1,to:2}],{directed:false});assert.deepEqual(connectedComponents(g),[[1,2],[3,4]]);});
test('createPathScratch reuses typed buffers cleanly across shortestPath and aStar', () => {
  const g = createGraph([
    { from: 'a', to: 'b', weight: 1 },
    { from: 'b', to: 'c', weight: 2 },
    { from: 'c', to: 'd', weight: 3 },
    { from: 'a', to: 'd', weight: 10 },
    { from: 'x', to: 'y', weight: 4 },
  ], { directed: true });
  const scratch = createPathScratch(g);
  assert.deepEqual(shortestPath(g, 'a', 'd', { scratch }).path, shortestPath(g, 'a', 'd').path);
  assert.equal(shortestPath(g, 'a', 'd', { scratch, edgeFilter: (e) => e.to !== 'b' }).cost, 10);
  assert.equal(shortestPath(g, 'a', 'y', { scratch }).found, false);
  assert.deepEqual(aStar(g, 'a', 'd', () => 0, { scratch }).path, ['a', 'b', 'c', 'd']);
  assert.equal(aStar(g, 'x', 'a', () => 0, { scratch }).found, false);
});
