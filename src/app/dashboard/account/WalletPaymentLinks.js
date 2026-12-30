'use client';

import {useEffect,useState} from 'react';
import {apiRequest} from '@/lib/api';
import {siteUrl} from '@/lib/site-url';
import './payment-links.css';

const currencies=['USDT','USDC','ETH','BTC'];
const feeLabel=value=>Number(value).toLocaleString('en-US',{maximumFractionDigits:6})+'%';
const amountLabel=value=>value==null?'Any amount':Number(value).toLocaleString('en-US',{maximumFractionDigits:8});
const validCommission=(v,max)=>/^\d+(?:\.\d{1,2})?$/.test(v)&&Number(v)>=0&&Number(v)<=max;
const endpoints={wallet:'/api/payment-links',agent:'/api/agent-office/links',admin:'/api/admin/payment-links'};
const statuses={
  waiting:['Awaiting payment','waiting','No checkout has been confirmed yet.'],
  checkout_opened:['Checkout opened','checkout_opened','Checkout requested; payment is not confirmed.'],
  processing:['Processing','processing','Provider activity recorded; awaiting settlement confirmation.'],
  paid:['Paid','paid','Provider payment and ledger credit confirmed.'],
  partial_payment:['Partial payment','partial_payment','A verified payment was recorded for less than the requested amount.'],
  failed:['Payment failed','failed','A payment attempt failed. An active link can be retried.'],
  cancelled:['Cancelled','cancelled','The owner deactivated this request.'],
  replaced:['Replaced','replaced','A newer request replaced this link.'],
  closed:['Complete','closed','Request is no longer active; payment has not been verified.'],
  test_payment:['Test payment','test_payment','A demo ledger entry, not a real payment.'],
  recorded:['Payment recorded','recorded','A ledger entry exists, but verified provider settlement is unavailable.'],
  unavailable:['Checkout unavailable','unavailable','Live commission settlement is not configured.'],
};
// Match Postgres round(numeric,8) exactly, without binary float tie errors.
function deductedQuote(amount,rate,systemRate) {
  if(!/^\d+(?:\.\d{1,8})?$/.test(amount)||Number(amount)<=0||Number(amount)>1e7||!validCommission(rate,6))return null;
  const [whole,frac='']=amount.split('.');
  const units=BigInt(whole)*100000000n+BigInt(frac.padEnd(8,'0'));
  const cut=bps=>(units*BigInt(bps)+5000n)/10000n;
  if(!Number.isFinite(Number(systemRate)))return null;
  const agent=cut(Math.round(Number(rate)*100)),system=cut(Math.round(Number(systemRate)*100));
  const n=u=>Number(u)/1e8;
  return {principal:n(units),agent:n(agent),system:n(system),total:n(units),recipient:n(units-agent-system)};
}
function Snapshot({link}) {
  return link.agent_fee_bps!=null?<div className="pl-snapshot">
    <span>Agent commission <strong>{feeLabel(Number(link.agent_fee_bps)/100)} · {amountLabel(link.agent_fee_amount)} {link.currency}</strong></span>
    <span>Platform fee <strong>{feeLabel(Number(link.system_fee_bps)/100)} · {amountLabel(link.system_fee_amount)} {link.currency}</strong></span>
    <span>Customer total <strong>{amountLabel(link.total_amount)} {link.currency}</strong></span>
    {link.commission_mode==='deducted'&&<span>Net amount after fees <strong>{amountLabel(link.recipient_amount)} {link.currency}</strong></span>}
  </div>:null;
}
function Status({link}) {
  const [label,tone,detail]=statuses[link.payment_status]||statuses[link.active?'waiting':'closed'];
  return <span className={'pl-status pl-status--'+tone} title={detail} aria-label={label+': '+detail}><i aria-hidden="true"/>{label}</span>;
}
function formatDate(value) {
  if(!value)return '';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'':date.toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});
}
function ShareLink({link}) {
  const [message,setMessage]=useState('');
  const url=siteUrl('/pay/'+encodeURIComponent(link.token));
  async function copy(){
    try{await navigator.clipboard.writeText(url);setMessage('Link copied.');}
    catch{setMessage('Select the URL and copy it manually.');}
  }
  async function share(){
    try{if(navigator.share)await navigator.share({title:link.title||'Crypto payment request',url});else await copy();}
    catch(e){if(e?.name!=='AbortError')setMessage('Use Copy to share the link.');}
  }
  return <>
    <div className="account-link-copy-row"><input aria-label="Payment link URL" data-allow-copy="true" readOnly onFocus={e=>e.target.select()} className="account-link-url" value={url}/><button type="button" className="account-secondary-btn" onClick={copy}>Copy</button></div>
    <button type="button" className="account-secondary-btn" style={{marginTop:8}} onClick={share}>Share link</button>
    {message&&<p className="account-form-msg" role="status">{message}</p>}
  </>;
}
function LinkRow({link,office,busy,onDeactivate}) {
  return <div className="account-link-item pl-request">
    <div className="pl-request-head"><div><strong>{link.title||'Payment request'}</strong><small>{formatDate(link.created_at)}</small></div><Status link={link}/></div>
    <div className="pl-amount">{amountLabel(link.amount)} {link.currency}{!link.active&&link.payment_status==='processing'&&<small> · Link closed to new payments</small>}</div>
    {office&&<Snapshot link={link}/>}
    {link.last_payment_at&&<p className="pl-date">Last recorded payment: {formatDate(link.last_payment_at)}</p>}
    {link.active&&<><ShareLink link={link}/>{onDeactivate&&<button type="button" className="account-secondary-btn pl-cancel" disabled={Boolean(busy)} onClick={()=>onDeactivate(link.id)}>{busy===link.id?'Cancelling…':'Cancel request'}</button>}</>}
  </div>;
}

