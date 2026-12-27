'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import './agent-network-map.css';

const ROLES={regular:'Customer',agent:'Agent',super_agent:'Super agent',super_super_agent:'Super super agent',admin:'Administrator',hub:'Network hub'};
const rank={regular:0,agent:1,super_agent:2,super_super_agent:3,admin:4,hub:5};
const isAgent=node=>['agent','super_agent','super_super_agent'].includes(node.role);
const nameOf=node=>node?.name||'Unknown member';
const roleOf=node=>ROLES[node?.role]||'Member';
const initials=node=>node?.role==='hub'?'◆':nameOf(node).trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]||'').join('').toUpperCase()||'?';
const sorted=nodes=>[...nodes].sort((a,b)=>(rank[b.role]??-1)-(rank[a.role]??-1)||nameOf(a).localeCompare(nameOf(b))||String(a.id).localeCompare(String(b.id)));
const count=n=>Number(n||0).toLocaleString('en-US');

/** A local, read-only model derived exclusively from the caller's authorized directory. */
export function buildNetwork(root,members,rootIds){
  const rootSet=rootIds?new Set(rootIds):null;
  const byId=new Map([[root.id,root]]);
  for(const row of members||[])if(row?.id&&row.id!==root.id&&!byId.has(row.id))byId.set(row.id,{...row});
  const children=new Map(),parent=new Map();
  for(const row of byId.values()){
    if(row.id===root.id)continue;
    const pid=rootSet?.has(row.id)?root.id:row.parentId;
    if(pid===row.id||!byId.has(pid))continue;
    parent.set(row.id,pid);
    if(!children.has(pid))children.set(pid,[]);
    children.get(pid).push(row);
  }
  for(const [id,rows] of children)children.set(id,sorted(rows));
  // Only nodes actually reachable from the visible root can be selected or searched.
  const reachable=new Set([root.id]),queue=[root.id];
  for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])||[]){
    if(!reachable.has(child.id)){reachable.add(child.id);queue.push(child.id);}
  }
  function pathTo(id){
    if(!reachable.has(id))return [root.id];
    const path=[],seen=new Set();
    let cursor=id;
    while(cursor!=null&&!seen.has(cursor)){
      path.unshift(cursor);if(cursor===root.id)return path;
      seen.add(cursor);cursor=parent.get(cursor);
    }
    return [root.id];
  }
  return {byId,children,parent,reachable,pathTo};
}

/** Coordinates are percentages. A compact graph uses four corner slots, not tiny nodes. */
export function orbitPositions(length,compact){
  if(length<1)return [];
  if(compact){
    if(length===1)return [[50,17]];
    if(length===2)return [[25,20],[75,80]];
    if(length===3)return [[25,20],[75,20],[50,80]];
    return [[25,20],[75,20],[25,80],[75,80]];
  }
  if(length===1)return [[50,15]];
  return Array.from({length},(_,index)=>{
    const a=-Math.PI/2+2*Math.PI*index/length;
    return [50+Math.cos(a)*38.5,50+Math.sin(a)*36.5];
  });
}

function OrbitCard({node,central=false,selected=false,childrenCount,position,onClick}){
  const content=<><span className="anm-avatar" aria-hidden="true">{initials(node)}</span>
    <span className="anm-card-copy"><span className="anm-card-role">{roleOf(node)}</span><strong title={nameOf(node)}>{nameOf(node)}</strong>
    <small>{central?(node.role==='hub'?'Top-level accounts':count(childrenCount)+' direct members'):childrenCount?count(childrenCount)+' direct members':node.role==='regular'?'Wallet customer':'No direct members'}</small></span>
    {!central&&<span className="anm-node-arrow" aria-hidden="true">›</span>}
  </>;
  const style=position?{left:position[0]+'%',top:position[1]+'%'}:undefined;
  const cls='anm-node anm-role-'+(ROLES[node.role]?node.role:'regular')+(central?' anm-center':'')+(selected?' is-selected':'');
  return central?<div className={cls} style={style} aria-label={roleOf(node)+': '+nameOf(node)}>{content}</div>:<button type="button" className={cls} style={style} aria-pressed={selected} aria-label={nameOf(node)+', '+roleOf(node)+', '+count(childrenCount)+' direct members'} onClick={onClick}>{content}</button>;
}

