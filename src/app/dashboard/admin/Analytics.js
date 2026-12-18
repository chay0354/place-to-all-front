'use client';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { adminAffiliateAnalytics } from '@/lib/api';

const TIERS=['agent','super_agent','super_super_agent'];
const ROLE_NAMES={agent:'Agent',super_agent:'Super agent',super_super_agent:'Super super agent'};
const nameOf=u=>u?.display_name||u?.username||u?.email||'Unnamed';
const num=n=>Number(n||0).toLocaleString('en-US');
function amount(n) {
  const raw=String(n??0);
  if(!/^-?\d+(\.\d+)?$/.test(raw))return raw;
  const [whole,fraction='']=raw.split('.');
  const trimmed=fraction.replace(/0+$/,'');
  const digits=trimmed.length>12?trimmed.slice(0,12)+'…':trimmed;
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(trimmed?'.'+digits:'');
}
const dayLabel=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const dateLabel=s=>new Date(s).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});

function Metric({label,value,detail}) {
  return <div className="ao-stat"><span>{label}</span><strong>{num(value)}</strong><small>{detail}</small></div>;
}
function Trend({rows}) {
  const max=Math.max(1,...rows.flatMap(r=>[Number(r.traffic_count),Number(r.commission_count)]));
  return <div className="ao-trend">
    <div className="ao-trend-legend"><span><i/> Traffic transactions</span><span><i/> Commission credits</span></div>
    {rows.length?<div className="ao-trend-rows">{rows.map(r=><div key={r.day} className="ao-trend-row"><span>{dayLabel(r.day)}</span>
      <div className="ao-trend-bars"><div><b style={{width:(100*r.traffic_count/max)+'%'}}/></div><div><b style={{width:(100*r.commission_count/max)+'%'}}/></div></div>
      <span className="ao-trend-values" aria-label={r.traffic_count+' traffic transactions and '+r.commission_count+' commission credits'}>{num(r.traffic_count)} / {num(r.commission_count)}</span>
    </div>)}</div>:<div className="ao-stat-empty">No activity during this period.</div>}
  </div>;
}

