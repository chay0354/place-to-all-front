'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { adminListUsers, adminCreateAgent, adminUpdateUser } from '@/lib/api';
import { isAdminOperatorEmail } from '@/lib/admin-config';
import { AppLoadingScreen } from '@/components/AppLoadingScreen';
import Analytics from '../dashboard/admin/Analytics';
import {AgentNetworkMap} from '@/components/AgentNetworkMap';
import '../dashboard/admin/admin.css';

const LABELS = {regular:'Customer', agent:'Agent', super_agent:'Super agent', super_super_agent:'Super super agent', admin:'Admin'};
const RANK = {regular:0, agent:1, super_agent:2, super_super_agent:3};
const TIERS = ['agent','super_agent','super_super_agent'];
const PAGE_SIZE = 20;
const DEFAULT_COMMISSION = 4;
const MAX_COMMISSION = 6;
const formatCommission = n => Number(n).toLocaleString('en-US',{maximumFractionDigits:2})+'%';
const isAgent = u => TIERS.includes(u.role);
const title = u => u?.display_name || u?.username || u?.email || 'Unnamed account';
const roleOf = u => u?.is_operator ? 'admin' : u?.role;
const roleLabel = role => LABELS[role] || role || 'Unknown';
const formatDate = value => value ? new Date(value).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) : '—';
const formatAmount = n => Number(n || 0).toLocaleString('en-US',{maximumFractionDigits:8});
const queryMatch = (u,q) => !q || [u.id,u.email,u.display_name,u.username,roleLabel(roleOf(u)),u.parent_email,u.parent_display_name].some(v=>String(v||'').toLowerCase().includes(q));

