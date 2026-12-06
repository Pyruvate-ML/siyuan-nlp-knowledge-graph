import {createGraphIndex,searchConcepts,neighborhood,prerequisitePath,prerequisiteTree,relationName} from './graph-core.mjs';
import {resolvePoint,pointForConcept,choicesFor,nextChoice,graphFor,guidanceFor} from './journey-core.mjs';
import katex from './assets/vendor/katex/katex.mjs';
const $=id=>document.getElementById(id),node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(text,action)=>{const b=node('button',text);b.type='button';b.onclick=action;return b;};
const svgNode=(tag,attrs={})=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
let index,scenarios=[],focus='TC-DLTC-B',caseIndex=0,diagramSequence=0,lastCaseHash='',point,mode='question',trail=[],sourceOpen=false,sourcePage=0,sourcePages=[];
let derivationKey='',revealed=1;
function equation(tex){
  const e=node('div',undefined,'equation');
  try{e.innerHTML=katex.renderToString(tex,{output:'mathml',displayMode:true,throwOnError:true,trust:false,strict:'error'});}
  catch(error){e.classList.add('formula-error');e.textContent='此公式暂未显示，请查看课程依据。';console.error(error);}
  return e;
}
function renderDerivation(){
  const key=currentCase().id+'/'+point.id;
  if(derivationKey!==key){derivationKey=key;revealed=1;}
  const math=point.math;
  $('derivation').hidden=!math;$('formulaRows').replaceChildren();
  $('sourceCorrection').hidden=!point.source_note;$('sourceCorrection').textContent=point.source_note||'';
  if(!math)return;
  const total=math.rows.length+(math.example?1:0);
  math.rows.slice(0,revealed).forEach(row=>{
    const section=node('div',undefined,'formula-row');
    section.append(equation(row.tex),node('p',row.reason,'formula-reason'));$('formulaRows').append(section);
  });
  if(math.example&&revealed>math.rows.length){
    const sample=node('div',undefined,'formula-row numeric-example');
    sample.append(node('p','代入算一算','formula-reason'),equation(math.example));$('formulaRows').append(sample);
  }
  $('deriveMore').hidden=total<=1;
  $('deriveMore').textContent=revealed>=total?'收起推导':revealed>=math.rows.length?'代入算一算':'展开推导';
  $('deriveMore').setAttribute('aria-expanded',String(revealed>1));
  $('deriveMore').onclick=()=>{revealed=revealed>=total?1:revealed+1;renderDerivation();$('deriveMore').scrollIntoView({block:'nearest',inline:'nearest'});};
}
function go(hash){if(location.hash===hash)route();else location.hash=hash;}
function conceptLink(id){return button(index.nodes.get(id)?.title||id,()=>go(`#explore/${encodeURIComponent(id)}`));}
function relationRows(target,edges,onConcept){const link=id=>onConcept?button(index.nodes.get(id)?.title||id,()=>onConcept(id)):conceptLink(id);target.replaceChildren();if(!edges.length){target.append(node('p','当前范围内没有已记录的关系。','muted'));return;}
  for(const edge of edges){const row=node('div',undefined,'relation-row');row.append(link(edge.from),document.createTextNode(edge.type==='related'?' ↔ ':' → '),link(edge.to),node('small',`${relationName[edge.type]} · ${edge.id}${edge.label?' · '+edge.label:''}`));target.append(row);}
}
function drawGraph(target,data,current,onSelect=id=>go(`#explore/${id}`),{compact=false}={}){
  target.replaceChildren();const ids=[...new Set(data.node_ids)].filter(id=>index.nodes.has(id)),edges=data.edges.filter(e=>ids.includes(e.from)&&ids.includes(e.to));
  if(!ids.length)return;
  const positions=new Map(),halfWidth=compact?74:86,halfHeight=compact?32:39;let width=compact?560:760,height=compact?260:330;
  const roots=ids.filter(id=>!edges.some(e=>e.to===id)),linear=edges.length===ids.length-1&&roots.length===1&&ids.every(id=>edges.filter(e=>e.from===id).length<=1&&edges.filter(e=>e.to===id).length<=1)&&edges.every(e=>e.type==='prereq');
  if(linear&&ids.length>2&&!compact){const ordered=[roots[0]];while(ordered.length<ids.length){const edge=edges.find(e=>e.from===ordered.at(-1));if(!edge)break;ordered.push(edge.to);}width=690;height=Math.max(310,Math.ceil(ordered.length/3)*145+35);ordered.forEach((id,i)=>{const row=Math.floor(i/3),col=row%2?2-i%3:i%3;positions.set(id,{x:115+col*230,y:75+row*145});});}
  else{const rest=ids.filter(id=>id!==current),left=rest.filter(id=>edges.some(e=>e.from===id&&e.to===current)),right=rest.filter(id=>!left.includes(id));if(target.id==='lessonGraphCanvas'){while(right.length>4)left.push(right.pop());while(left.length>4)right.push(left.pop());}height=Math.max(compact?260:330,Math.max(left.length,right.length)*(compact?78:95)+50);positions.set(current,{x:width/2,y:height/2});for(const [list,x] of [[left,compact?85:100],[right,compact?475:660]])list.forEach((id,i)=>positions.set(id,{x,y:height*(i+1)/(list.length+1)}));}
  const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,role:'group','aria-label':'实际课程节点与有向关系'}),markerId=`edge-arrow-${++diagramSequence}`;
  if(height>470)svg.style.height=`${height}px`;
  const defs=svgNode('defs');for(const [type,color] of [['prereq','#8b1e2d'],['contains','#a19585']]){const marker=svgNode('marker',{id:markerId+type,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:6,markerHeight:6,orient:'auto'});marker.append(svgNode('path',{d:'M0 0 L10 5 L0 10 Z',fill:color}));defs.append(marker);}svg.append(defs);
  for(const edge of edges){const a=positions.get(edge.from),b=positions.get(edge.to);if(!a||!b)continue;let d;if(a.x===b.x){const sign=b.y>a.y?1:-1;d=`M${a.x} ${a.y+sign*halfHeight} L${b.x} ${b.y-sign*(halfHeight+4)}`;}else{const sign=b.x>a.x?1:-1,x1=a.x+sign*halfWidth,x2=b.x-sign*(halfWidth+5),mid=(x1+x2)/2,center=positions.get(current);d=`M${x1} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${x2} ${b.y}`;
    if(target.id==='lessonGraphCanvas'&&edge.from!==current&&edge.to!==current&&Math.min(a.x,b.x)<center.x&&Math.max(a.x,b.x)>center.x&&Math.min(a.y,b.y)-55<center.y&&Math.max(a.y,b.y)+55>center.y){const lane=center.y+((a.y+b.y)/2>=center.y?1:-1)*(halfHeight+36);d=`M${x1} ${a.y} C${x1+sign*30} ${a.y} ${x1+sign*25} ${lane} ${x1+sign*60} ${lane} L${x2-sign*60} ${lane} C${x2-sign*25} ${lane} ${x2-sign*30} ${b.y} ${x2} ${b.y}`;}}
    const line=svgNode('path',{d,class:`graph-edge ${edge.type}`,'data-edge':edge.id,'data-from':edge.from,'data-to':edge.to});if(edge.type!=='related')line.setAttribute('marker-end',`url(#${markerId+edge.type})`);const title=svgNode('title');title.textContent=`${index.nodes.get(edge.from).title} ${edge.type==='related'?'↔':'→'} ${index.nodes.get(edge.to).title}：${relationName[edge.type]}`;line.append(title);svg.append(line);
  }
  for(const id of ids){const n=index.nodes.get(id),p=positions.get(id);if(!p)continue;const g=svgNode('g',{class:`graph-node${id===current?' current':''}`,transform:`translate(${p.x},${p.y})`,tabindex:0,role:'button','aria-label':`查看${n.title}`,'data-node':id});g.append(svgNode('rect',{x:-halfWidth,y:-halfHeight,width:halfWidth*2,height:halfHeight*2,rx:n.type==='unit'?4:10}));const title=svgNode('title');title.textContent=n.title;g.append(title);const bilingual=n.title.match(/^([^()（）]+)[(（]([^()（）]+)[)）]$/);const chunks=compact?n.title.match(/.{1,8}/gu)||['']:bilingual&&bilingual[1].length<=12&&bilingual[2].length<=18?[bilingual[1],bilingual[2]]:n.title.match(/.{1,12}/gu)||[''];chunks.slice(0,2).forEach((chunk,i)=>{const text=svgNode('text',{y:compact?(chunks.length===1?6:-5+i*22):(chunks.length===1?-4:-13+i*18)});text.textContent=i===1&&chunks.length>2?chunk.slice(0,compact?7:11)+'…':chunk;g.append(text);});if(!compact){const code=svgNode('text',{y:26,class:'code'});code.textContent=n.code;g.append(code);}g.onclick=()=>onSelect(id);g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();g.onclick();}};svg.append(g);}
  target.append(svg);const focused=svg.querySelector('.current');if(focused){const box=focused.getBoundingClientRect(),host=target.getBoundingClientRect();if(svg.getBoundingClientRect().width>target.clientWidth)target.scrollLeft+=box.x+box.width/2-host.x-target.clientWidth/2;if(target.id==='lessonGraphCanvas'&&svg.getBoundingClientRect().height>target.clientHeight)target.scrollTop+=box.y+box.height/2-host.y-target.clientHeight/2;}
}
function showConcept(id){const n=index.nodes.get(id),box=$('concept');box.replaceChildren();const trail=[],seen=new Set([id]);let parent=n.parent;while(parent&&index.nodes.has(parent)&&!seen.has(parent)){seen.add(parent);trail.unshift(parent);parent=index.nodes.get(parent).parent;}
  const crumbs=node('div',undefined,'breadcrumbs');for(const ancestor of trail.slice(-3)){crumbs.append(conceptLink(ancestor),document.createTextNode(' / '));}box.append(crumbs,node('p',`${n.code} · ${n.type==='unit'?'课程单元':'课程概念'}`,'muted'),node('h2',n.title),node('p',n.summary||'该节点没有独立摘要，请查看课程内容。','summary'));
  box.append(button('以此为目标查找路径',()=>go(`#path/IE-NER/${id}`)),button('查看它的先修链',()=>renderExplore(id,true)));
  const original=node('details');original.open=true;original.append(node('summary',n.doc?'课程收录原文':'节点摘要（非正文原文）'),node('blockquote',n.doc||n.summary||'暂无课程正文'),node('p',`章节 ${n.code} · ${index.graph.meta.source}`,'source'),node('p',`来源标识 course:${id}`,'source'));box.append(original);
}
function renderExplore(id,ancestors=false){focus=index.nodes.has(id)?id:'TC-DLTC-B';const all=ancestors?prerequisiteTree(index,focus):neighborhood(index,focus,$('filter').value),limited=ancestors?all:{...all,edges:all.edges.slice(0,12)};if(!ancestors)limited.node_ids=[...new Set([focus,...limited.edges.flatMap(e=>[e.from,e.to])])];
  if(ancestors)$('filter').value='prereq';$('graphTitle').textContent=ancestors?`${index.nodes.get(focus).title} · 先修链`:'当前概念的局部邻域';$('graphScope').textContent=`${limited.node_ids.length} 个节点 · ${limited.edges.length} 条关系${!ancestors&&all.total>12?`（共 ${all.total} 条，清单全部列出）`:all.clipped?'（已限制展示规模）':''}`;
  drawGraph($('graphCanvas'),limited,focus);showConcept(focus);$('relationsSummary').textContent=`核对 ${all.edges.length} 条实际关系`;relationRows($('relations'),all.edges);
}
function runPath(from,to){$('pathFrom').value=index.nodes.has(from)?from:'IE-NER';$('pathTo').value=index.nodes.has(to)?to:'QA-KGQA';const begin=performance.now(),result=prerequisitePath(index,$('pathFrom').value,$('pathTo').value),ms=Math.round((performance.now()-begin)*1000)/1000;
  const box=$('pathResult');box.className='path-result';box.replaceChildren(node('h2',result.status==='found'?(result.edges.length?`找到 ${result.edges.length} 条先修关系组成的路径`:'起点与终点相同，无需跨越关系'):'当前图谱没有记录这条有向先修路径'));
  if(result.status==='found'){box.append(node('p',result.node_ids.map(id=>index.nodes.get(id).title).join(' → ')));drawGraph($('pathCanvas'),result,$('pathTo').value);}else{box.append(node('p','这个结果只限于当前课程已记录的先修关系。相关关系、章节包含和情景步骤均未用于补出路径。'));$('pathCanvas').replaceChildren();}
  const detail=$('pathTraceBody');detail.replaceChildren(node('p',`图谱中 ${index.edges.filter(e=>e.type==='prereq').length} 条显式先修边；从起点沿 from → to 搜索。本次实际访问 ${result.visited} 个节点，计算 ${ms} ms。`),node('p','广度优先搜索返回边数最少的一条已记录路径；不代表唯一教学顺序。'));relationRows(detail.appendChild(node('div')),result.edges);box.dataset.status=result.status;
}
function currentCase(){return scenarios[caseIndex];}
function renderProjectWork(){
  const count=scenarios.reduce((n,c)=>n+c.points.length,0),derivations=scenarios.reduce((n,c)=>n+c.points.filter(p=>p.id.startsWith('m')||p.kind==='derivation').length,0);
  const lengths=scenarios.map(c=>c.points.length);
  const rows=[
    ['课程图谱接入',index.nodes.size+' 个知识点、'+index.edges.length+' 条显式关系，另保留章节层级','按概念组织课程，找到当前知识的基础、关联与所属章节。'],
    ['学习内容编排',scenarios.length+' 个情景、'+count+' 个可探索问题，每情景 '+Math.min(...lengths)+'–'+Math.max(...lengths)+' 个问题','把概念放入具体任务；通过分支探索选择不同的理解方向。'],
    ['公式推导设计',derivations+' 个推导问题，配合中间变形与数值代入','让公式的来由和变化过程可见，连接直观理解与数学表达。'],
    ['图谱交互与溯源','讲解和图谱同步、主次互换、有向路径验证、课程原文追溯','在同一处阅读、探索和核对，查看一条联系为何成立。'],
  ];
  $('projectWorkRows').replaceChildren(...rows.map(values=>{const tr=node('tr');values.forEach((value,i)=>tr.append(node(i===0?'th':'td',value)));return tr;}));
}
function journeyHash(scenario,key,view){return `#cases/${encodeURIComponent(scenario.id)}/${encodeURIComponent(key)}/${view}`;}
function navigatePoint(key,{view=mode,replace=false,historyTrail}={}){
  const scenario=currentCase(),resolved=resolvePoint(scenario,key,index);
  const changed=resolved.id!==point.id;
  const nextTrail=historyTrail??(resolved.id===point.id?trail:[...trail,point.id]);
  const state={journey:{caseId:scenario.id,pointId:resolved.id,trail:nextTrail.slice(-150)}};
  history[replace?'replaceState':'pushState'](state,'',journeyHash(scenario,resolved.id,view));
  route();
  if(changed)requestAnimationFrame(()=>{const target=mode==='graph'?$('lessonGraphCanvas').querySelector('.current'):$('currentQuestion');target?.focus({preventScroll:true});});
}
function returnToJourney(){history.pushState({journey:{caseId:currentCase().id,pointId:point.id,trail}},'',lastCaseHash);route();}
function selectConcept(id){navigatePoint(pointForConcept(currentCase(),id,point));}
function renderCatalog(){
  $('caseCatalog').hidden=false;$('caseLesson').hidden=true;
  const query=$('caseSearch').value.trim().toLocaleLowerCase(),filtered=scenarios.filter(c=>[c.title,c.example,c.category,c.overview,...c.points.map(p=>p.question)].join(' ').toLocaleLowerCase().includes(query));
  $('catalogCount').textContent=query?filtered.length+' 个匹配情景':'20 个情景 · 内容较完整的排在前面';
  $('caseTabs').replaceChildren(...filtered.map(c=>{const li=node('li'),a=node('a');a.href=journeyHash(c,c.entry,'question');a.dataset.case=c.id;a.append(node('h2',c.title.split('：')[0]),node('p',c.example),node('span',c.category+' · 含公式推导','case-meta'));li.append(a);return li;}));
  if(!filtered.length)$('caseTabs').append(node('li','没有匹配的情景，试试其他概念。','catalog-empty'));
}
function renderLessonGraph(){
  const data=graphFor(index,point);
  drawGraph($('lessonGraphCanvas'),data,point.focus,selectConcept,{compact:mode==='question'});
  $('lessonGraphTitle').textContent=mode==='question'?'知识图谱':index.nodes.get(point.focus).title;
  $('graphFocusCaption').textContent=index.nodes.get(point.focus).title;
  $('lessonGraphScope').textContent=`${data.node_ids.length} 个课程概念 · ${data.edges.length} 条已记录关系${data.clipped?' · 局部展示':''}`;
  $('graphView').querySelector('.graph-hint').textContent=mode==='question'?'点选概念，旁边的讲解同步更新。':matchMedia('(max-width:650px)').matches?'左右滑动查看图谱，点选概念可同步更新讲解。':'点选概念，旁边的讲解同步更新。';
  $('graphView').dataset.focus=point.focus;
}
function renderGraphGuidance(){
  const n=index.nodes.get(point.focus),guidance=guidanceFor(index,point);
  const primary=guidance.connections.find(c=>c.edge.type!=='contains')||guidance.connections[0];
  $('relationshipEvidence').hidden=Boolean(point.math)||!primary;
  if(primary){
    const e=primary.edge;
    $('relationshipDirection').textContent=index.nodes.get(e.from).title+(e.type==='related'?' ↔ ':e.type==='contains'?' / ':' → ')+index.nodes.get(e.to).title;
    $('relationshipLabel').textContent=e.label||relationName[e.type];
    $('relationshipQuote').textContent=e.evidence|| (e.type==='contains'?'对应课程章节中的父子层级。':'课程图谱收录的相关联系。');
    $('relationshipEvidence').dataset.edge=e.id;
  }
  $('graphContext').dataset.focus=point.focus;
  $('contextChapter').textContent=n.code+' · '+n.title;
  const text=n.summary||n.doc||'此概念尚未收录独立正文，可查看所属章节与已记录关系。';
  $('contextExcerpt').textContent=text.length>86?text.slice(0,86)+'…':text;
  const links=$('graphConnections');links.replaceChildren();
  for(const {edge,concept,label} of guidance.connections){
    const b=button('',()=>selectConcept(concept));b.className='graph-connection';
    b.dataset.edge=edge.id;b.dataset.from=edge.from;b.dataset.to=edge.to;b.dataset.concept=concept;
    b.append(node('span',label,'connection-kind'),node('span',index.nodes.get(concept).title,'connection-title'));
    links.append(b);
  }
  if(!guidance.connections.length)links.append(node('p','当前概念暂无已记录的相邻关系。','muted'));
  const path=guidance.path,strip=$('conceptTrail');strip.replaceChildren();
  $('conceptTrailTitle').textContent=path.kind==='prereq'?'一条可回看的先修链':path.kind==='contains'?'在课程中的位置':'当前课程概念';
  path.node_ids.forEach((id,i)=>{
    if(i){const e=path.edges[i-1],mark=node('span',path.kind==='prereq'?'→':'/','trail-divider');mark.dataset.edge=e.id;mark.dataset.from=e.from;mark.dataset.to=e.to;strip.append(mark);}
    const b=button(index.nodes.get(id).title,()=>selectConcept(id));b.dataset.concept=id;
    if(id===point.focus){b.classList.add('trail-current');b.setAttribute('aria-current','true');}
    strip.append(b);
  });
  $('verifyConceptTrail').hidden=path.kind!=='prereq';
  $('verifyConceptTrail').onclick=()=>go('#path/'+path.node_ids[0]+'/'+point.focus);
  $('inspectConcept').onclick=()=>go('#explore/'+point.focus);
  $('contextSource').onclick=()=>$('showSource').click();
}
function textPages(text,limit){const pages=[];while(text.length>limit){let cut=Math.max(text.lastIndexOf('。',limit-1),text.lastIndexOf('；',limit-1));cut=cut>limit*.55?cut+1:limit;pages.push(text.slice(0,cut));text=text.slice(cut);}if(text)pages.push(text);return pages.length?pages:['暂无独立正文。'];}
function renderSource(){
  const n=index.nodes.get(point.focus),full=n.doc||n.summary||'暂无独立正文。';
  sourcePages=textPages(full,matchMedia('(max-width:650px)').matches?180:360);sourcePage=Math.min(sourcePage,sourcePages.length-1);
  $('sourceTitle').textContent=n.title;$('sourceLabel').textContent=(n.doc?'课程收录原文':'节点摘要 · 未收录独立正文')+(point.extension?' · 当前追问为延伸讨论，参考资料见下方':'');
  $('sourceText').textContent=sourcePages[sourcePage];$('sourceCounter').textContent=`${sourcePage+1} / ${sourcePages.length} 页`;
  $('previousSourcePage').disabled=sourcePage===0;$('nextSourcePage').disabled=sourcePage===sourcePages.length-1;
  $('sourceOrigin').textContent=`${index.graph.meta.source} · 章节 ${n.code} · course:${n.id}`;
  $('sourceCopy').dataset.focus=point.focus;
  const refs=$('mathReferences');refs.replaceChildren();
  const references=[...new Map([...(point.references||[]),...(currentCase().references||[])].map(r=>[r.url,r])).values()];
  if(references.length){refs.append(node('h3',point.extension?'延伸讨论与推导参考':'推导参考'));for(const r of references){const a=node('a',r.title);a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';refs.append(a);}}
  if(point.source_note)refs.prepend(node('p',point.source_note,'source-correction'));
}
function renderCase(id,key,view){
  if(id==='catalog'){renderCatalog();return;}
  $('caseCatalog').hidden=true;$('caseLesson').hidden=false;
  const oldCase=currentCase()?.id,oldPoint=point?.id;
  caseIndex=Math.max(0,scenarios.findIndex(c=>c.id===id));const scenario=currentCase();
  point=resolvePoint(scenario,key,index);mode=view==='graph'?'graph':'question';
  const stored=history.state?.journey;
  trail=stored?.caseId===scenario.id&&stored?.pointId===point.id&&Array.isArray(stored.trail)?stored.trail.filter(k=>typeof k==='string'):[];
  sourceOpen=false;if(oldCase!==scenario.id||oldPoint!==point.id)sourcePage=0;
  lastCaseHash=journeyHash(scenario,point.id,mode);
  history.replaceState({journey:{caseId:scenario.id,pointId:point.id,trail}},'',lastCaseHash);
  $('caseTitle').textContent=scenario.title.split('：')[0];$('currentQuestion').textContent=point.question;
  $('currentAnswer').textContent=point.answer;$('scenarioExample').textContent=point.example||scenario.example;
  renderDerivation();
  $('toggleView').textContent='交换主次';$('toggleView').setAttribute('aria-label',mode==='question'?'放大图谱，将讲解移到旁边':'放大讲解，将图谱移到旁边');
  const mainPane=$(mode==='question'?'questionView':'graphView'),previewPane=$(mode==='question'?'graphView':'questionView');
  mainPane.classList.add('is-main');mainPane.classList.remove('is-preview');previewPane.classList.add('is-preview');previewPane.classList.remove('is-main');
  mainPane.setAttribute('aria-description','主视图');previewPane.setAttribute('aria-description','同步缩略视图');
  if($('journeyContent').firstElementChild!==mainPane)$('journeyContent').prepend(mainPane);
  $('expandQuestion').hidden=mode==='question';$('expandGraph').hidden=mode==='graph';
  $('questionCopy').hidden=sourceOpen;$('sourceCopy').hidden=!sourceOpen;
  $('questionView').dataset.focus=point.focus;
  $('caseLesson').dataset.point=point.id;$('caseLesson').dataset.focus=point.focus;$('caseLesson').dataset.mode=mode;
  $('currentFocus').textContent=index.nodes.get(point.focus).title;
  $('questionConcepts').replaceChildren(...point.concept_ids.filter(id=>id!==point.focus).map(id=>button(index.nodes.get(id).title,()=>selectConcept(id))));
  const choices=choicesFor(scenario,point,index),recommended=nextChoice(choices,[...trail,point.id]);
  $('branchChoices').replaceChildren(...choices.filter(p=>p.id!==recommended.id).map(p=>{const b=button(p.question,()=>navigatePoint(p.id));b.dataset.destination=p.id;return b;}));
  $('nextStep').onclick=()=>navigatePoint(recommended.id);$('nextStep').dataset.destination=recommended.id;
  $('journeyBack').disabled=!trail.length;
  // Both panes stay visible and are derived from the same exploration state.
  renderLessonGraph();renderGraphGuidance();if(sourceOpen)renderSource();
  if(oldCase!==scenario.id||oldPoint!==point.id){$('questionView').scrollTop=0;$('graphView').scrollTop=0;}
}
function route(){
  if(!index)return;
  const [requested,id,extra,viewMode]=location.hash.slice(1).split('/').map(s=>{try{return decodeURIComponent(s);}catch{return '';}}),view=['explore','path','cases','mechanism'].includes(requested)?requested:'cases';
  document.body.classList.toggle('in-cases',view==='cases');
  for(const section of document.querySelectorAll('.view'))section.hidden=section.id!==`view-${view}`;
  for(const a of document.querySelectorAll('[data-view]')){if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
  $('notice').textContent='';$('caseReturn').hidden=!lastCaseHash||!['explore','path'].includes(view);
  if(lastCaseHash)$('backToLesson').textContent=`返回「${currentCase().title.split('：')[0]}」`;
  if(view==='explore'){if(id&&id!==focus)$('filter').value='all';renderExplore(id||focus);}
  if(view==='path')runPath(id||'IE-NER',extra||'QA-KGQA');
  if(view==='cases')renderCase(id,extra,viewMode);
  if(view==='mechanism')renderProjectWork();
  $('main').scrollTop=0;
}
$('search').oninput=()=>{if(!index)return;const q=$('search').value.trim(),results=searchConcepts(index,q),box=$('searchResults');box.hidden=!q;box.replaceChildren(...results.map(n=>button(`${n.code} · ${n.title}`,()=>{box.hidden=true;go(`#explore/${n.id}`);})));if(q&&!results.length)box.append(node('p','没有匹配到课程概念，试试别名或章节号。'));};
$('search').onkeydown=e=>{if(e.key==='Escape')$('searchResults').hidden=true;if(e.key==='Enter'){e.preventDefault();$('searchResults').querySelector('button')?.click();}};
document.addEventListener('click',e=>{if(!e.target.closest('.search-field'))$('searchResults').hidden=true;});
$('filter').onchange=()=>{if(index)renderExplore(focus);};$('ancestors').onclick=()=>{if(index)renderExplore(focus,true);};$('homeFocus').onclick=()=>{$('search').value='';$('filter').value='all';go('#explore/TC-DLTC-B');};
$('pathForm').onsubmit=e=>{e.preventDefault();go(`#path/${$('pathFrom').value}/${$('pathTo').value}`);};$('swapPath').onclick=()=>go(`#path/${$('pathTo').value}/${$('pathFrom').value}`);
for(const b of document.querySelectorAll('[data-pair]'))b.onclick=()=>go('#path/'+b.dataset.pair.replace('|','/'));
$('share').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);$('notice').textContent='当前页面链接已复制，可以直接分享。';}catch{$('notice').textContent='请复制浏览器地址栏中的链接分享当前页面。';}};
$('backToLesson').onclick=returnToJourney;
$('allCases').onclick=()=>go('#cases/catalog');$('closeCatalog').onclick=()=>point?returnToJourney():go(journeyHash(scenarios[0],scenarios[0].entry,'question'));
$('caseSearch').oninput=renderCatalog;
$('toggleView').onclick=()=>navigatePoint(point.id,{view:mode==='question'?'graph':'question',replace:true});
$('expandGraph').onclick=()=>{navigatePoint(point.id,{view:'graph',replace:true});$('lessonGraphTitle').focus({preventScroll:true});};
$('expandQuestion').onclick=()=>{navigatePoint(point.id,{view:'question',replace:true});$('currentQuestion').focus({preventScroll:true});};
$('journeyBack').onclick=()=>{if(trail.length)navigatePoint(trail.at(-1),{historyTrail:trail.slice(0,-1)});};
$('showSource').onclick=()=>{if(!index)return;if(mode==='graph')navigatePoint(point.id,{view:'question',replace:true});sourceOpen=true;sourcePage=0;$('questionCopy').hidden=true;$('sourceCopy').hidden=false;renderSource();$('questionView').scrollTop=0;};
$('closeSource').onclick=()=>{sourceOpen=false;$('questionCopy').hidden=false;$('sourceCopy').hidden=true;};
$('previousSourcePage').onclick=()=>{if(sourcePage>0){sourcePage--;renderSource();}};$('nextSourcePage').onclick=()=>{if(sourcePage<sourcePages.length-1){sourcePage++;renderSource();}};
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(index&&!$('caseLesson').hidden&&!$('view-cases').hidden){renderLessonGraph();if(sourceOpen)renderSource();}},100);});
window.addEventListener('hashchange',route);window.addEventListener('popstate',route);
async function init(){try{const load=async url=>{const r=await fetch(url);if(!r.ok)throw Error('资料暂未加载');return r.json();};const [graph,cases]=await Promise.all([load('./knowledge/graph.json'),load('./knowledge/teacher-scenarios.json')]);index=createGraphIndex(graph);scenarios=cases;
  $('dataStatus').textContent='课程资料已就绪';$('dataCounts').textContent=`${index.nodes.size} 个知识点\n${index.edges.length} 条显式关系`;
  for(const select of [$('pathFrom'),$('pathTo')])select.replaceChildren(...graph.nodes.map(n=>{const option=node('option',`${n.title} · ${n.code}`);option.value=n.id;return option;}));
  const info=$('sourceInfo');for(const [label,value] of [['来源',graph.meta.source],['版本',graph.meta.version],['知识点',index.nodes.size],['先修关系',index.edges.filter(e=>e.type==='prereq').length],['相关关系',index.edges.filter(e=>e.type==='related').length],['章节包含',index.hierarchy.length],['学习情景',scenarios.length]])info.append(node('dt',label),node('dd',String(value)));route();
}catch(error){console.error(error);$('dataStatus').textContent='资料加载未完成';$('notice').replaceChildren(node('span','课程资料暂未加载，请重试。 '),button('重新加载',()=>location.reload()));}}
void init();
