'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import appIcon from '../icon.png';
import {createClient} from '@/lib/supabase/client';
import {apiRequest,getAffiliationFees,patchAffiliationFees,getAffiliationTeam,patchAffiliationTeamMember,createPaymentLink,getProfileDownline} from '@/lib/api';
import {siteUrl} from '@/lib/site-url';
import '../admin/backoffice.css';
import { clearPinUnlocked } from '@/lib/quick-pin-session';
import { REFERRAL_INVITE_TIERS, getReferralInviteProgress, formatPct } from '@/lib/referral-invite-tiers';
import { agentView } from '@/lib/agent-access';
import './agent-office.css';

const ROLE_LABEL={regular:'Customer',agent:'Agent',super_agent:'Super agent',super_super_agent:'Super super agent'};
const NAV=[['overview','Overview','▦'],['network','My network','♙'],['traffic','Network traffic','⇄'],['commission','My commissions','◈'],['team','Manage team','⌁'],['links','Crypto payment links','▤'],['invites','Referrals','↗']];
const fmtCount=n=>Number(n||0).toLocaleString('en-US');
const fmtAmount=x=>{let s=String(x??'0');if(!/^-?\d+(\.\d+)?$/.test(s))return s;let [a,b='']=s.split('.');b=b.replace(/0+$/,'');return a.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(b?'.'+b:'');};
const fmtDate=x=>x?new Date(x).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}):'—';
const fmtType=x=>({buy:'Buy',sell:'Sell',transfer:'Transfer'}[x]||x);
const memberName=m=>m?.display_name||m?.username||m?.email||(m?.id?'Member '+m.id.slice(0,8):'—');
const percent=x=>x===null||x===undefined?'Default':Number(x).toLocaleString('en-US',{maximumFractionDigits:2})+'%';
const validRate=v=>String(v).trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=6&&Math.abs(Number(v)*100-Math.round(Number(v)*100))<1e-8;
const periods=[['all','All time'],['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days']];
const reportViews=['overview','network','traffic','commission'];

