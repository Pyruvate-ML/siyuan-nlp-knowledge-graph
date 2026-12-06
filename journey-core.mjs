// Reading choices are authored navigation. Graph links always come from course data.
export function resolvePoint(scenario,key,index){
  const legacy=/^\d+$/.test(key||'')?`q${key}`:key;
  const authored=scenario.points.find(p=>p.id===legacy);
  if(authored)return authored;
  const id=key?.startsWith('node:')?key.slice(5):'';
  const n=index.nodes.get(id);
  if(n)return {id:`node:${id}`,focus:id,question:`怎样理解「${n.title}」？`,
    answer:n.summary||'这个概念没有独立摘要，可以查看课程收录原文和已记录的关系。',
    concept_ids:[id],evidence_ids:[`course:${id}`],choices:[],dynamic:true};
  return scenario.points.find(p=>p.id===scenario.entry);
}
export function pointForConcept(scenario,id,current){
  if(current.focus===id)return current.id;
  return scenario.points.find(p=>p.focus===id)?.id||`node:${id}`;
}
export function choicesFor(scenario,point,index){
  if(!point.dynamic)return point.choices.map(id=>resolvePoint(scenario,id,index));
  const edges=[...index.edges,...index.hierarchy].filter(e=>e.from===point.focus||e.to===point.focus);
  const keys=[...edges.map(e=>pointForConcept(scenario,e.from===point.focus?e.to:e.from,point)),...scenario.points.map(p=>p.id)];
  return [...new Set(keys)].filter(id=>id!==point.id).slice(0,3).map(id=>resolvePoint(scenario,id,index));
}
export function nextChoice(choices,trail=[]){return choices.find(p=>!trail.includes(p.id))||choices[0];}
export function graphFor(index,point){
  const all=[...index.edges,...index.hierarchy],neighbors=all.filter(e=>e.from===point.focus||e.to===point.focus);
  const ids=[...new Set([point.focus,...neighbors.flatMap(e=>[e.from,e.to]),...point.concept_ids])].slice(0,9);
  return {node_ids:ids,edges:all.filter(e=>ids.includes(e.from)&&ids.includes(e.to)),clipped:neighbors.some(e=>!ids.includes(e.from)||!ids.includes(e.to))};
}

// Expose only recorded relations; lesson choices never become graph edges.
export function guidanceFor(index,point){
  const id=point.focus,all=[...index.edges,...index.hierarchy];
  const neighbors=all.filter(e=>e.from===id||e.to===id);
  const ranked=[
    ...neighbors.filter(e=>e.type==='prereq'&&e.to===id),
    ...neighbors.filter(e=>e.type==='related'),
    ...neighbors.filter(e=>e.type==='contains'&&e.to===id),
    ...neighbors.filter(e=>e.type==='prereq'&&e.from===id),
    ...neighbors.filter(e=>e.type==='contains'&&e.from===id),
  ];
  const connections=[],seen=new Set();
  for(const edge of ranked){
    const concept=edge.from===id?edge.to:edge.from;
    if(seen.has(concept))continue;seen.add(concept);
    const label=edge.type==='related'?'关联概念':edge.type==='contains'?(edge.to===id?'所属章节':'章节内容'):(edge.to===id?'先修知识':'后续知识');
    connections.push({edge,concept,label});if(connections.length===3)break;
  }
  const path={kind:'prereq',node_ids:[id],edges:[]},visited=new Set([id]);
  for(let hop=0;hop<2;hop++){
    const edge=index.edges.find(e=>e.type==='prereq'&&e.to===path.node_ids[0]&&!visited.has(e.from));
    if(!edge)break;path.edges.unshift(edge);path.node_ids.unshift(edge.from);visited.add(edge.from);
  }
  if(!path.edges.length){
    const edge=index.hierarchy.find(e=>e.to===id);
    path.kind=edge?'contains':'isolated';
    if(edge){path.node_ids.unshift(edge.from);path.edges.push(edge);}
  }
  return {connections,path};
}