function Icon({ name }) {
  const paths = {
    plus:<><path d="M12 5v14M5 12h14"/></>,
    refresh:<><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 8a7 7 0 0 1 12-2l2 6M4 12l2 6a7 7 0 0 0 12-2"/></>,
    search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
    users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 4v2"/></>,
    network:<><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/></>,
    shield:<><path d="m12 3 8 4v5c0 5-4 7-8 9-4-2-8-4-8-9V7z"/><path d="m9 12 2 2 4-4"/></>,
    arrow:<path d="m15 18-6-6 6-6"/>,
    chevron:<path d="m9 18 6-6-6-6"/>,
    close:<path d="m6 6 12 12M18 6 6 18"/>,
    edit:<><path d="m13 6 5 5M4 20l5-1L20 8l-5-5L4 14z"/></>,
    link:<><path d="m10 14 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(0 -1) scale(.95)"/></>,
  };
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
function Commission({user}) {
  if (!isAgent(user) || user.is_operator) return null;
  const isDefault=user.affiliateTakePercent==null;
  return <span className="ao-commission-label"><strong>{formatCommission(isDefault?DEFAULT_COMMISSION:user.affiliateTakePercent)}</strong> commission{isDefault?' · default':''}</span>;
}
function Badge({role}) { return <span className={'ao-badge ao-role-'+role}>{roleLabel(role)}</span>; }
function Identity({user}) {
  const name = title(user);
  const initials = name.replace(/@.*/,'').split(/[\s._-]+/).filter(Boolean).slice(0,2).map(s=>s[0].toUpperCase()).join('') || '?';
  return <div className="ao-identity"><span className={'ao-avatar ao-role-'+roleOf(user)}>{initials}</span><div className="ao-identity-copy"><strong>{name}</strong>{user.email && name!==user.email && <small>{user.email}</small>}{!user.profile_exists && <small className="ao-warning-text">Profile not initialized</small>}</div></div>;
}
function Wallets({wallets}) {
  const nonzero=(wallets||[]).filter(w=>Number(w.balance)!==0);
  return nonzero.length ? <div className="ao-wallets">{nonzero.map(w=><span key={w.currency}>{formatAmount(w.balance)} <b>{w.currency}</b></span>)}</div> : <span className="ao-muted">—</span>;
}
function ParentName({user, byId}) {
  if (!user.referred_by_id) return <span className="ao-muted">Unassigned</span>;
  const parent=byId.get(user.referred_by_id);
  return parent ? <div className="ao-parent"><strong>{title(parent)}</strong><small>{roleLabel(roleOf(parent))}</small></div> : <span className="ao-warning-text">Missing manager</span>;
}
function descendantIds(id, children) {
  const seen=new Set([id]), queue=[id];
  for(let i=0;i<queue.length;i++) for(const child of children.get(queue[i])||[]) {
    if(!seen.has(child.id)) {seen.add(child.id);queue.push(child.id);}
  }
  return seen;
}
function TreeNode({node,children,visible,query,depth=0,ancestors=[],onEdit}) {
  const [expanded,setExpanded]=useState(depth===0);
  if(ancestors.includes(node.id)|| (query&&!visible.has(node.id))) return null;
  const kids=(children.get(node.id)||[]).filter(c=>!ancestors.includes(c.id)&&c.id!==node.id&&(!query||visible.has(c.id)));
  const open=query ? true : expanded;
  return <li className="ao-tree-node">
    <div className="ao-tree-row">
      <button className={'ao-tree-toggle'+(open?' is-open':'')} type="button" aria-label={open?'Collapse members':'Expand members'} aria-expanded={open} disabled={!kids.length||Boolean(query)} onClick={()=>setExpanded(v=>!v)}>{kids.length?<Icon name="chevron"/>:<span className="ao-tree-dot"/>}</button>
      <Identity user={node}/>
      <Badge role={roleOf(node)}/><Commission user={node}/>
      <span className="ao-member-count">{node.invitedCount||0} direct</span>
      {!node.is_operator&&node.role!=='admin'&&<button className="ao-icon-btn" type="button" aria-label={'Edit '+title(node)} title="Edit account" onClick={()=>onEdit(node)}><Icon name="edit"/></button>}
    </div>
    {open&&kids.length>0&&<ul className="ao-tree-children">{kids.map(k=><TreeNode key={k.id} node={k} children={children} visible={visible} query={query} depth={depth+1} ancestors={[...ancestors,node.id]} onEdit={onEdit}/>)}</ul>}
  </li>;
}
function buildCommissionStack(users, parentId, commissionPercent) {
  // Example for a customer referred directly by the selected account. Mirrors
  // the standard tier search in the buy split (before per-member overrides).
  const byId = new Map(users.map(u => [u.id, u]));
  const platformPercent = 4;
  const entries = [{label:'Platform fee', percent:platformPercent}, {label:'This account’s commission', percent:commissionPercent}];
  const visited = new Set();
  const usedTiers = new Set();
  let id = parentId;
  let complete = true;
  while (id) {
    if (visited.has(id)) { complete = false; break; }
    visited.add(id);
    const manager = byId.get(id);
    if (!manager || manager.is_operator) { complete = false; break; }
    if (['super_agent','super_super_agent'].includes(manager.role) && !usedTiers.has(manager.role)) {
      usedTiers.add(manager.role);
      const configured = manager.affiliateTakePercent == null ? DEFAULT_COMMISSION : Number(manager.affiliateTakePercent);
      if (!Number.isFinite(configured)) {complete = false; break;}
      entries.push({label:roleLabel(manager.role) + ' commission', name:title(manager), percent:Math.min(MAX_COMMISSION,Math.max(0,configured))});
    }
    id = manager.referred_by_id;
  }
  return {entries, complete, total:entries.reduce((sum,row)=>sum+row.percent,0)};
}
function CommissionStack({users,parent,commissionPercent}) {
  const {entries,complete,total}=buildCommissionStack(users,parent,commissionPercent);
  return <section className="ao-stack-preview" aria-label="Combined fee preview">
    <div className="ao-stack-heading"><strong>Combined fee preview</strong><small>Qualifying direct customer purchase</small></div>
    <dl className="ao-stack-breakdown">{entries.map(row=><div key={row.label}><dt>{row.label}{row.name&&<small>{row.name}</small>}</dt><dd>{formatCommission(row.percent)}</dd></div>)}</dl>
    <div className="ao-stack-total"><span>{complete?'Estimated combined fees':'Shown fee subtotal'}</span><strong>{formatCommission(total)}</strong></div>
    <small>Each applicable fee is added separately on the gross purchase amount. This account’s rate does not replace or reduce the platform fee or another agent’s rate. {complete?'':'Some manager details are missing. '}Team-specific overrides and external payment-provider fees may change the final amount.</small>
  </section>;
}
function Editor({user,users,children,onClose,onSave}) {
  const dialog=useRef(null);
  const creating=!user;
  const [role,setRole]=useState(user?.role||'agent');
  const [parent,setParent]=useState(user?.referred_by_id||'');
  const [name,setName]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const initialCommission=user?.affiliateTakePercent==null?'':String(user.affiliateTakePercent);
  const [commission,setCommission]=useState(initialCommission);
  const commissionValue=commission.trim()===''?null:Number(commission);
  const invalidCommission=TIERS.includes(role)&&commissionValue!==null&&(
    !Number.isFinite(commissionValue)||commissionValue<0||commissionValue>MAX_COMMISSION||
    Math.abs(commissionValue*100-Math.round(commissionValue*100))>1e-8
  );
  const [approved,setApproved]=useState(false);
  const [managerQuery,setManagerQuery]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const excluded=useMemo(()=>user?descendantIds(user.id,children):new Set(),[user,children]);
  const candidates=users.filter(u=>!u.is_operator&&!excluded.has(u.id)&&RANK[u.role]>RANK[role]);
  const choices=candidates.filter(u=>u.id===parent||queryMatch(u,managerQuery.trim().toLowerCase()));
  const invalidParent=parent&&!candidates.some(u=>u.id===parent);
  const incompatibleChildren=user&&role!==user.role&&(children.get(user.id)||[]).some(u=>(RANK[u.role]??99)>=RANK[role]);
  const blockedPromotion=user?.role==='agent'&&RANK[role]>1&&(user.invitedCount||0)>0;
  useEffect(()=>{const el=dialog.current;el.showModal();return()=>{if(el.open)el.close();};},[]);
  function changeRole(value) {
    setRole(value);setManagerQuery('');
    if(parent&&!users.some(u=>u.id===parent&&!u.is_operator&&!excluded.has(u.id)&&RANK[u.role]>RANK[value]))setParent('');
  }
  async function submit(e) {
    e.preventDefault();if(busy||invalidParent||incompatibleChildren||blockedPromotion||invalidCommission)return;
    setBusy(true);setError('');
    try {
      const payload=creating?{email,name,password,approved,role,parentId:parent||null}:{id:user.id,role,parentId:parent||null,expectedRole:user.role,expectedParent:user.referred_by_id||null};
      if(TIERS.includes(role)&&(creating||commission!==initialCommission)){
        payload.affiliateTakePercent=commissionValue;
        if(!creating)payload.expectedAffiliateTakeRate=user.affiliateTakeRate??null;
      }
      await onSave(payload);
    }
    catch(e){setError(e.message||'Unable to save. Please try again.');}
    finally{setBusy(false);}
  }
  return <dialog ref={dialog} className="ao-dialog" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} aria-labelledby="ao-editor-title">
    <form onSubmit={submit} className="ao-editor">
      <div className="ao-editor-head"><div><h2 id="ao-editor-title">{creating?'Create agent':'Edit account'}</h2><p>{creating?'Create a login and assign its place in the network.':title(user)}</p></div><button type="button" className="ao-icon-btn" aria-label="Close" disabled={busy} onClick={onClose}><Icon name="close"/></button></div>
      {creating&&<div className="ao-form-grid"><label>Full name / company<input required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Alex Morgan"/></label><label>Email address<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com" autoComplete="off"/></label></div>}
      <fieldset className="ao-tier-field"><legend>Account role</legend><div className="ao-tier-options">{(creating?TIERS:['regular',...TIERS]).map(t=><label key={t} className={'ao-tier-option'+(role===t?' selected':'')}><input type="radio" name="role" value={t} checked={role===t} onChange={()=>changeRole(t)}/><span><Badge role={t}/><small>{{regular:'Wallet customer',agent:'Manages customers',super_agent:'Manages agents',super_super_agent:'Top-level network'}[t]}</small></span></label>)}</div></fieldset>
      <label>Assigned manager {role==='super_super_agent'&&<small>Top-level account</small>}
        {role!=='super_super_agent'&&candidates.length>6&&<input type="search" placeholder="Find a manager by name or email" value={managerQuery} onChange={e=>setManagerQuery(e.target.value)}/>}
        <select value={parent} onChange={e=>setParent(e.target.value)} disabled={role==='super_super_agent'&&!invalidParent}>
          <option value="">None — top level / unassigned</option>
          {invalidParent&&<option value={parent}>Current manager is missing or incompatible</option>}
          {choices.map(u=><option key={u.id} value={u.id}>{title(u)} · {roleLabel(u.role)}{u.email&&title(u)!==u.email?' · '+u.email:''}</option>)}
        </select>
        <small>Only a higher agent tier can be selected. Self-links and descendants are excluded.</small>
      </label>
      {TIERS.includes(role)&&<div className="ao-commission-field">
        <div className="ao-commission-heading"><label htmlFor="ao-commission">Commission rate</label><button type="button" className="ao-default-rate" onClick={()=>setCommission('')} disabled={busy}>Use default ({DEFAULT_COMMISSION}%)</button></div>
        <div className="ao-percent-input"><input id="ao-commission" aria-describedby="ao-commission-help" aria-invalid={invalidCommission} type="number" inputMode="decimal" min={0} max={MAX_COMMISSION} step="0.01" value={commission} onChange={e=>setCommission(e.target.value)} placeholder={String(DEFAULT_COMMISSION)}/><span aria-hidden="true">%</span></div>
        <small id="ao-commission-help">Additional commission on qualifying purchase volume, on top of the platform fee and other applicable agent-tier fees. Enter 0–{MAX_COMMISSION}% or leave blank for the default {DEFAULT_COMMISSION}%.</small>
        {invalidCommission&&<span className="ao-warning-text" role="alert">Enter a rate from 0 to {MAX_COMMISSION}, with up to two decimal places.</span>}
        {!invalidCommission&&<CommissionStack users={users} parent={parent} commissionPercent={commissionValue??DEFAULT_COMMISSION}/>}
      </div>}
      {creating?<><label>Initial password <small>Optional</small><input type="password" autoComplete="new-password" minLength={12} maxLength={72} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/><small>Leave blank to let the agent set a password using Forgot password. No email is automatically sent.</small></label><label className="ao-approval"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)} required/><span>I have verified this email, approved the company and authorized account creation.</span></label></>:<p className="ao-notice"><Icon name="shield"/> Role, manager and commission changes apply to future affiliate activity. Existing balances and transaction history are not changed.</p>}
      {(invalidParent||incompatibleChildren||blockedPromotion)&&<p className="ao-error" role="alert">{invalidParent?'Select a valid manager or remove the assignment.':blockedPromotion?'This agent has invited users. Reassign them before promotion.':'Reassign incompatible direct members before changing this role.'}</p>}
      {error&&<p className="ao-error" role="alert">{error}</p>}
      <footer className="ao-editor-foot"><button type="button" className="ao-button ao-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="ao-button ao-primary" disabled={busy||invalidParent||incompatibleChildren||blockedPromotion||invalidCommission|| (creating&&!approved)}>{busy?'Saving…':creating?'Create agent':'Save changes'}</button></footer>
    </form>
  </dialog>;
}
export default function Network({ initialTab='map' }) {
  const [operator,setOperator]=useState(null),[loading,setLoading]=useState(true),[forbidden,setForbidden]=useState(false);
  const [users,setUsers]=useState([]),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [tab,setTab]=useState(initialTab),[query,setQuery]=useState(''),[roleFilter,setRoleFilter]=useState('all'),[unassigned,setUnassigned]=useState(false),[page,setPage]=useState(0),[refreshing,setRefreshing]=useState(false),[editor,setEditor]=useState(null);
  const fetchDirectory=useCallback(async()=>{
    const supabase=createClient();
    const {data:{session}}=await supabase.auth.getSession();
    if(!session?.access_token)throw new Error('Session expired. Sign in again.');
    const data=await adminListUsers(session.user.id,session.access_token);
    if(!Array.isArray(data?.users))throw new Error('Directory returned an unexpected response.');
    setUsers(data.users);
  },[]);
  useEffect(()=>{
    let live=true;
    (async()=>{try {
      const {data:{user}}=await createClient().auth.getUser();
      if(!live)return;
      if(!user||!isAdminOperatorEmail(user.email)){setForbidden(true);return;}
      setOperator(user);await fetchDirectory();
    }catch(e){if(live)setError(e.message||'Unable to load directory');}
    finally{if(live)setLoading(false);}})();
    return()=>{live=false;};
  },[fetchDirectory]);
  const byId=useMemo(()=>new Map(users.map(u=>[u.id,u])),[users]);
  const children=useMemo(()=>{const map=new Map();for(const u of users)if(u.referred_by_id){if(!map.has(u.referred_by_id))map.set(u.referred_by_id,[]);map.get(u.referred_by_id).push(u);}return map;},[users]);
  const roots=useMemo(()=>{
    const result=users.filter(u=>!u.referred_by_id||!byId.has(u.referred_by_id));
    const seen=new Set();
    function mark(id){for(const childId of descendantIds(id,children))seen.add(childId);}
    result.forEach(u=>mark(u.id));
    for(const u of users)if(!seen.has(u.id)){result.push(u);mark(u.id);}
    return result.sort((a,b)=>(RANK[b.role]??-1)-(RANK[a.role]??-1)||title(a).localeCompare(title(b)));
  },[users,byId,children]);
  const orbitRoot=useMemo(()=>({id:'__platform_network__',name:'Place to All',role:'hub'}),[]);
  const orbitMembers=useMemo(()=>users.map(u=>({id:u.id,name:title(u),role:roleOf(u),parentId:u.referred_by_id})),[users]);
  const orbitRoots=useMemo(()=>roots.map(u=>u.id),[roots]);
  const q=query.trim().toLowerCase();
  const visible=useMemo(()=>{const m=new Set();for(const u of users)if(queryMatch(u,q)){let cur=u;while(cur&&!m.has(cur.id)){m.add(cur.id);cur=byId.get(cur.referred_by_id);}}return m;},[users,q,byId]);
  const agents=users.filter(isAgent), count=(tier)=>agents.filter(u=>u.role===tier).length;
  const filtered=users.filter(u=>(tab==='all'||isAgent(u))&&(roleFilter==='all'||roleOf(u)===roleFilter)&&(!unassigned||!u.referred_by_id||!byId.has(u.referred_by_id))&&queryMatch(u,q));
  const pageCount=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)),currentPage=Math.min(page,pageCount-1);
  function switchTab(t){setTab(t);setRoleFilter('all');setUnassigned(false);setPage(0);}
  async function refresh(){setRefreshing(true);setError('');try{await fetchDirectory();}catch(e){setError(e.message);}finally{setRefreshing(false);}}
  async function save(payload){
    const {data:{session}}=await createClient().auth.getSession();
    if(!session)throw new Error('Session expired. Sign in again.');
    const result=payload.id?await adminUpdateUser(session.user.id,payload.id,payload,session.access_token):await adminCreateAgent(session.user.id,payload,session.access_token);
    setEditor(null);setNotice(payload.id?'Account updated.':result.requiresPasswordReset?'Agent created. Ask them to use Forgot password to set their password.':'Agent created. Share the initial password privately.');
    await refresh();
  }
  if(loading)return <AppLoadingScreen/>;
  if(forbidden||!operator)return <div className="ao-page"><Link className="ao-back" href="/dashboard/account"><Icon name="arrow"/> Wallet account</Link><div className="ao-empty"><Icon name="shield"/><h1>Admin access required</h1><p>Sign in with the authorized operator account to manage the network.</p></div></div>;
  return <div className="ao-page">
    <section className="ao-hero"><div><h1>Network management</h1><p>Create accounts, set commissions and organize your agent network.</p></div><button className="ao-button ao-primary" onClick={()=>{setNotice('');setEditor({user:null});}}><Icon name="plus"/> Create agent</button></section>
    <section className="ao-metrics" aria-label="Network overview">
      {[['Total accounts',users.length,'users','all'],['Agents',count('agent'),'users','agent'],['Super agents',count('super_agent'),'network','super_agent'],['Super super agents',count('super_super_agent'),'shield','super_super_agent']].map(([label,value,icon,filter])=><button type="button" key={label} className="ao-metric" onClick={()=>{switchTab(filter==='all'?'all':'agents');setRoleFilter(filter);}}><span className="ao-metric-icon"><Icon name={icon}/></span><span>{label}</span><strong>{value}</strong><small>View accounts <Icon name="chevron"/></small></button>)}
    </section>
    {notice&&<div className="ao-success" role="status">{notice}<button className="ao-icon-btn" aria-label="Dismiss" onClick={()=>setNotice('')}><Icon name="close"/></button></div>}
    {error&&<div className="ao-error" role="alert">{error} <button className="ao-text-btn" onClick={refresh}>Retry</button></div>}
    <section className="ao-panel">
      <div className="ao-panel-top"><div className="ao-tabs" aria-label="Management views">{[['map','Network map'],['agents','Agents'],['all','All accounts'],['tree','Network tree']].map(([id,label])=><button type="button" key={id} className={id===tab?'active':''} aria-pressed={id===tab} onClick={()=>switchTab(id)}>{label}</button>)}</div>{tab!=='analytics'&&<button className="ao-button ao-secondary ao-refresh" disabled={refreshing} onClick={refresh}><Icon name="refresh"/>{refreshing?'Refreshing…':'Refresh'}</button>}</div>
      {tab==='map'?<div className="ao-network"><AgentNetworkMap root={orbitRoot} members={orbitMembers} rootIds={orbitRoots} actionLabel="Edit account" canAction={node=>{const u=byId.get(node.id);return Boolean(u&&!u.is_operator&&u.role!=='admin')}} onAction={node=>{const u=byId.get(node.id);if(u&&!u.is_operator&&u.role!=='admin'){setNotice('');setEditor({user:u});}}}/></div>:tab==='analytics'?<Analytics users={users}/>:<><div className="ao-toolbar">
        <label className="ao-search"><Icon name="search"/><input aria-label="Search directory" type="search" placeholder="Search by name, email or manager" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
        {tab!=='tree'&&<><select aria-label="Filter by role" value={roleFilter} onChange={e=>{setRoleFilter(e.target.value);setPage(0);}}><option value="all">All roles</option>{(tab==='all'?['regular',...TIERS,'admin']:TIERS).map(r=><option key={r} value={r}>{roleLabel(r)}</option>)}</select><label className="ao-filter-check"><input type="checkbox" checked={unassigned} onChange={e=>{setUnassigned(e.target.checked);setPage(0);}}/> Unassigned</label></>}
      </div>
      {tab==='tree'?<div className="ao-network"><div className="ao-section-header"><div><h2>Referral hierarchy</h2><p>Expand a manager to view direct members. Edit any account to change its assignment.</p></div><span className="ao-count">{roots.length} top-level accounts</span></div>
        {roots.some(u=>!q||visible.has(u.id))?<ul className="ao-tree">{roots.map(u=><TreeNode key={u.id} node={u} children={children} visible={visible} query={q} onEdit={u=>setEditor({user:u})}/>)}</ul>:<div className="ao-empty">No matching accounts.</div>}
      </div>:<><div className="ao-section-header"><div><h2>{tab==='agents'?'Agent directory':'Account directory'}</h2><p>{filtered.length} {filtered.length===1?'account':'accounts'} found</p></div></div>
        <div className="ao-table-scroll"><table className="ao-table"><thead><tr><th>Account</th><th>Role &amp; commission</th><th>Assigned manager</th><th>Direct members</th><th>Wallet balances</th><th>Joined</th><th aria-label="Actions"/></tr></thead><tbody>
        {filtered.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE).map(u=><tr key={u.id}><td><Identity user={u}/></td><td><div className="ao-role-commission"><Badge role={roleOf(u)}/><Commission user={u}/></div></td><td><ParentName user={u} byId={byId}/></td><td>{u.invitedCount||0}</td><td><Wallets wallets={u.wallets}/></td><td className="ao-date">{formatDate(u.created_at)}</td><td>{!u.is_operator&&u.role!=='admin'?<button className="ao-button ao-edit" onClick={()=>{setNotice('');setEditor({user:u});}}><Icon name="edit"/> Edit</button>:<span className="ao-muted">Protected</span>}</td></tr>)}
        </tbody></table>{!filtered.length&&<div className="ao-empty"><h3>No matching accounts</h3><p>Try a different search or change the filters.</p><button className="ao-button ao-secondary" onClick={()=>{setQuery('');setRoleFilter('all');setUnassigned(false);}}>Clear filters</button></div>}</div>
        <div className="ao-pagination"><span>{filtered.length?currentPage*PAGE_SIZE+1:0}–{Math.min((currentPage+1)*PAGE_SIZE,filtered.length)} of {filtered.length}</span><div><button className="ao-icon-btn" aria-label="Previous page" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}><Icon name="arrow"/></button><span>Page {currentPage+1} of {pageCount}</span><button className="ao-icon-btn" aria-label="Next page" disabled={currentPage+1>=pageCount} onClick={()=>setPage(currentPage+1)}><Icon name="chevron"/></button></div></div>
      </>}</>}
    </section>
    {editor&&<Editor user={editor.user} users={users} children={children} onClose={()=>setEditor(null)} onSave={save}/>}
  </div>;
}


