import test from 'node:test';
import assert from 'node:assert/strict';
import { createGraph, aStar, topologicalSort, connectedComponents } from '../src/graph/index.js';
test('A* path, filters and negative costs',()=>{const g=createGraph([{from:'a',to:'b',weight:2},{from:'b',to:'c',weight:2},{from:'a',to:'c',weight:9}],{directed:true});assert.deepEqual(aStar(g,'a','c',()=>0).path,['a','b','c']);assert.equal(aStar(g,'a','c',()=>0,{edgeFilter:e=>e.to!=='b'}).cost,9);assert.throws(()=>aStar(g,'a','c',()=>0,{edgeCost:()=>-1}),RangeError);});
test('topological sort is deterministic and reports cycles',()=>{const g=createGraph([{from:1,to:3},{from:2,to:3}],{directed:true});assert.deepEqual(topologicalSort(g),{ok:true,order:[1,2,3],cycleNodes:[]});const c=createGraph([{from:'a',to:'b'},{from:'b',to:'a'}],{directed:true});assert.equal(topologicalSort(c).ok,false);assert.throws(()=>topologicalSort(createGraph([])),RangeError);});
test('connected components include isolated nodes represented by graph edges',()=>{const g=createGraph([{from:3,to:4},{from:1,to:2}],{directed:false});assert.deepEqual(connectedComponents(g),[[1,2],[3,4]]);});