export default function Analytics({users}) {
  const [agentId,setAgentId]=useState(''),[period,setPeriod]=useState('30'),[search,setSearch]=useState('');
  const [reload,setReload]=useState(0),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const agents=useMemo(()=>users.filter(u=>!u.is_operator&&TIERS.includes(u.role)).sort((a,b)=>nameOf(a).localeCompare(nameOf(b))),[users]);
  const byId=useMemo(()=>new Map(users.map(u=>[u.id,u])),[users]);
  const currentAgent=agents.find(u=>u.id===agentId);
  const candidates=agents.filter(u=>u.id===agentId||[nameOf(u),u.email,ROLE_NAMES[u.role]].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase().trim())));
  useEffect(()=>{
    let live=true;
    setLoading(true);setError('');setData(null);
    (async()=>{try{
      const {data:{session}}=await createClient().auth.getSession();
      if(!session?.access_token)throw new Error('Session expired. Sign in again.');
      const result=await adminAffiliateAnalytics(session.user.id,agentId,period,session.access_token);
      if(!result?.summary||!Array.isArray(result.currencies))throw new Error('Unexpected analytics response.');
      if(live)setData(result);
    }catch(e){if(live)setError(e.message||'Unable to load analytics.');}
    finally{if(live)setLoading(false);}})();
    return()=>{live=false;};
  },[agentId,period,reload]);
  const who=id=>id?nameOf(byId.get(id)||{display_name:'Other account'}):'External / system';
  const s=data?.summary;
  return <section className="ao-analytics">
    <div className="ao-analytics-top"><div><h2>Traffic &amp; commissions</h2><p>Monitor ledger activity across your agent network.</p></div><button type="button" className="ao-button ao-secondary" disabled={loading} onClick={()=>setReload(v=>v+1)}>{loading?'Loading…':'Refresh'}</button></div>
    <div className="ao-analytics-filters">
      <label>Agent {agents.length>8&&<input type="search" placeholder="Find agent" value={search} onChange={e=>setSearch(e.target.value)}/>}<select value={agentId} onChange={e=>setAgentId(e.target.value)}><option value="">All agents</option>{agentId&&!currentAgent&&<option value={agentId}>Previously selected agent</option>}{candidates.map(u=><option key={u.id} value={u.id}>{nameOf(u)} · {ROLE_NAMES[u.role]}{u.email&&u.email!==nameOf(u)?' · '+u.email:''}</option>)}</select></label>
      <label>Period<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></select></label>
    </div>
    <p className="ao-analytics-scope">{agentId?'Traffic includes the selected agent and their assigned descendants. Own commission is credited to the selected agent only; team commission includes every agent in this branch.':'Traffic includes all agents and assigned descendants, with each transaction counted once. Commissions are credits to agent wallets.'} Rollups use current assignments.</p>
    {error&&<div className="ao-error" role="alert">{error}<button type="button" className="ao-text-btn" onClick={()=>setReload(v=>v+1)}>Retry</button></div>}
    {loading&&<div className="ao-stat-empty" role="status">Loading network activity…</div>}
    {!loading&&data&&<>
      <div className="ao-analytics-metrics">
        <Metric label="Traffic transactions" value={s.trafficCount} detail={num(s.buyCount)+' buys · '+num(s.sellCount)+' sells · '+num(s.transferCount)+' transfers'}/>
        <Metric label={agentId?'Own commission credits':'Commission credits'} value={s.commissionCount} detail={agentId?num(s.teamCommissionCount)+' team credits':'Credited ledger entries'}/>
        <Metric label="Agents in scope" value={s.agentCount} detail={agentId?'Selected branch':'All agent tiers'}/>
        <Metric label="Assigned customers" value={s.customerCount} detail="Current referral network"/>
      </div>
      <div className="ao-analytics-warning">Historical ledger entries can include demo or seed data; amounts are not independently verified payment revenue.{s.knownTestCount>0?' '+num(s.knownTestCount)+' entries in this period have explicit test markers.':''}</div>
      <section className="ao-analytics-block"><h3>Volume &amp; earned commission</h3><p>Amounts are shown in each ledger currency separately.</p>
        {data.currencies.length?<div className="ao-currency-grid">{data.currencies.map(c=><article className="ao-currency-card" key={c.currency}><div className="ao-currency-title"><strong>{c.currency}</strong><span>{num(c.traffic_count)} transactions</span></div><div className="ao-currency-major"><div><span>Traffic volume</span><strong title={c.traffic_volume}>{amount(c.traffic_volume)}</strong></div><div><span>{agentId?'Own commission':'Commission earned'}</span><strong title={c.commission}>{amount(c.commission)}</strong></div></div>{agentId&&<div className="ao-currency-team"><span>Team commission</span><strong title={c.team_commission}>{amount(c.team_commission)}</strong></div>}<div className="ao-currency-breakdown">{[['Buy',c.buy_volume],['Sell',c.sell_volume],['Transfer',c.transfer_volume]].map(([label,v])=><div key={label}><span>{label}</span><strong title={v}>{amount(v)}</strong></div>)}</div></article>)}</div>:<div className="ao-stat-empty">No recorded volume or commission for these filters.</div>}
      </section>
      <section className="ao-analytics-block"><h3>Activity over time</h3><p>Most recent 30 active days in this period (UTC).</p><Trend rows={data.daily||[]}/></section>
      <section className="ao-analytics-block"><h3>Recent activity</h3><p>Latest 50 traffic and commission entries for these filters.</p>
      {data.recent?.length?<div className="ao-events-scroll"><table className="ao-events-table"><thead><tr><th>Date</th><th>Activity</th><th>From</th><th>To</th><th>Amount</th></tr></thead><tbody>{data.recent.map(e=><tr key={e.id}><td>{dateLabel(e.created_at)}</td><td><span className={'ao-event-type '+(e.type==='affiliate'?'ao-event-commission':'')}>{e.type==='affiliate'?(agentId&&!e.selected_commission?'Team commission':'Commission'):e.type[0].toUpperCase()+e.type.slice(1)}</span>{e.known_test&&<small className="ao-warning-text">Test / seed</small>}</td><td>{who(e.from_user)}</td><td>{who(e.to_user)}</td><td className="ao-event-amount" title={e.amount}>{amount(e.amount)} <small>{e.currency}</small></td></tr>)}</tbody></table></div>:<div className="ao-stat-empty">No transactions found.</div>}
      </section>
    </>}
  </section>;
}
