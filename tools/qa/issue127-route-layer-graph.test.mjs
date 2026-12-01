import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRouteLayerGraph,evaluateRouteHazard,graphFromGeneratedTerrain}
 from './issue127-route-layer-graph.mjs';
const node=(id,layer,startX,endX,chunkIndex=0)=>
 ({id,layer,startX,endX,chunkIndex});
const fork=()=>makeRouteLayerGraph({
 nodes:[node('start','ground',0,100),node('upper','upper',100,200),
  node('lower','lower',100,200),node('join','ground',200,300),
  node('hidden','upper',300,400)],
 edges:[{from:'start',to:'upper'},{from:'start',to:'lower'},
  {from:'upper',to:'join'},{from:'lower',to:'join'}],startId:'start',
});
test('forks and explicit joins preserve independent upper/lower route plans',()=>{
 const g=fork();
 assert.deepEqual(g.connectedNodeIds,['join','lower','start','upper']);
 assert.deepEqual(evaluateRouteHazard(g,{worldX:150,layer:'upper'}),
  {status:'geometry-connected-only',physicalReachable:null,nodes:['upper']});
 assert.deepEqual(evaluateRouteHazard(g,{worldX:150,layer:'lower'}),
  {status:'geometry-connected-only',physicalReachable:null,nodes:['lower']});
 assert.deepEqual(evaluateRouteHazard(g,{worldX:250,layer:'ground'}),
  {status:'geometry-connected-only',physicalReachable:null,nodes:['join']});
 assert.deepEqual(evaluateRouteHazard(g,{worldX:350,layer:'upper'}),
  {status:'geometry-disconnected',physicalReachable:null,nodes:[]});
 assert.deepEqual(evaluateRouteHazard(g,{worldX:150,layer:'ground'}),
  {status:'unmodeled-route',physicalReachable:null,nodes:[]});
 assert.equal(g.claimsPhysicalReachability,false);
});
test('corrupted, impossible or crossing links never silently connect paths',()=>{
 const original={
  nodes:[node('a','ground',0,100),node('b','ground',100,200)],
  edges:[{from:'a',to:'b'}],startId:'a'};
 assert.throws(()=>makeRouteLayerGraph({...original,edges:[{from:'b',to:'a'}]}),/ROUTE_EDGE/);
 assert.throws(()=>makeRouteLayerGraph({...original,edges:[...original.edges,...original.edges]}),/DUPLICATE/);
 assert.throws(()=>makeRouteLayerGraph({...original,nodes:[...original.nodes,node('a','upper',200,300)]}),/NODE/);
 assert.throws(()=>makeRouteLayerGraph({...original,nodes:[node('a','ground',0,NaN),original.nodes[1]]}),/NODE/);
 assert.throws(()=>makeRouteLayerGraph({...original,nodes:[node('a','ground',0,0),original.nodes[1]]}),/NODE/);
 assert.throws(()=>makeRouteLayerGraph({...original,startId:'missing'}),/START/);
 assert.throws(()=>evaluateRouteHazard(fork(),{worldX:NaN,layer:'ground'}),/QUERY/);
 const disconnected=makeRouteLayerGraph({...original,edges:[]});
 assert.equal(evaluateRouteHazard(disconnected,{worldX:150,layer:'ground'}).status,'geometry-disconnected');
});
test('the real generator emits a single explicitly linked ground route; no fantasy branches',async()=>{
 const {TerrainGenerator}=await import('../../src/systems/TerrainGenerator.js');
 const {readFileSync,readdirSync}=await import('node:fs');
 const {join}=await import('node:path');
 const root=new URL('../../src/data/',import.meta.url);
 const read=group=>readdirSync(new URL(group+'/',root)).filter(f=>f.endsWith('.json'))
  .sort().map(f=>JSON.parse(readFileSync(new URL(group+'/'+f,root),'utf8')));
 const content={biomes:read('biomes'),chunks:read('chunks'),hazards:read('hazards'),
  powerups:read('powerups'),terrainMods:read('terrainMods')};
 const byId=rows=>Object.fromEntries(rows.map(row=>[row.id,row]));
 const terrain=new TerrainGenerator({seed:'fair1153',biomeMask:16,chunkDefs:content.chunks,
  hazardDefs:byId(content.hazards),powerupDefs:byId(content.powerups),
  modDefs:byId(content.terrainMods),biomeDefs:content.biomes});
 const graph=graphFromGeneratedTerrain(terrain,{chunkCount:5});
 const target=terrain.getChunk(3).hazards.find(h=>h.defId==='packetSpike'&&h.x===6327);
 assert(target,'test requires original source-bound real generated hazard');
 assert.equal(graph.nodes.length,5);
 assert.equal(graph.edges.length,4);
 assert.equal(graph.nodes[3].layer,'ground');
 assert.equal(evaluateRouteHazard(graph,{worldX:target.x,layer:'ground'}).status,
  'geometry-connected-only');
 assert.equal(evaluateRouteHazard(graph,{worldX:target.x,layer:'upper'}).status,
  'unmodeled-route');
});
