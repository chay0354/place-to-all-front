'use client';
import appIcon from '../icon.png';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { adminListUsers, apiRequest } from '@/lib/api';
import Network from './Network';
import { OfficePaymentLinks } from '../dashboard/account/WalletPaymentLinks';
import Analytics from '../dashboard/admin/Analytics';
import '../dashboard/admin/admin.css';
import './backoffice.css';

const NAV=[['overview','Overview','▦'],['accounts','Accounts & agents','♙'],['affiliates','Affiliate analytics','⌁'],['transactions','Transaction journal','⇄'],['operations','Wallets, payments & cards','▤'],['links','Crypto payment links','↗'],['audit','Admin audit log','◷']];
const PERIODS=[['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days'],['all','All time']];
const money=x=>{let s=String(x??'0');if(!/^-?\d+(\.\d+)?$/.test(s))return s;let [a,b='']=s.split('.');b=b.replace(/0+$/,'');return a.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(b?'.'+b:'');};
const date=x=>x?new Date(x).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}):'—';
const nice=x=>String(x??'unknown').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const name=u=>u?.display_name||u?.username||u?.email||u?.id||'Unknown';
const count=sum=>Number(sum||0).toLocaleString('en-US');
const total=(rows,key='count')=>(rows||[]).reduce((n,r)=>n+Number(r[key]||0),0);
const tiers=['agent','super_agent','super_super_agent'];
const RoleNames={regular:'Customers',agent:'Agents',super_agent:'Super agents',super_super_agent:'Super super agents',admin:'Admin'};
async function getData(path,params={}){
  const {data:{session}}=await createClient().auth.getSession();
  if(!session)throw new Error('Session expired. Sign in again.');
  return apiRequest('/api/admin/'+path+'?'+new URLSearchParams(params),{userId:session.user.id,cache:'no-store'},session.access_token);
}
function useData(path,params,enabled,refresh){
  const query=JSON.stringify(params);
  const [state,setState]=useState({data:null,loading:true,error:''});
  useEffect(()=>{if(!enabled)return;let active=true;setState({data:null,loading:true,error:''});getData(path,JSON.parse(query)).then(data=>{if(active)setState({data,loading:false,error:''});}).catch(e=>{if(active)setState({data:null,loading:false,error:e.message});});return()=>{active=false;};},[path,query,enabled,refresh]);
  return state;
}
function Metric({label,value,detail}){return <div className="bo-metric"><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>}
function Table({title,columns,rows,empty='No records for this period.'}){
  return <section className="bo-panel">{title&&<h2>{title}</h2>}<div className="bo-table-wrap"><table><thead><tr>{columns.map(([l])=><th key={l}>{l}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.id??i}>{columns.map(([l,f])=><td key={l}>{f(r)}</td>)}</tr>)}</tbody></table>{!rows.length&&<div className="bo-empty">{empty}</div>}</div></section>
}
function Trend({days}){
  const max=Math.max(1,...days.map(d=>Number(d.entries)));
  return <section className="bo-panel"><h2>Ledger activity</h2><p className="bo-muted">Daily entry counts · up to 30 most recent days with activity · UTC</p>{days.length?<><div className="bo-chart">{days.map(d=><div key={d.day} title={d.day+': '+d.entries+' ledger entries'}><i style={{height:Math.max(3,100*Number(d.entries)/max)+'%'}}><b style={{height:100*Number(d.traffic)/Number(d.entries)+'%'}}/></i><span>{d.day.slice(5)}</span></div>)}</div><div className="bo-legend"><span><i/> Buy / sell / transfer</span><span><i/> Other ledger entries</span></div></>:<div className="bo-empty">No recorded activity in this period.</div>}</section>
}
function Overview({d,users,period,onNavigate}){
  const newUsers=users.filter(u=>u.created_at&&(!d.from||new Date(u.created_at)>=new Date(d.from))&&new Date(u.created_at)<new Date(d.to)).length;
  const agentCount=users.filter(u=>tiers.includes(u.role)&&!u.is_operator).length;
  const byCurrency=[...new Set(d.by_type.map(r=>r.currency))].map(currency=>{
    const entries=d.by_type.filter(r=>r.currency===currency);
    const row=type=>entries.find(r=>r.type===type)?.amount||'0';
    return {currency,buy:row('buy'),sell:row('sell'),transfer:row('transfer'),affiliate:row('affiliate'),fee:row('fee'),count:total(entries)};
  });
  return <>
    <div className="bo-metrics"><Metric label="Total accounts" value={count(users.length)} detail={count(newUsers)+' registered in period · '+count(users.filter(u=>u.email_confirmed).length)+' confirmed'}/><Metric label="Agent network" value={count(agentCount)} detail="Across all 3 tiers"/><Metric label="Traffic transactions" value={count(d.traffic)} detail="Buy, sell & transfer"/><Metric label="Ledger entries" value={count(d.transactions)} detail={count(d.test_entries)+' explicitly marked as test'}/><Metric label="Active wallet accounts" value={count(d.active_accounts)} detail="With recorded traffic in period"/><Metric label="Wallets" value={count(total(d.wallets))} detail={count(total(d.wallets,'funded_count'))+' with nonzero balance'}/><Metric label="Cards" value={count(total(d.card_status))} detail="Current records"/><Metric label="Payment links" value={count(total(d.payment_links,'active'))} detail="Currently active"/></div>
    <div className="bo-split"><Trend days={d.days}/><section className="bo-panel"><h2>Account distribution</h2><div className="bo-role-list">{Object.entries(RoleNames).map(([id,l])=>{const n=users.filter(u=>(u.is_operator?'admin':u.role)===id).length;return <div key={id}><span>{l}</span><strong>{count(n)}</strong><div><b style={{width:100*n/Math.max(1,users.length)+'%'}}/></div></div>;})}</div><button className="bo-secondary" onClick={()=>onNavigate('accounts')}>Manage accounts</button></section></div>
    <Table title="Traffic and commissions by currency" rows={byCurrency} columns={[[ 'Currency',r=><strong>{r.currency}</strong>],['Buy',r=>money(r.buy)],['Sell',r=>money(r.sell)],['Transfer',r=>money(r.transfer)],['Agent commission',r=>money(r.affiliate)],['Fee ledger entries',r=>money(r.fee)],['All entries',r=>count(r.count)]]}/>
    <Table title="Complete ledger breakdown" rows={d.by_type} columns={[[ 'Type',r=>nice(r.type)],['Currency',r=>r.currency],['Entries',r=>count(r.count)],['Recorded amount',r=>money(r.amount)]]}/>
  </>;
}
function Operations({d}){
  return <><div className="bo-metrics"><Metric label="Provider wallet records" value={count(d.provider_wallets)}/><Metric label="Document uploads" value={count(d.profiles_with_document)} detail="Upload recorded, not approval"/><Metric label="Card ledger balance" value={money(d.card_balance_usdt)+' USDT'}/><Metric label="Lifetime card funding" value={money(d.card_funded_usdt)+' USDT'}/><Metric label="Processed Rapyd records" value={count(d.processed_rapyd_payments)} detail="Selected period"/><Metric label="Admin changes" value={count(d.audit_changes)} detail="Selected period"/></div>
    <Table title="Current wallet balances" rows={d.wallets} columns={[[ 'Currency',r=><strong>{r.currency}</strong>],['Wallet records',r=>count(r.count)],['Nonzero wallets',r=>count(r.funded_count)],['Recorded balance',r=>money(r.balance)]]}/>
    <div className="bo-split"><Table title="Current card statuses" rows={d.card_status} columns={[[ 'Status',r=>nice(r.status)],['Cards',r=>count(r.count)]]}/><Table title="Current payment links" rows={d.payment_links} columns={[[ 'Currency',r=>r.currency],['Total',r=>count(r.count)],['Active',r=>count(r.active)],['Variable amount',r=>count(r.variable_amount)]]}/></div>
    <Table title="Rapyd checkout records · selected period" rows={d.checkouts} columns={[[ 'Status',r=>nice(r.status)],['Currency',r=>r.currency||'Unknown'],['Checkouts',r=>count(r.count)],['Requested fiat amount',r=>money(r.amount)]]}/>
    <Table title="Card events · selected period" rows={d.card_events} columns={[[ 'Event',r=>nice(r.event_type)],['Count',r=>count(r.count)],['Recorded amount (USDT)',r=>money(r.amount_usdt)]]}/>
  </>;
}
function UserFilter({users,value,onChange}){return <select aria-label="Filter by account" value={value} onChange={e=>onChange(e.target.value)}><option value="">All accounts</option>{users.map(u=><option key={u.id} value={u.id}>{name(u)}{u.email&&u.email!==name(u)?' · '+u.email:''}</option>)}</select>}
function Journal({kind,period,users,overview,refresh}){
  const audit=kind==='audit';const [user,setUser]=useState(''),[type,setType]=useState(''),[currency,setCurrency]=useState(''),[id,setId]=useState(''),[searchId,setSearchId]=useState(''),[offset,setOffset]=useState(0);
  const validId=!id||/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const byId=useMemo(()=>new Map(users.map(u=>[u.id,u])),[users]);
  const person=uid=>uid?(byId.has(uid)?<><strong>{name(byId.get(uid))}</strong><small className="bo-sub">{byId.get(uid).email!==name(byId.get(uid))?byId.get(uid).email:''}</small></>:<span className="bo-id">{uid}</span>):'—';
  const filters={period,offset:String(offset),...(user?{userId:user}:{}),...(!audit&&type?{type}:{}),...(!audit&&currency?{currency}:{}),...(!audit&&searchId?{id:searchId}:{})};
  const {data,loading,error}=useData(kind,filters,true,refresh);
  const setFilter=f=>v=>{f(v);setOffset(0);};
  const rate=v=>v==null?'Default':money((Number(v)*100).toFixed(2))+'%';
  return <><div className="bo-filters"><UserFilter users={users} value={user} onChange={setFilter(setUser)}/>{!audit&&<><select aria-label="Filter transaction type" value={type} onChange={e=>setFilter(setType)(e.target.value)}><option value="">All types</option>{[...new Set((overview?.by_type||[]).map(r=>r.type))].map(t=><option key={t} value={t}>{nice(t)}</option>)}</select><select aria-label="Filter currency" value={currency} onChange={e=>setFilter(setCurrency)(e.target.value)}><option value="">All currencies</option>{[...new Set((overview?.by_type||[]).map(r=>r.currency))].map(t=><option key={t} value={t}>{t}</option>)}</select><form onSubmit={e=>{e.preventDefault();if(validId)setFilter(setSearchId)(id.trim());}}><input aria-label="Transaction ID" placeholder="Transaction ID" value={id} onChange={e=>setId(e.target.value.trim())} aria-invalid={!validId}/><button className="bo-secondary" disabled={!validId}>Search</button></form></>}</div>
    {error?<div className="bo-error" role="alert">{error}</div>:loading?<div className="bo-empty" role="status">Loading records…</div>:data&&<><Table title={audit?'Role, manager & commission changes':'Platform transaction journal'} rows={data.rows} columns={audit?[[ 'Date',r=>date(r.created_at)],['Operator',r=>person(r.actor_id)],['Account',r=>person(r.target_id)],['Role',r=>nice(r.before_role)+' → '+nice(r.after_role)],['Manager',r=><>{person(r.before_parent)} <span>→</span> {person(r.after_parent)}</>],['Commission',r=>r.affiliate_rate_changed?rate(r.before_affiliate_take_rate)+' → '+rate(r.after_affiliate_take_rate):'Unchanged']]:[[ 'Date / ID',r=><>{date(r.created_at)}<small className="bo-sub bo-id" data-allow-copy="true">{r.id}</small></>],['Type',r=>nice(r.type)],['Amount',r=><strong>{money(r.amount)} {r.currency}</strong>],['From',r=>person(r.from_user)],['To',r=>person(r.to_user)],['Test flag',r=>r.known_test?<span className="bo-test">Marked test</span>:'Unverified']]}/>
    <div className="bo-pagination"><span>{data.total?offset+1:0}–{Math.min(offset+data.rows.length,data.total)} of {count(data.total)}</span><div><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-50))} className="bo-secondary">Previous</button><button disabled={offset+50>=data.total} onClick={()=>setOffset(offset+50)} className="bo-secondary">Next</button></div></div></>}</>;
}
export default function BackOffice({email,userId}){
  const [view,setView]=useState('overview'),[period,setPeriod]=useState('all'),[refresh,setRefresh]=useState(0),[users,setUsers]=useState(null),[directoryError,setDirectoryError]=useState('');
  const loadDirectory=useCallback(async()=>{try{setDirectoryError('');const {data:{session}}=await createClient().auth.getSession();if(!session)throw new Error('Session expired');const data=await adminListUsers(session.user.id,session.access_token);setUsers(data.users);}catch(e){setDirectoryError(e.message);}},[]);
  useEffect(()=>{loadDirectory();},[loadDirectory,refresh,view]);
  const {data,loading,error}=useData('overview',{period},view==='overview'||view==='operations'||view==='transactions',refresh);
  const label=NAV.find(n=>n[0]===view)?.[1];
  const desc={overview:'Monitor the entire platform, not just the affiliate network.',accounts:'Create agents, assign managers and manage commission rates.',affiliates:'Analyse traffic and commissions across the network or by agent.',transactions:'Inspect every recorded ledger entry with account, currency and type filters.',operations:'Monitor wallet, payment and card records across the platform.',links:'Create your own commission-inclusive crypto payment requests.',audit:'Review recorded changes to account roles, managers and commission rates.'}[view];
  async function signOut(){await createClient().auth.signOut({scope:'local'});window.location.assign('/agent/login');}
  return <div className="bo-shell"><aside className="bo-sidebar"><div className="bo-brand-row"><a className="bo-brand" href="/admin"><span className="bo-mark"><img src={appIcon.src} alt="" width={40} height={40} draggable={false}/></span><span>Place to All<small>BACK OFFICE</small></span></a><button type="button" className="bo-mobile-signout" onClick={signOut}>Sign out</button></div><nav aria-label="Back Office navigation">{NAV.map(([id,l,icon])=><button key={id} onClick={()=>setView(id)} aria-current={view===id?'page':undefined}><span aria-hidden="true">{icon}</span>{l}</button>)}</nav><div className="bo-sidebar-bottom"><div className="bo-user"><span className="bo-avatar">A</span><div><strong>Administrator</strong><small>{email}</small></div></div></div></aside><main className="bo-main ao-page"><header className="bo-top"><span>Back Office / <strong>{label}</strong></span><button type="button" className="bo-secondary bo-desktop-signout" onClick={signOut}>Sign out</button></header><div className="bo-heading"><div><h1>{label}</h1><p>{desc}</p></div>{!['accounts','affiliates','links'].includes(view)&&<div className="bo-controls"><select value={period} aria-label="Reporting period" onChange={e=>setPeriod(e.target.value)}>{PERIODS.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select><button className="bo-secondary" onClick={()=>setRefresh(v=>v+1)}>↻ Refresh</button></div>}</div>
    {directoryError&&<div className="bo-error" role="alert">Unable to load account directory. {directoryError} <button onClick={loadDirectory}>Retry</button></div>}
    {['overview','transactions','operations'].includes(view)&&<div className="bo-notice"><strong>Recorded ledger data</strong> · Historical demo entries may be present, including unmarked entries. Amounts are not verified settlement, revenue or proof of funds. Different currencies are never added together.</div>}
    {view==='links'?<OfficePaymentLinks userId={userId} administrator/>:view==='accounts'?<Network key="network"/>:view==='affiliates'?<section className="ao-panel">{users?<Analytics users={users}/>:<div className="bo-empty">Loading account directory…</div>}</section>:view==='transactions'||view==='audit'?<Journal key={view+period} kind={view} period={period} users={users||[]} overview={data} refresh={refresh}/>:error?<div className="bo-error" role="alert">{error}</div>:loading||!data||(view==='overview'&&!users)?<div className="bo-empty" role="status">Loading platform data…</div>:view==='overview'?<Overview d={data} users={users} period={period} onNavigate={setView}/>:<Operations d={data}/>}
  </main></div>;
}

