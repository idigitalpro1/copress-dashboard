let cards=[];
const element=id=>document.getElementById(id);
const textNode=(tag,text,cls)=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;};
// Function roster: canonical copy in idigitalpro1/codex docs/ops/satcom-function-roster.yaml, mirrored in /data/codex/context.json.
let roster=null;
async function loadRoster(){
 if(roster)return;
 try{const r=await fetch('/data/codex/context.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw new Error();const policy=(await r.json()).operatorPolicy;if(!Array.isArray(policy.functions))throw new Error();roster=policy;
  const select=element('function');const selected=select.value;select.replaceChildren(new Option('All functions',''));for(const fn of roster.functions)select.append(new Option(fn.name,fn.id));select.value=selected;
 }catch{roster=null;}
}
const fnOrder=c=>{const i=roster?roster.functions.findIndex(f=>f.id===c.function):-1;return i<0?999:i;};
const fnName=c=>(roster&&roster.functions.find(f=>f.id===c.function)||{}).name||c.function||'Unassigned function';
function denverHour(){return Number(new Intl.DateTimeFormat('en-US',{timeZone:(roster&&roster.timezone)||'America/Denver',hour:'numeric',hourCycle:'h23'}).format(new Date()))%24;}
function coverText(c){
 const fn=roster&&roster.functions.find(f=>f.id===c.function);if(!fn)return 'Coverage: roster unavailable';
 const point=denverHour()*60,mins=v=>{const [h,m]=v.split(':').map(Number);return h*60+(m||0);};
 const shift=roster.shifts.find(({start,end})=>{const a=mins(start),b=mins(end);return a<b?point>=a&&point<b:point>=a||point<b;});
 if(!shift)return 'Coverage: no shift for this hour';
 const name=id=>(roster.operators.find(o=>o.id===id)||{}).name||id;const slot=fn.coverage[shift.id];
 return `On shift now (${shift.name}, ${shift.start} to ${shift.end} Denver): ${name(slot.primary)}, backup ${name(slot.backup)}`;
}
function render(){
 const search=element('search').value.toLowerCase();
 const filtered=cards.filter(c=>(!element('function').value||c.function===element('function').value)&&(!element('project').value||c.project===element('project').value)&&(!element('priority').value||c.priority===element('priority').value)&&`${c.key} ${c.title} ${c.owner} ${c.next}`.toLowerCase().includes(search));
 element('board').replaceChildren();element('count').textContent=`${filtered.length} of ${cards.length} items`;
 for(const [id,label] of [['backlog','Backlog'],['active','In progress'],['review','Review'],['blocked','Blocked'],['done','Done']]){
  const inLane=filtered.filter(c=>(c.blocked&&c.column==='backlog'?'blocked':c.column)===id).sort((a,b)=>fnOrder(a)-fnOrder(b));
  const lane=textNode('section','', 'lane');const heading=textNode('h2',label);heading.append(textNode('span',inLane.length));lane.append(heading);
  for(const c of inLane){
   const card=textNode('article','', 'task');card.dataset.taskId=c.key;card.append(textNode('span',c.priority,'priority '+c.priority),textNode('span',c.key,'task-id'),textNode('span',fnName(c),'task-function'),textNode('span',c.project,'task-project'),textNode('h3',c.title),textNode('p',c.next),textNode('p',c.owner,'task-owner'),textNode('p',coverText(c),'task-cover'));
   const details=document.createElement('details');details.append(textNode('summary','Evidence & acceptance'));const body=textNode('div','', 'details-body');
   const dl=document.createElement('dl');for(const [label,value] of [['Evidence',c.evidence],['Acceptance',c.acceptance],['Target window',c.due]])dl.append(textNode('dt',label),textNode('dd',value));body.append(dl);
   const link=textNode('a','Source record ↗');if(/^https:\/\/(github\.com|satcom\.conews\.press)\//.test(c.source))link.href=c.source;body.append(link);
   const copy=textNode('button','Copy task packet','button copy-packet');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(`${c.key}: ${c.title}\nFunction: ${fnName(c)}\n${coverText(c)}\nProject: ${c.project}\nOwner: ${c.owner}\nEvidence: ${c.evidence}\nNext: ${c.next}\nAcceptance: ${c.acceptance}\nWork directly. Read only relevant files; preserve unrelated work; verify before Done.`);copy.textContent='Copied';}catch{copy.textContent='Select task text to copy';}});body.append(copy);details.append(body);card.append(details);lane.append(card);
  }
  if(!inLane.length)lane.append(textNode('p','No matching items.','empty'));element('board').append(lane);
 }
}
async function refresh(){
 const button=element('refresh');button.disabled=true;element('sync-status').textContent='Checking the shared development board…';
 await loadRoster();
 try{const r=await fetch('/api/development-board',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error();const data=await r.json();if(!Array.isArray(data.cards))throw new Error();cards=data.cards;
  element('sync-status').textContent=data.sourceMode==='live'?`Live board · checked ${new Date(data.checkedAt).toLocaleString()} · ${cards.length} reviewed items`:`Release snapshot from ${new Date(data.snapshotUpdatedAt).toLocaleString()} · Live board not confirmed; recent edits may be missing.`;
  const selected=element('project').value;element('project').replaceChildren(new Option('All projects',''));for(const name of [...new Set(cards.map(c=>c.project))].sort())element('project').append(new Option(name,name));element('project').value=selected;render();
 }catch{element('sync-status').textContent='Board unavailable. Open Admin Kanban or retry; no empty board is being presented as synchronized.';}finally{button.disabled=false;}
}
// Refresh only the on-shift lines every minute so an open board follows Denver shift changes without closing open details.
setInterval(()=>{for(const node of document.querySelectorAll('.task[data-task-id]')){const c=cards.find(x=>x.key===node.dataset.taskId);const line=node.querySelector('.task-cover');if(c&&line)line.textContent=coverText(c);}},60000);
for(const id of ['search','function','project','priority'])element(id).addEventListener(id==='search'?'input':'change',render);element('refresh').addEventListener('click',refresh);refresh();