function api(path,options={}){
  return apiRequest('/api/agent-office'+path,{cache:'no-store',...options});
}
function Metric({label,value,detail}){return <div className="bo-metric"><span>{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>}
function Empty({children}){return <div className="bo-empty">{children}</div>}
function ErrorBox({error}){return error?<div role="alert" className="bo-error">{error}</div>:null}
function Table({title,cols,rows,empty='No records to display.'}){
  return <section className="bo-panel">{title&&<h2>{title}</h2>}<div className="bo-table-wrap"><table><thead><tr>{cols.map(([label])=><th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.id||r.currency||i}>{cols.map(([label,render])=><td key={label}>{render(r)}</td>)}</tr>)}</tbody></table>{!rows.length&&<Empty>{empty}</Empty>}</div></section>;
}
function Pager({page,total,onPage}){return <div className="bo-pagination"><span>{total?fmtCount(page*50+1)+'–'+fmtCount(Math.min((page+1)*50,total)):'0'} of {fmtCount(total)}</span><div><button className="bo-secondary" disabled={page<=0} onClick={()=>onPage(page-1)}>Previous</button><button className="bo-secondary" disabled={(page+1)*50>=total} onClick={()=>onPage(page+1)}>Next</button></div></div>}
function LedgerNotice(){return <p className="bo-notice"><strong>Recorded activity:</strong> the ledger can include historical demo entries, including unmarked entries. Amounts are not verified cash settlement. Different currencies are shown separately.</p>}
function CurrencyTraffic({rows}){return <Table title="Network volume by currency" rows={rows} cols={[[ 'Currency',r=><strong>{r.currency}</strong>],['Buys',r=>fmtAmount(r.buy)],['Sells',r=>fmtAmount(r.sell)],['Transfers',r=>fmtAmount(r.transfer)],['Transactions',r=>fmtCount(r.count)]]}/>}
function CommissionTotals({rows}){return <Table title="Your commission credits by currency" rows={rows} cols={[[ 'Currency',r=><strong>{r.currency}</strong>],['Your credited commission',r=><strong>{fmtAmount(r.amount)}</strong>],['Credits',r=>fmtCount(r.count)]]}/>}
function Trend({rows}){
  const max=Math.max(1,...rows.map(r=>r.count));
  return <section className="bo-panel"><h2>Network activity</h2><p className="bo-muted">Transaction counts on the most recent active days (UTC)</p>{rows.length?<div className="bo-chart">{rows.map(r=><div key={r.day} title={r.day+': '+r.count+' transactions'}><i style={{height:Math.max(3,r.count*100/max)+'%',background:'#245ce5'}}/><span>{r.day.slice(5)}</span></div>)}</div>:<Empty>No activity in this period.</Empty>}</section>
}
function Overview({data,onNavigate}){
  return <><div className="bo-metrics"><Metric label="People in your network" value={fmtCount(data.network_count)} detail={fmtCount(data.direct_count)+' direct referrals'}/><Metric label="Customers" value={fmtCount(data.customer_count)}/><Metric label="Agents in your network" value={fmtCount(data.agent_count)}/><Metric label="Traffic transactions" value={fmtCount(data.traffic_count)} detail={fmtCount(data.test_count)+' explicitly marked as test'}/><Metric label="Your commission credits" value={fmtCount(data.commission_count)} detail="Only credits to your own wallets"/><Metric label="Your wallets" value={fmtCount(data.wallets.length)} detail="Current recorded balances"/></div><div className="ao-office-split"><Trend rows={data.trend}/><section className="bo-panel"><h2>Quick actions</h2><div className="ao-office-actions">{[['network','View your network'],['commission','Manage your commission'],['links','Create crypto payment link'],['invites','Copy referral link']].map(([id,label])=><button className="bo-secondary" key={id} onClick={()=>onNavigate(id)}>{label} <span aria-hidden="true">›</span></button>)}</div></section></div><CurrencyTraffic rows={data.traffic_currencies}/><CommissionTotals rows={data.commissions}/><Table title="Your wallet balances" rows={data.wallets} cols={[[ 'Currency',r=><strong>{r.currency}</strong>],['Balance',r=>fmtAmount(r.balance)]]}/></>;
}
function Network({members,userId,onBranch}){
  const [query,setQuery]=useState(''),[role,setRole]=useState('all');
  const map=useMemo(()=>new Map(members.map(m=>[m.id,m])),[members]);
  const rows=members.filter(m=>(role==='all'||m.role===role)&&[memberName(m),m.id,m.role].some(s=>String(s).toLowerCase().includes(query.trim().toLowerCase())));
  return <><div className="bo-filters"><input aria-label="Search network" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by name or account ID"/><select aria-label="Role filter" value={role} onChange={e=>setRole(e.target.value)}><option value="all">All roles</option>{Object.entries(ROLE_LABEL).filter(([v])=>v!=='super_super_agent').map(([v,label])=><option key={v} value={v}>{label}</option>)}</select><span className="bo-muted">{fmtCount(rows.length)} members</span></div><Table title="Your referral network" rows={rows} cols={[[ 'Member',m=><><strong>{memberName(m)}</strong><small className="bo-sub">{m.id.slice(0,8)}</small></>],['Role',m=><span className="ao-office-pill">{ROLE_LABEL[m.role]}</span>],['Assigned to',m=>m.referred_by_id===userId?'You':memberName(map.get(m.referred_by_id))],['People below',m=>fmtCount(m.descendants)],['Own traffic count',m=>fmtCount(m.traffic_count)],['Joined',m=>fmtDate(m.created_at)],['Actions',m=><button className="bo-secondary" onClick={()=>onBranch(m.id)}>View traffic</button>]]} empty="No matching referrals. Share your referral link to invite new people."/></>;
}
function Traffic({data,member,onMember,page,onPage}){
  const map=useMemo(()=>new Map(data.members.map(m=>[m.id,m])),[data.members]);
  const label=id=>id&&map.has(id)?memberName(map.get(id)):'Outside selected network / system';
  return <><div className="bo-filters"><select aria-label="Filter by member or branch" value={member} onChange={e=>onMember(e.target.value)}><option value="">Entire network</option>{data.members.map(m=><option key={m.id} value={m.id}>{memberName(m)} · {ROLE_LABEL[m.role]}</option>)}</select><span className="bo-muted">Each movement is counted once, including transfers within the network.</span></div><CurrencyTraffic rows={data.traffic_currencies}/><Table title="Network transaction journal" rows={data.traffic} cols={[[ 'Date',r=>fmtDate(r.created_at)],['Type',r=>fmtType(r.type)],['Amount',r=><strong>{fmtAmount(r.amount)} {r.currency}</strong>],['From',r=>label(r.from_member)],['To',r=>label(r.to_member)],['Ledger flag',r=>r.known_test?<span className="bo-test">Marked test</span>:'Unverified']]}/><Pager page={page} total={data.traffic_count} onPage={onPage}/></>;
}
function RateEditor({forLinks=false}={}){
  const [rate,setRate]=useState(''),[stored,setStored]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const load=useCallback(async()=>{setLoading(true);setError('');try{const r=await getAffiliationFees();const value=r.affiliateTakePercent??r.defaultAffiliateTakePercent??4;setStored(value);setRate(String(value));}catch(e){setError(e.message||'Could not load rate');}finally{setLoading(false);}},[]);
  useEffect(()=>{load()},[load]);
  async function save(e){e.preventDefault();if(busy||!validRate(rate))return;setBusy(true);setError('');setNotice('');try{await patchAffiliationFees({affiliateTakePercent:Number(rate)});setStored(Number(rate));setNotice('Commission rate saved for future activity.');}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <section className="bo-panel"><h2>Your commission settings</h2><p className="bo-muted">Set your own tier rate, added to the 4% platform fee and other applicable tier rates. It applies to future qualifying purchases; team-specific overrides may apply.{forLinks&&' This is an account-wide setting, not a guest payment link charge.'}</p><ErrorBox error={error}/>{loading?<Empty>Loading rate…</Empty>:stored===null?<button className="bo-secondary" onClick={load}>Retry</button>:<form className="ao-office-form ao-office-inline" onSubmit={save}><label>Current commission (%)<input type="number" min="0" max="6" step=".01" inputMode="decimal" value={rate} onChange={e=>{setRate(e.target.value);setNotice('');}} required/></label><button className="ao-office-primary" disabled={busy||!validRate(rate)||Number(rate)===Number(stored)}>{busy?'Saving…':'Save rate'}</button></form>}{notice&&<p role="status" className="ao-office-success">{notice}</p>}</section>;
}
function Commissions({data,page,onPage}){
  return <><RateEditor/><CommissionTotals rows={data.commissions}/><Table title="Your own commission history" rows={data.commission_entries} cols={[[ 'Date',r=>fmtDate(r.created_at)],['Currency',r=>r.currency],['Credit',r=><strong>{fmtAmount(r.amount)}</strong>],['Ledger flag',r=>r.known_test?<span className="bo-test">Marked test</span>:'Unverified']]}/><Pager page={page} total={data.commission_count} onPage={onPage}/><p className="ao-office-privacy">Downline agents' commission amounts, balances and fee transactions are not available in this workspace.</p></>;
}
function Team(){
  const [rows,setRows]=useState(null),[drafts,setDrafts]=useState({}),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const load=useCallback(async()=>{setError('');try{const r=await getAffiliationTeam();setRows(r.members||[]);setDrafts(Object.fromEntries((r.members||[]).map(m=>[m.id,{nickname:m.nickname||'',earn:m.earnPercent==null?'':String(m.earnPercent),notes:m.notes||''}])));}catch(e){setError(e.message);}},[]);
  useEffect(()=>{load()},[load]);
  const edit=(id,k,v)=>{setDrafts(d=>({...d,[id]:{...d[id],[k]:v}}));setNotice('');};
  async function save(e,m){e.preventDefault();const d=drafts[m.id];if(busy||(!validRate(d.earn)&&d.earn!==''))return;setBusy(m.id);setError('');setNotice('');try{await patchAffiliationTeamMember(m.id,{nickname:d.nickname.trim()||null,earnPercent:d.earn===''?null:Number(d.earn),notes:d.notes.trim()||null});setNotice('Saved settings for '+memberName(m));await load();}catch(e){setError(e.message);}finally{setBusy('');}}
  return <><section className="bo-panel"><h2>Direct agent settings</h2><p className="bo-muted">Manage labels and private notes for agents assigned directly to you. The rate override is your own commission on this branch, not their commission. Leave it blank to use your default rate. Account roles and hierarchy remain managed by the main administrator.</p><ErrorBox error={error}/>{notice&&<p role="status" className="ao-office-success">{notice}</p>}{rows===null?<>{error?<button className="bo-secondary" onClick={load}>Retry</button>:<Empty>Loading direct team…</Empty>}</>:!rows.length?<Empty>No directly assigned agents yet.</Empty>:<div className="ao-office-team">{rows.map(m=>{const d=drafts[m.id];return d&&<form key={m.id} className="ao-office-team-card ao-office-form" onSubmit={e=>save(e,m)}><div><strong>{memberName(m)}</strong><small className="bo-sub">{ROLE_LABEL[m.role]} · {fmtDate(m.joined_at)}</small></div><label>Internal nickname<input maxLength={64} value={d.nickname} onChange={e=>edit(m.id,'nickname',e.target.value)} placeholder="Optional nickname"/></label><label>Your branch rate (%)<input type="number" min="0" max="6" step=".01" inputMode="decimal" placeholder={String(m.defaultEarnPercent??4)} value={d.earn} onChange={e=>edit(m.id,'earn',e.target.value)}/><small>Saved: {percent(m.earnPercent)}</small></label><label>Private notes<textarea rows={2} maxLength={280} value={d.notes} onChange={e=>edit(m.id,'notes',e.target.value)}/></label><button className="ao-office-primary" disabled={Boolean(busy)||!(d.earn===''||validRate(d.earn))}>{busy===m.id?'Saving…':'Save settings'}</button></form>;})}</div>}</section></>;
}
function CopyField({label,value}){
  const [notice,setNotice]=useState('');
  async function copy(){try{await navigator.clipboard.writeText(value);setNotice('Copied');}catch{setNotice('Select the link and copy manually.');}}
  return <div><div className="ao-office-copy"><input aria-label={label} value={value} readOnly data-allow-copy="true" onFocus={e=>e.target.select()}/><button type="button" className="bo-secondary" onClick={copy}>Copy</button></div>{notice&&<small role="status" className="bo-muted">{notice}</small>}</div>;
}
function LinkShare({token,title}){
  const [notice,setNotice]=useState('');
  const value=siteUrl('/pay/'+encodeURIComponent(token));
  async function share(){try{if(typeof navigator.share==='function'){await navigator.share({title:title||'Crypto payment request',url:value});}else{await navigator.clipboard.writeText(value);setNotice('Link copied. You can send it in any message.');}}catch(e){if(e?.name!=='AbortError')setNotice('Use Copy to send this link.');}}
  return <div className="ao-link-share"><CopyField label="Payment URL" value={value}/><button type="button" className="bo-secondary" onClick={share}>Share link</button>{notice&&<small role="status" className="bo-muted">{notice}</small>}</div>;
}
export function CryptoLinks({userId}){
  const [data,setData]=useState(null),[page,setPage]=useState(0),[rev,setRev]=useState(0),[title,setTitle]=useState(''),[currency,setCurrency]=useState('USDT'),[amount,setAmount]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loadError,setLoadError]=useState(''),[created,setCreated]=useState(null),[fee,setFee]=useState(null),[feeError,setFeeError]=useState('');
  const request=(path,options={})=>apiRequest('/api/payment-links'+path,{userId,cache:'no-store',...options});
  useEffect(()=>{let active=true;setData(null);setLoadError('');apiRequest('/api/payment-links/history?page='+page,{userId,cache:'no-store'}).then(r=>{if(active)setData(r);}).catch(e=>{if(active)setLoadError(e.message);});return()=>{active=false};},[userId,page,rev]);
  useEffect(()=>{let active=true;setFeeError('');apiRequest('/api/payment-links/fee-preview',{userId,cache:'no-store'}).then(r=>{if(active)setFee(r);}).catch(e=>{if(active)setFeeError(e.message||'Could not load payment fee settings.');});return()=>{active=false};},[userId,rev]);
  const validAmount=Number.isFinite(Number(amount))&&Number(amount)>0;
  const feeText=fee?percent(fee.ledgerFeePercent):'—';
  const net=fee&&validAmount?Math.max(0,Number(amount)*(1-Number(fee.ledgerFeePercent)/100)):null;
  async function create(e){e.preventDefault();if(busy||!validAmount||!fee)return;if(!window.confirm('Create this payment link? Any previous active link for your account will be disabled.'))return;setBusy('create');setError('');setNotice('');setCreated(null);try{const row=await createPaymentLink(userId,{title:title.trim()||undefined,currency,amount:Number(amount)});if(!row?.token)throw new Error('Link was created but no URL was returned. Refresh your links.');setCreated(row);setTitle('');setAmount('');setPage(0);setRev(x=>x+1);setNotice('Payment link created.');}catch(e){setError(e.message);}finally{setBusy('');}}
  async function deactivate(id){if(busy||!window.confirm('Deactivate this payment link? It will no longer accept new payments.'))return;setBusy(id);setError('');setNotice('');try{await request('/'+encodeURIComponent(id)+'/deactivate',{method:'PATCH'});setCreated(r=>r?.id===id?null:r);setRev(x=>x+1);setNotice('Payment link deactivated.');}catch(e){setError(e.message);}finally{setBusy('');}}
  return <>
    <RateEditor forLinks/>
    <section className="bo-panel">
      <h2>Create crypto payment link</h2>
      <p className="bo-muted">Create a payment request for your own account and send it to a customer. Creating a new link replaces the previous active link.</p>
      <div className="ao-referral-metrics">
        <Metric label="Guest ledger fee" value={feeText} detail={fee?.providerHandlesEcosystemFee?'Provider handles ecosystem fees':'Applied to the completed crypto purchase'}/>
        <Metric label="Payment provider fees" value="Quoted at checkout" detail="Separate from the ledger fee"/>
        <Metric label="Live checkout" value={fee?fee.liveCheckoutConfigured?'Configured':'Not configured':'—'} detail="A link is not proof of payment"/>
      </div>
      <p className="bo-muted">Guest checkout uses the platform ledger fee, not the agent's network commission rate. Provider fees and exchange rates are determined at checkout.</p>
      <ErrorBox error={feeError}/>{feeError&&<button type="button" className="bo-secondary" onClick={()=>setRev(x=>x+1)}>Retry fees</button>}
      {fee&&!fee.liveCheckoutConfigured&&<div className="bo-notice">Live card checkout is not configured. You can create a link, but the recipient cannot complete a live card payment until checkout is configured.</div>}
      <form className="ao-office-form ao-office-linkform" onSubmit={create}>
        <label>Title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} placeholder="Invoice or payment title"/></label>
        <label>Currency<select value={currency} onChange={e=>setCurrency(e.target.value)}>{['USDT','USDC','BTC','ETH'].map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Crypto amount<input type="number" min="0" step="any" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount"/></label>
        <button className="ao-office-primary" disabled={Boolean(busy)||!validAmount||!fee}>{busy==='create'?'Creating…':'Create link'}</button>
      </form>
      {net!==null&&<div className="ao-link-estimate"><strong>Estimated ledger credit: {fmtAmount(net.toFixed(8))} {currency}</strong><small>Illustration if the completed gross crypto amount is {fmtAmount(amount)} {currency}. Final provider quote may differ.</small></div>}
      <ErrorBox error={error}/>{notice&&<p role="status" className="ao-office-success">{notice}</p>}
      {created&&<div className="ao-link-created"><h3>Ready to send</h3><p>{created.title||'Payment request'} · {fmtAmount(created.amount)} {created.currency}</p><LinkShare key={created.token} token={created.token} title={created.title}/></div>}
    </section>
    <ErrorBox error={loadError}/>
    {loadError?<button className="bo-secondary" onClick={()=>setRev(x=>x+1)}>Retry</button>:!data?<section className="bo-panel"><Empty>Loading your payment links…</Empty></section>:<>
      <Table title="Your payment links" rows={data.rows||[]} cols={[[ 'Title',r=><><strong>{r.title||'Payment request'}</strong><small className="bo-sub">{fmtDate(r.created_at)}</small></>],['Amount',r=>fmtAmount(r.amount)+' '+r.currency],['Status',r=><span className={'ao-office-pill'+(r.active?' ao-office-live':'')}>{r.active?'Active':'Inactive'}</span>],['Link',r=>r.active?<LinkShare key={r.token} token={r.token} title={r.title}/>:<span className="bo-muted">Disabled</span>],['Actions',r=>r.active?<button className="bo-secondary" disabled={Boolean(busy)} onClick={()=>deactivate(r.id)}>{busy===r.id?'Disabling…':'Deactivate'}</button>:null]]}/>
      <Pager page={page} total={data.total} onPage={setPage}/>
    </>}
  </>;
}
function Invites({userId,role}){
  const [url,setUrl]=useState(''),[details,setDetails]=useState(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{setUrl(siteUrl('/register?ref='+encodeURIComponent(userId)))},[userId]);
  useEffect(()=>{
    let active=true;setDetails(null);setError('');
    Promise.all([getProfileDownline(),getAffiliationFees()]).then(([downline,fees])=>{
      if(active)setDetails({count:Array.isArray(downline?.members)?downline.members.length:0,kind:downline?.kind,fees});
    }).catch(e=>{if(active)setError(e.message||'Unable to load referral progress.');});
    return()=>{active=false};
  },[revision,userId]);
  const progress=details?getReferralInviteProgress(details.count):null;
  const signupNote=role==='super_super_agent'?'Your link is for super agent signups.':role==='super_agent'?'Your link is for agent signups.':'Your link is for regular customer signups.';
  return <>
    <section className="bo-panel ao-office-invite">
      <h2>Your referral link</h2>
      <p className="bo-muted">{signupNote} Account approval and registration rules remain unchanged.</p>
      <CopyField label="Referral URL" value={url}/>
    </section>
    <section className="bo-panel">
      <h2>Card referral reward levels</h2>
      <p className="bo-muted">The existing referral program counts invitations toward reward levels. Card activation and card-spend rewards launch with the card program. These are program rates, not commission earnings of another agent.</p>
      <ErrorBox error={error}/>
      {error?<button className="bo-secondary" onClick={()=>setRevision(x=>x+1)}>Retry</button>:!progress?<Empty>Loading referral progress…</Empty>:<>
        <div className="ao-referral-metrics">
          <Metric label={details.kind==='network'?'People in your network':'Invited accounts'} value={fmtCount(details.count)}/>
          <Metric label="Your level" value={progress.current.label}/>
          <Metric label="Next unlock" value={progress.isMax?'Max level':fmtCount(progress.remaining)+' left'}/>
        </div>
        <div className="ao-referral-progress">
          <div className="ao-referral-progress-label"><strong>{progress.current.label}{progress.next?' → '+progress.next.label:''}</strong><span>{progress.isMax?'Maximum level reached':fmtCount(progress.progressCurrent)+' / '+fmtCount(progress.progressTarget)+' invitations'}</span></div>
          <progress aria-label="Progress to next referral level" value={progress.progressRatio} max={1}/>
        </div>
      </>}
      <div className="ao-referral-tiers">{REFERRAL_INVITE_TIERS.map(tier=>{
        const current=progress?.current.id===tier.id,unlocked=details&&details.count>=tier.friendsRequired;
        return <article className={'ao-referral-tier'+(current?' ao-referral-tier--current':'')} key={tier.id}>
          <div className="ao-referral-tier-title"><strong>{tier.label}</strong>{progress&&<span className="ao-office-pill">{current?'Current':unlocked?'Unlocked':'Locked'}</span>}</div>
          <small className="bo-muted">{tier.friendsRequired===0?'Starter':tier.friendsRequired+' invitations'}</small>
          <dl><div><dt>Card activation</dt><dd>{formatPct(tier.cardActivationPct)}</dd></div><div><dt>Card spend</dt><dd>{formatPct(tier.cardTransactionPct)}</dd></div><div><dt>Tier 2 program rate</dt><dd>{formatPct(tier.tier2Pct)}</dd></div></dl>
        </article>
      })}</div>
    </section>
    <section className="bo-panel">
      <h2>How referral fees work</h2>
      <p className="bo-muted">{details?.fees?.hierarchyNote||'Crypto-buy commissions are based on your role and your configured rate. Rates are separate from card referral rewards.'}</p>
      <p className="bo-muted">Your own affiliate take applies to qualifying purchases, in addition to other applicable fees. Review and change your own rate in My commissions.</p>
    </section>
  </>;
}

