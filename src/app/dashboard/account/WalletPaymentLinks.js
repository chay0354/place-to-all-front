'use client';

import {useEffect,useState} from 'react';
import {apiRequest,createPaymentLink} from '@/lib/api';
import {siteUrl} from '@/lib/site-url';

const currencies=['USDT','USDC','ETH','BTC'];
const feeLabel=value=>Number(value).toLocaleString('en-US',{maximumFractionDigits:6})+'%';
const amountLabel=value=>Number(value).toLocaleString('en-US',{maximumFractionDigits:8});

function ShareLink({link}) {
  const [message,setMessage]=useState('');
  const url=siteUrl('/pay/'+encodeURIComponent(link.token));
  async function copy(){
    try{await navigator.clipboard.writeText(url);setMessage('Link copied.');}
    catch{setMessage('Select the URL and copy it manually.');}
  }
  async function share(){
    try{if(navigator.share){await navigator.share({title:link.title||'Crypto payment request',url});}
      else await copy();}
    catch(e){if(e?.name!=='AbortError')setMessage('Use Copy to share the link.');}
  }
  return <>
    <div className="account-link-copy-row"><input aria-label="Payment link URL" data-allow-copy="true" readOnly onFocus={e=>e.target.select()} className="account-link-url" value={url}/><button type="button" className="account-secondary-btn" onClick={copy}>Copy</button></div>
    <button type="button" className="account-secondary-btn" style={{marginTop:8}} onClick={share}>Share link</button>
    {message&&<p className="account-form-msg" role="status">{message}</p>}
  </>;
}