export function AgentNetworkMap({root,members,rootIds,actionLabel='View traffic',onAction,canAction=()=>true,showTraffic=false,title='Network map'}){
  const network=useMemo(()=>buildNetwork(root,members,rootIds),[root,members,rootIds]);
  const [focusId,setFocusId]=useState(root.id),[selectedId,setSelectedId]=useState(null),[filter,setFilter]=useState('auto'),[page,setPage]=useState(0),[query,setQuery]=useState('');
  const [dimensions,setDimensions]=useState({width:760,height:450});
  const stageRef=useRef(null);
  useEffect(()=>{
    const stage=stageRef.current;if(!stage)return;
    const measure=()=>{const {width,height}=stage.getBoundingClientRect();if(width&&height)setDimensions(old=>Math.abs(old.width-width)<1&&Math.abs(old.height-height)<1?old:{width,height});};
    measure();
    if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(measure);observer.observe(stage);return()=>observer.disconnect();}
    window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);
  },[]);
  const trail=network.pathTo(focusId);
  const currentId=trail.at(-1)||root.id,focus=network.byId.get(currentId)||root;
  const direct=(network.children.get(currentId)||[]).filter(n=>!trail.includes(n.id));
  const directAgents=direct.filter(isAgent);
  const mode=filter==='auto'?(directAgents.length?'agents':'all'):filter;
  const filtered=mode==='agents'?directAgents:direct;
  const compact=dimensions.width<590,pageSize=compact?4:8;
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize)),currentPage=Math.min(page,pages-1);
  const shown=filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const points=orbitPositions(shown.length,compact);
  // Do not retain an inspector for a member that isn't on the current visible branch.
  const selected=shown.find(n=>n.id===selectedId)||null;
  const detail=selected||focus;
  const detailKids=(network.children.get(detail.id)||[]).filter(n=>!trail.includes(n.id));
  const q=query.trim().toLowerCase();
  const matches=q?Array.from(network.reachable).filter(id=>id!==root.id).map(id=>network.byId.get(id)).filter(n=>[nameOf(n),roleOf(n),n.id].some(v=>String(v).toLowerCase().includes(q))).slice(0,8):[];
  function navigate(id){setFocusId(id);setSelectedId(null);setFilter('auto');setPage(0);setQuery('');}
  function jump(node){
    const pid=network.parent.get(node.id)||root.id;
    const rows=network.children.get(pid)||[];
    const index=rows.findIndex(n=>n.id===node.id);
    setFocusId(pid);setSelectedId(node.id);setFilter('all');setPage(Math.max(0,Math.floor(index/pageSize)));setQuery('');
  }
  function changeMode(value){setFilter(value);setPage(0);setSelectedId(null);}
  const actionAvailable=detail.id!==root.id&&onAction&&canAction(detail);
  return <section className="anm" aria-label={title}>
    <div className="anm-head">
      <div><div className="anm-heading"><span className="anm-mark" aria-hidden="true"><i/><i/><i/><i/></span><h2>{title}</h2></div><p>Explore the actual referral hierarchy, one branch at a time.</p></div>
      <div className="anm-controls">
        <label className="anm-search"><span aria-hidden="true">⌕</span><input aria-label="Find a network member" type="search" placeholder="Find a member" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <div className="anm-segment" role="group" aria-label="Map filter"><button type="button" aria-pressed={mode==='agents'} onClick={()=>changeMode('agents')}>Agents <span>{count(directAgents.length)}</span></button><button type="button" aria-pressed={mode==='all'} onClick={()=>changeMode('all')}>All <span>{count(direct.length)}</span></button></div>
      </div>
    </div>
    {q&&<div className="anm-results" aria-label="Network search results">{matches.length?matches.map(node=><button type="button" key={node.id} onClick={()=>jump(node)}><span className={'anm-result-avatar anm-role-'+node.role}>{initials(node)}</span><span><strong>{nameOf(node)}</strong><small>{roleOf(node)}</small></span><span aria-hidden="true">↗</span></button>):<p>No matching members in this network.</p>}</div>}
    <nav className="anm-breadcrumb" aria-label="Network branch">
      {trail.map((id,index)=><span className="anm-crumb" key={id}>{index>0&&<span aria-hidden="true">›</span>}{index===trail.length-1?<strong aria-current="page">{nameOf(network.byId.get(id))}</strong>:<button type="button" onClick={()=>navigate(id)}>{nameOf(network.byId.get(id))}</button>}</span>)}
      {currentId!==root.id&&<button type="button" className="anm-reset" onClick={()=>navigate(root.id)}>Back to hub</button>}
    </nav>
    <div className="anm-stage" ref={stageRef}>
      <div className="anm-orbit anm-orbit-outer" aria-hidden="true"/><div className="anm-orbit anm-orbit-inner" aria-hidden="true"/><div className="anm-crosshair" aria-hidden="true"/>
      {shown.map((node,index)=>{
        const [x,y]=points[index],dx=(x-50)*dimensions.width/100,dy=(y-50)*dimensions.height/100;
        return <span key={node.id} aria-hidden="true" className={'anm-edge anm-role-'+node.role+(selected?.id===node.id?' is-selected':'')} style={{width:Math.hypot(dx,dy)+'px',transform:'rotate('+Math.atan2(dy,dx)+'rad)'}}><i/></span>;
      })}
      <OrbitCard node={focus} central childrenCount={direct.length} position={[50,50]}/>
      {shown.map((node,index)=><OrbitCard key={node.id} node={node} selected={selected?.id===node.id} childrenCount={(network.children.get(node.id)||[]).filter(n=>!trail.includes(n.id)).length} position={points[index]} onClick={()=>setSelectedId(node.id)}/>)}
      {!shown.length&&<div className="anm-empty"><strong>{direct.length?'No agents in this branch':'No direct members yet'}</strong><span>{direct.length?'Switch to All to see customers.':'New assigned members will appear here.'}</span>{direct.length>0&&<button type="button" onClick={()=>changeMode('all')}>Show all members</button>}</div>}
      <div className="anm-stage-caption"><span className="anm-link-key"/> Direct relationship</div>
    </div>
    <div className="anm-footer">
      <div className="anm-pages"><span>{filtered.length?currentPage*pageSize+1:0}–{Math.min((currentPage+1)*pageSize,filtered.length)} of {count(filtered.length)} {mode==='agents'?'agents':'members'}</span><div><button type="button" aria-label="Previous map page" disabled={currentPage===0} onClick={()=>{setPage(currentPage-1);setSelectedId(null)}}>‹</button><span>{currentPage+1} / {pages}</span><button type="button" aria-label="Next map page" disabled={currentPage+1>=pages} onClick={()=>{setPage(currentPage+1);setSelectedId(null)}}>›</button></div></div>
      <div className="anm-detail" aria-live="polite">
        <div className={'anm-detail-avatar anm-role-'+detail.role} aria-hidden="true">{initials(detail)}</div>
        <div className="anm-detail-name"><small>{selected?'Selected member':currentId===root.id?'Network center':'Current branch'}</small><strong>{nameOf(detail)}</strong><span>{roleOf(detail)}</span></div>
        <div className="anm-detail-metric"><strong>{count(detail.id===focus.id?direct.length:detailKids.length)}</strong><small>{detail.role==='hub'?'Top-level accounts':'Direct members'}</small></div>
        {showTraffic&&detail.id!==root.id&&detail.trafficCount!=null&&<div className="anm-detail-metric"><strong>{count(detail.trafficCount)}</strong><small>Recorded traffic</small></div>}
        <div className="anm-detail-actions">{selected&&detailKids.length>0&&<button type="button" className="anm-open" onClick={()=>navigate(detail.id)}>Open branch <span aria-hidden="true">→</span></button>}{actionAvailable&&<button type="button" className="anm-action" onClick={()=>onAction(detail)}>{actionLabel}</button>}{!selected&&currentId!==root.id&&<button type="button" className="anm-action" onClick={()=>navigate(trail.at(-2)||root.id)}>Up one level</button>}</div>
      </div>
    </div>
  </section>;
}