export default function AgentOffice({userId,email,role,displayName,initialView='overview'}){
  const superAgent=role==='super_agent'||role==='super_super_agent';
  const nav=NAV.filter(([id])=>id!=='team'||superAgent);
  const [view,setView]=useState(()=>agentView(initialView,role)),[period,setPeriod]=useState('all'),[member,setMember]=useState(''),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0),[data,setData]=useState(null),[loadedKey,setLoadedKey]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const needsReport=reportViews.includes(view);
  const reportKey=[view,period,member,page,refresh].join('|');
  useEffect(()=>{if(!needsReport)return;let active=true;setLoading(true);setError('');const params=new URLSearchParams({period,page:String(page)});if(view==='traffic'&&member)params.set('memberId',member);api('/report?'+params).then(r=>{if(active){setData(r);setLoadedKey(reportKey);setLoading(false);}}).catch(e=>{if(active){setData(null);setError(e.message||'Unable to load report');setLoadedKey(reportKey);setLoading(false);}});return()=>{active=false};},[needsReport,view,period,member,page,refresh,reportKey]);
  function navigate(id){setView(id);setMember('');setPage(0);}
  function branch(id){setView('traffic');setMember(id);setPage(0);}
  const name=nav.find(n=>n[0]===view)?.[1]||'Overview';
  const description={overview:'Track the activity of your referral network and your own earnings.',network:'Review your assigned people and open a member’s traffic report.',traffic:'Monitor buys, sells and transfers in your network — no downline commissions.',commission:'Manage your own rate and review credits to your own wallets.',team:'Manage your direct agent relationships and your branch rate.',links:'Create, copy and deactivate your own payment requests.',invites:'Share your personal referral link and track your referral reward level.'}[view];
  async function signOut(){clearPinUnlocked(userId);await createClient().auth.signOut({scope:'local'});window.location.assign('/login');}
  return <div className="bo-shell ao-office"><aside className="bo-sidebar"><Link className="bo-brand" href="/agent"><span className="bo-mark"><img src={appIcon.src} alt="" width={40} height={40} draggable={false}/></span><span>Place to All<small>AGENT OFFICE</small></span></Link><nav aria-label="Agent Office navigation">{nav.map(([id,l,icon])=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>navigate(id)}><span aria-hidden="true">{icon}</span>{l}</button>)}</nav><div className="bo-sidebar-bottom"><div className="bo-user"><span className="bo-avatar">{(displayName||email||'A').slice(0,1).toUpperCase()}</span><div><strong>{ROLE_LABEL[role]}</strong><small>{email}</small></div></div><button onClick={signOut}>Sign out</button></div></aside><main className="bo-main"><header className="bo-top"><span>Agent Office / <strong>{name}</strong></span><div className="ao-office-top-actions"><span className="ao-office-pill">{ROLE_LABEL[role]}</span><button className="bo-secondary bo-mobile-signout" onClick={signOut}>Sign out</button></div></header><div className="bo-heading"><div><h1>{name}</h1><p>{description}</p></div>{needsReport&&<div className="bo-controls"><select aria-label="Reporting period" value={period} onChange={e=>{setPeriod(e.target.value);setPage(0)}}>{periods.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><button className="bo-secondary" onClick={()=>setRefresh(x=>x+1)}>↻ Refresh</button></div>}</div>{needsReport&&<LedgerNotice/>}{needsReport&&loadedKey===reportKey&&error?<ErrorBox error={error}/>:needsReport&&(!data||loading||loadedKey!==reportKey)?<section className="bo-panel"><Empty>Loading your workspace…</Empty></section>:view==='overview'?<Overview data={data} onNavigate={navigate}/>:view==='network'?<Network members={data.members} userId={userId} onBranch={branch}/>:view==='traffic'?<Traffic data={data} member={member} onMember={v=>{setMember(v);setPage(0)}} page={page} onPage={setPage}/>:view==='commission'?<Commissions data={data} page={page} onPage={setPage}/>:view==='team'&&superAgent?<Team/>:view==='links'?<CryptoLinks userId={userId}/>:view==='invites'?<Invites userId={userId} role={role}/>:null}</main></div>
}
