/**
 * #127 developer-only route/layer plan. A geometric connection NEVER proves
 * that a human or a real Matter sled can traverse a hazard. No game state.
 * Current TerrainGenerator exposes exactly one ground route. Multi-route
 * examples below are explicit fixtures, not claims that branches already ship.
 */
const MAX_NODES=512;
const TOKEN=/^[a-zA-Z0-9._:-]{1,64}$/;
const LIMIT_X=1e9;
const same=(a,b)=>Math.abs(a-b)<1e-6;
const fail=message=>{throw new TypeError('ISSUE127_ROUTE_'+message);};

export function makeRouteLayerGraph({nodes,edges,startId}={}){
 if(!Array.isArray(nodes)||!nodes.length||nodes.length>MAX_NODES||
  !Array.isArray(edges)||edges.length>MAX_NODES*4||!TOKEN.test(startId))
  fail('SHAPE');
 const map=new Map();
 for(const n of nodes){
  if(!n||!TOKEN.test(n.id)||!TOKEN.test(n.layer)||
   !Number.isSafeInteger(n.chunkIndex)||n.chunkIndex<0||n.chunkIndex>4096||
   !Number.isFinite(n.startX)||!Number.isFinite(n.endX)||
   n.startX<0||n.endX>LIMIT_X||n.endX<=n.startX||map.has(n.id))fail('NODE');
  map.set(n.id,{id:n.id,layer:n.layer,chunkIndex:n.chunkIndex,
   startX:n.startX,endX:n.endX});
 }
 if(!map.has(startId))fail('START');
 const out=new Map([...map.keys()].map(k=>[k,[]])),edgeKeys=new Set();
 for(const edge of edges){
  if(!edge||!map.has(edge.from)||!map.has(edge.to)||
   edge.from===edge.to||!same(map.get(edge.from).endX,map.get(edge.to).startX))
   fail('EDGE');
  const key=edge.from+'>'+edge.to;
  if(edgeKeys.has(key))fail('DUPLICATE_EDGE');
  edgeKeys.add(key);out.get(edge.from).push(edge.to);
 }
 const seen=new Set(),active=new Set();
 function walk(id){
  if(active.has(id))fail('CYCLE');
  if(seen.has(id))return;
  active.add(id);
  for(const next of out.get(id))walk(next);
  active.delete(id);seen.add(id);
 }
 for(const id of map.keys())walk(id);
 // Edges may fork and rejoin, but disconnected layers are not silently
 // reachable merely because their X intervals overlap.
 const connected=new Set();
 function reach(id){
  if(connected.has(id))return;
  connected.add(id);
  for(const next of out.get(id))reach(next);
 }
 reach(startId);
 const graph=Object.freeze({
  version:1,kind:'issue127-route-layer-plan',
  claimsPhysicalReachability:false,
  startId, nodes:Object.freeze([...map.values()].map(n=>Object.freeze(n))),
  edges:Object.freeze([...edgeKeys].map(k=>{
   const [from,to]=k.split('>');return Object.freeze({from,to});
  })),
  connectedNodeIds:Object.freeze([...connected].sort()),
 });
 return graph;
}

export function evaluateRouteHazard(graph,{worldX,layer}={}){
 if(graph?.version!==1||graph.kind!=='issue127-route-layer-plan'||
  graph.claimsPhysicalReachability!==false||
  !Number.isFinite(worldX)||worldX<0||worldX>LIMIT_X||!TOKEN.test(layer))
  fail('QUERY');
 const containing=graph.nodes.filter(n=>n.layer===layer&&
  n.startX<=worldX&&worldX<n.endX);
 if(!containing.length)return {status:'unmodeled-route',physicalReachable:null,
  nodes:[]};
 const connected=new Set(graph.connectedNodeIds);
 const matches=containing.filter(n=>connected.has(n.id)).map(n=>n.id).sort();
 return {status:matches.length?'geometry-connected-only':'geometry-disconnected',
  physicalReachable:null,nodes:matches};
}

export function graphFromGeneratedTerrain(terrain,{fromChunk=0,chunkCount=4}={}){
 if(!terrain||!Number.isSafeInteger(fromChunk)||fromChunk!==0||
  !Number.isSafeInteger(chunkCount)||chunkCount<1||chunkCount>MAX_NODES)
  fail('GENERATOR_WINDOW');
 const nodes=[],edges=[];
 for(let i=0;i<chunkCount;i++){
  const chunk=terrain.getChunk(i);
  if(!chunk||chunk.index!==i)fail('GENERATOR_CHUNK');
  nodes.push({id:'ground:'+i,layer:'ground',chunkIndex:i,
   startX:chunk.startX,endX:chunk.endX});
  if(i)edges.push({from:'ground:'+(i-1),to:'ground:'+i});
 }
 return makeRouteLayerGraph({nodes,edges,startId:'ground:0'});
}