export function WalletPaymentLinks({userId}){
  const [title,setTitle]=useState(''),[currency,setCurrency]=useState('USDT'),[amount,setAmount]=useState(''),[data,setData]=useState(null),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[fee,setFee]=useState(null),[feeError,setFeeError]=useState(''),[loadError,setLoadError]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[created,setCreated]=useState(null),[busy,setBusy]=useState('');
  useEffect(()=>{let active=true;setData(null);setLoadError('');apiRequest('/api/payment-links/history?page='+page,{userId,cache:'no-store'}).then(r=>{if(active)setData(r)}).catch(e=>{if(active)setLoadError(e.message||'Unable to load links.');});return()=>{active=false}},[userId,page,revision]);
  useEffect(()=>{let active=true;setFeeError('');apiRequest('/api/payment-links/fee-preview',{userId,cache:'no-store'}).then(r=>{if(active)setFee(r)}).catch(e=>{if(active)setFeeError(e.message||'Unable to load fee information.');});return()=>{active=false}},[userId,revision]);
  const valid=amount.trim()!==''&&Number.isFinite(Number(amount))&&Number(amount)>0;
  const estimate=fee&&valid?Math.max(0,Number(amount)*(1-Number(fee.ledgerFeePercent)/100)):null;
  async function create(e){
    e.preventDefault();if(busy||!valid)return;
    if(!window.confirm('Create a new payment link? This will deactivate any previous active link for your wallet.'))return;
    setBusy('create');setError('');setNotice('');setCreated(null);
    try{const row=await createPaymentLink(userId,{title:title.trim()||undefined,currency,amount:Number(amount)});if(!row?.token)throw new Error('Link created but no URL returned. Refresh your links.');setCreated(row);setTitle('');setAmount('');setNotice('Payment link created.');setPage(0);setRevision(v=>v+1);}
    catch(e){setError(e.message||'Could not create link.');}finally{setBusy('');}
  }
  async function deactivate(id){
    if(busy||!window.confirm('Deactivate this payment link? It will no longer accept new payments.'))return;
    setBusy(id);setError('');setNotice('');
    try{await apiRequest('/api/payment-links/'+encodeURIComponent(id)+'/deactivate',{userId,method:'PATCH'});setCreated(r=>r?.id===id?null:r);setNotice('Payment link deactivated.');setRevision(v=>v+1);}
    catch(e){setError(e.message||'Unable to deactivate link.');}finally{setBusy('');}
  }
  return <div className="account-subview">
    <p className="account-subview-lead">Create a fixed-amount crypto payment request for your wallet. Anyone can open the link without signing in. A new link replaces your previous active link.</p>
    <div className="account-panel">
      <form onSubmit={create}>
        <div className="form-group"><label className="form-label" htmlFor="pl-title">Title (optional)</label><input id="pl-title" className="form-input account-input" maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Invoice #12"/></div>
        <div className="form-group"><label className="form-label" htmlFor="pl-currency">Currency</label><select id="pl-currency" className="form-select account-input" value={currency} onChange={e=>setCurrency(e.target.value)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></div>
        <div className="form-group"><label className="form-label" htmlFor="pl-amount">Amount</label><input id="pl-amount" className="form-input account-input" type="number" inputMode="decimal" step="any" min="0" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="e.g. 50"/></div>
        <div className="account-info-card" style={{margin:'0 0 16px',padding:12}}>
          <div className="account-info-row"><span>Platform ledger fee</span><strong>{fee?feeLabel(fee.ledgerFeePercent):'—'}</strong></div>
          <div className="account-info-row"><span>Provider fees</span><strong>Quoted at checkout</strong></div>
          {estimate!==null&&<div className="account-info-row"><span>Estimated ledger credit</span><strong>{amountLabel(estimate)} {currency}</strong></div>}
          <p className="account-subview-lead" style={{fontSize:12,margin:'8px 0 0'}}>Provider pricing is separate. The estimate assumes the requested amount is the completed gross purchase.</p>
          {feeError&&<p role="alert" className="account-form-msg">{feeError} <button type="button" className="account-secondary-btn" onClick={()=>setRevision(v=>v+1)}>Retry</button></p>}
          {fee&&!fee.liveCheckoutConfigured&&<p className="account-form-msg">Live card checkout is not configured. The link can be created, but live card payment is unavailable until configured.</p>}
        </div>
        <button type="submit" className="account-primary-btn" disabled={Boolean(busy)||!valid}>{busy==='create'?'Creating…':'Create payment link'}</button>
      </form>
      {error&&<p className="account-form-msg" role="alert">{error}</p>}{notice&&<p className="account-form-msg" role="status">{notice}</p>}
      {created&&<div className="account-link-list"><h3 className="account-link-list-title">Ready to send</h3><div className="account-link-item"><div className="account-link-item-head"><strong>{created.title||'Payment request'}</strong><span>{created.amount} {created.currency}</span></div><ShareLink key={created.token} link={created}/></div></div>}
      <div className="account-link-list">
        <h3 className="account-link-list-title">Your payment links</h3>
        {loadError?<p role="alert" className="account-form-msg">{loadError} <button type="button" className="account-secondary-btn" onClick={()=>setRevision(v=>v+1)}>Retry</button></p>:!data?<p className="account-empty">Loading links…</p>:data.rows?.length?data.rows.map(link=><div className="account-link-item" key={link.id}>
          <div className="account-link-item-head"><strong>{link.title||'Payment request'}</strong><span>{link.amount} {link.currency} · {link.active?'Active':'Inactive'}</span></div>
          {link.active&&<><ShareLink link={link}/><button type="button" className="account-secondary-btn" style={{marginTop:8,marginLeft:8}} disabled={Boolean(busy)} onClick={()=>deactivate(link.id)}>{busy===link.id?'Deactivating…':'Deactivate'}</button></>}
        </div>):<p className="account-empty">No payment links yet.</p>}
        {data&&data.total>50&&<div className="account-link-copy-row" style={{marginTop:12}}><button type="button" className="account-secondary-btn" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><span>{page*50+1}–{Math.min((page+1)*50,data.total)} of {data.total}</span><button type="button" className="account-secondary-btn" disabled={(page+1)*50>=data.total} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
      </div>
    </div>
  </div>;
}