// These explicit entry points are used by separate authenticated workspaces.
export function WalletPaymentLinks({userId}) {return <PaymentLinks userId={userId} mode="wallet"/>;}
export function OfficePaymentLinks({userId,administrator=false}) {return <PaymentLinks userId={userId} mode={administrator?'admin':'agent'}/>;}

function PaymentLinks({userId,mode}) {
  const office=mode!=='wallet',base=endpoints[mode];
  const [title,setTitle]=useState(''),[currency,setCurrency]=useState('USDT'),[amount,setAmount]=useState(''),[commission,setCommission]=useState('0'),[data,setData]=useState(null),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[fee,setFee]=useState(null),[feeError,setFeeError]=useState(''),[loadError,setLoadError]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[created,setCreated]=useState(null),[busy,setBusy]=useState(''),[refreshing,setRefreshing]=useState(false);
  useEffect(()=>{
    let active=true,loading=false;
    const load=async()=>{
      if(loading)return;loading=true;if(active)setRefreshing(true);
      try{const r=await apiRequest(base+'/history?page='+page,{userId,cache:'no-store'});if(active){setData(r);setLoadError('');}}
      catch(e){if(active)setLoadError(e.message||'Unable to load requests.');}
      finally{loading=false;if(active)setRefreshing(false);}
    };
    load();
    const timer=setInterval(()=>{if(document.visibilityState==='visible')load()},20000);
    return()=>{active=false;clearInterval(timer)};
  },[base,userId,page,revision]);
  useEffect(()=>{let active=true;setFeeError('');apiRequest(base+'/fee-preview',{userId,cache:'no-store'}).then(r=>{if(active)setFee(r)}).catch(e=>{if(active)setFeeError(e.message||'Unable to load fee information.');});return()=>{active=false}},[base,userId,revision]);
  const officeAllowed=office&&fee?.canSetAgentCommission===true;
  const deductionReady=officeAllowed&&fee?.commissionCalculation==='deducted';
  const quote=deductionReady?deductedQuote(amount,commission,fee.commissionSystemFeePercent):null;
  const basicValid=/^\d+(?:\.\d{1,18})?$/.test(amount)&&Number.isFinite(Number(amount))&&Number(amount)>0&&Number(amount)<1e18;
  const valid=!!fee&&basicValid&&(!office||(officeAllowed&&Boolean(quote)));
  const rows=(data?.rows||[]).filter(link=>office?(link.agent_fee_bps!=null):(link.agent_fee_bps==null));
  async function create(e){
    e.preventDefault();if(busy||!valid)return;
    if(!window.confirm('Create a new '+(office?'office':'wallet')+' payment link? Any previous active request in this section will be replaced. Links in the other workspace remain unchanged.'))return;
    setBusy('create');setError('');setNotice('');setCreated(null);
    try{
      const row=await apiRequest(base,{userId,method:'POST',body:JSON.stringify({title:title.trim()||undefined,currency,amount,...(office?{agentFeePercent:commission,commissionCalculation:'deducted'}:{})})});
      if(!row?.token)throw new Error('Link created but no URL returned. Refresh your requests.');
      setCreated(row);setTitle('');setAmount('');setNotice('Payment link created.');setPage(0);setRevision(v=>v+1);
    }catch(e){setError(e.message||'Could not create link.');}finally{setBusy('');}
  }
  async function deactivate(id){
    if(busy||!window.confirm('Cancel this payment request? New payments will no longer be accepted. Any payment already in progress may still complete.'))return;
    setBusy(id);setError('');setNotice('');
    try{await apiRequest(base+'/'+encodeURIComponent(id)+'/deactivate',{userId,method:'PATCH'});setCreated(r=>r?.id===id?null:r);setNotice('Payment request cancelled.');setRevision(v=>v+1);}
    catch(e){setError(e.message||'Unable to cancel request.');}finally{setBusy('');}
  }
  const latestCreated=created&&(rows.find(r=>r.id===created.id)||created);
  return <div className={'account-subview pl-workspace'+(office?' ao-office-wallet-links pl-office':'')}>
    <p className="account-subview-lead">{office?'Create a payment request for your own wallet with the agent commission and platform fee deducted from the requested amount.':'Create a simple payment link to receive crypto in your own wallet. No agent commission applies.'}</p>
    <div className="account-panel pl-form-panel">
      <form onSubmit={create}>
        <div className="form-group"><label className="form-label" htmlFor="pl-title">Title (optional)</label><input id="pl-title" className="form-input account-input" maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Invoice #12"/></div>
        <div className="pl-amount-fields">
          <div className="form-group"><label className="form-label" htmlFor="pl-amount">Amount</label><input id="pl-amount" className="form-input account-input" type="number" inputMode="decimal" step="any" min="0" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="e.g. 50"/></div>
          <div className="form-group"><label className="form-label" htmlFor="pl-currency">Currency</label><select id="pl-currency" className="form-select account-input" value={currency} onChange={e=>setCurrency(e.target.value)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></div>
        </div>
        {office&&<div className="form-group">
          <label className="form-label" htmlFor="pl-commission">Your commission (%)</label>
          <input id="pl-commission" type="number" inputMode="decimal" min="0" max={fee?.maxAgentCommissionPercent??6} step="0.01" required className="form-input account-input" value={commission} onChange={e=>setCommission(e.target.value)}/>
          <p className="account-subview-lead pl-note">Choose 0–6% for this request. Your commission and the platform fee are both deducted from the amount paid. This does not change your network commission.</p>
          {commission!==''&&!validCommission(commission,6)&&<p className="account-form-msg" role="alert">Enter 0–6% with up to two decimal places.</p>}
          {basicValid&&deductionReady&&!quote&&validCommission(commission,6)&&<p className="account-form-msg" role="alert">Use an amount up to 10,000,000 with up to eight decimal places.</p>}
        </div>}
        {office&&deductionReady?<div className="account-info-card pl-info">
          <div className="account-info-row"><span>Requested amount</span><strong>{quote?amountLabel(quote.principal)+' '+currency:'—'}</strong></div>
          <div className="account-info-row"><span>Your commission</span><strong>{quote?amountLabel(quote.agent)+' '+currency:'—'}</strong></div>
          <div className="account-info-row"><span>Platform fee ({feeLabel(fee.commissionSystemFeePercent)})</span><strong>{quote?amountLabel(quote.system)+' '+currency:'—'}</strong></div>
          <div className="account-info-row"><strong>Customer total</strong><strong>{quote?amountLabel(quote.total)+' '+currency:'—'}</strong></div>
          <div className="account-info-row"><strong>Net amount after all fees</strong><strong>{quote?amountLabel(quote.recipient)+' '+currency:'—'}</strong></div>
          <p className="account-subview-lead pl-note">Amounts are fixed at creation. Provider charges are quoted separately.</p>
          {!fee.commissionLiveCheckoutConfigured&&<p className="pl-warning" role="status">Live commission checkout is not configured yet. You can create and share requests, but customers cannot pay them live.</p>}
        </div>:null}
        {!office&&fee&&!fee.liveCheckoutConfigured&&<p className="pl-warning" role="status">Live card checkout is not configured.</p>}
        {!fee&&!feeError&&<p className="account-form-msg">Loading payment settings…</p>}
        {feeError&&<p role="alert" className="account-form-msg">{feeError} <button type="button" className="account-secondary-btn" onClick={()=>setRevision(v=>v+1)}>Retry</button></p>}
        {office&&fee&&!officeAllowed&&<p role="alert" className="account-form-msg">Commission payment requests require Agent Office access.</p>}
        {officeAllowed&&!deductionReady&&<p role="alert" className="account-form-msg">Fee settings are updating. <button type="button" className="account-secondary-btn" onClick={()=>setRevision(v=>v+1)}>Refresh</button></p>}
        <button type="submit" className="account-primary-btn" disabled={Boolean(busy)||!valid}>{busy==='create'?'Creating…':'Create payment link'}</button>
      </form>
      {error&&<p className="account-form-msg" role="alert">{error}</p>}{notice&&<p className="account-form-msg" role="status">{notice}</p>}
      {latestCreated&&latestCreated.active&&<div className="account-link-list"><h3 className="account-link-list-title">Ready to send</h3><LinkRow link={latestCreated} office={office}/></div>}
    </div>
    <section className="account-panel pl-history">
      <div className="pl-history-head"><h3 className="account-link-list-title">Payment requests</h3><button type="button" className="account-secondary-btn" disabled={refreshing} onClick={()=>setRevision(v=>v+1)}>{refreshing?'Refreshing…':'Refresh'}</button></div>
      {loadError&&<p role="alert" className="account-form-msg">{loadError}{data?' · Showing last loaded requests.':''}</p>}
      {!data&&!loadError?<p className="account-empty">Loading requests…</p>:rows.length?rows.map(link=><LinkRow key={link.id} link={link} office={office} busy={busy} onDeactivate={deactivate}/>):!loadError&&<p className="account-empty">No payment requests yet.</p>}
      {data&&data.total>50&&<div className="account-link-copy-row" style={{marginTop:12}}><button type="button" className="account-secondary-btn" disabled={page===0||refreshing} onClick={()=>{setData(null);setPage(p=>p-1)}}>Previous</button><span>{page*50+1}–{Math.min((page+1)*50,data.total)} of {data.total}</span><button type="button" className="account-secondary-btn" disabled={(page+1)*50>=data.total||refreshing} onClick={()=>{setData(null);setPage(p=>p+1)}}>Next</button></div>}
    </section>
  </div>;
}
