// Pure graph queries. All returned relations reference the unchanged course data.
export const relationName={prereq:'先修关系',related:'相关关系',contains:'章节包含'};
export const normalized=value=>String(value||'').toLowerCase().replace(/[\s，。？?！!、]/g,'');
export function createGraphIndex(graph){
  const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
  const edges=graph.edges.map((edge,i)=>({...edge,id:`edge-${i}`}));
  const hierarchy=graph.nodes.filter(n=>n.parent&&nodes.has(n.parent)).map(n=>({id:`parent:${n.id}`,from:n.parent,to:n.id,type:'contains',label:'课程章节包含'}));
  return {graph,nodes,edges,hierarchy};
}
export function searchConcepts(index,value,limit=20){
  const query=normalized(value);if(!query)return [];
  return [...index.nodes.values()].map(node=>{
    const terms=[node.title,node.code,node.id,...node.aliases||[]].map(normalized);
    const score=terms.includes(query)?100:terms.some(t=>t.startsWith(query))?60:terms.some(t=>t.includes(query))?30:0;
    return {node,score};
  }).filter(r=>r.score).sort((a,b)=>b.score-a.score||a.node.code.localeCompare(b.node.code,'zh-CN')).slice(0,limit).map(r=>r.node);
}
export function neighborhood(index,id,type='all'){
  const all=[...index.edges,...index.hierarchy];
  const edges=all.filter(e=>(e.from===id||e.to===id)&&(type==='all'||e.type===type));
  return {node_ids:[...new Set([id,...edges.flatMap(e=>[e.from,e.to])])],edges,total:edges.length};
}
export function prerequisitePath(index,source,target){
  if(!index.nodes.has(source)||!index.nodes.has(target))return {status:'invalid',node_ids:[],edges:[],visited:0};
  const queue=[source],previous=new Map([[source,null]]);let head=0;
  while(head<queue.length){const id=queue[head++];if(id===target)break;for(const edge of index.edges){if(edge.type==='prereq'&&edge.from===id&&!previous.has(edge.to)){previous.set(edge.to,edge);queue.push(edge.to);}}}
  if(!previous.has(target))return {status:'not_found',node_ids:[source,target],edges:[],visited:head};
  const edges=[];let id=target;while(previous.get(id)){const edge=previous.get(id);edges.unshift(edge);id=edge.from;}
  return {status:'found',node_ids:[source,...edges.map(e=>e.to)],edges,visited:head};
}
export function prerequisiteTree(index,id,limit=18){
  const ids=new Set([id]),queue=[id];let clipped=false;
  for(let i=0;i<queue.length;i++)for(const edge of index.edges){if(edge.type!=='prereq'||edge.to!==queue[i]||ids.has(edge.from))continue;if(ids.size>=limit){clipped=true;continue;}ids.add(edge.from);queue.push(edge.from);}
  return {node_ids:[...ids],edges:index.edges.filter(e=>e.type==='prereq'&&ids.has(e.from)&&ids.has(e.to)),clipped};
}
