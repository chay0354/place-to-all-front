'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import appIcon from '../icon.png';
import '../login/login.css';
import './verify-email.css';

export default function VerifyEmail({next,login}) {
  const router=useRouter();
  const [code,setCode]=useState('');
  const [remember,setRemember]=useState(false);
  const [email,setEmail]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const [sent,setSent]=useState(false);
  const [retryAt,setRetryAt]=useState(0);
  const [now,setNow]=useState(Date.now());
  const started=useRef(false);
  const busyRef=useRef(false);

  const go=useCallback(()=>{router.replace(next);router.refresh();},[next,router]);
  const signOut=useCallback(async()=>{
    await createClient().auth.signOut({scope:'local'});
    router.replace(login+'?next='+encodeURIComponent(next));router.refresh();
  },[login,next,router]);
  const action=useCallback(async(action,body={})=>{
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setError('');
    try {
      const res=await fetch('/api/email-mfa',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,...body}),credentials:'same-origin',cache:'no-store'
      });
      const data=await res.json();
      if(data.code==='PASSWORD_REQUIRED'){await signOut();return;}
      if(!res.ok){
        if(action==='start' && [429,503].includes(res.status))setRetryAt(Date.now()+60000);
        if(data.code==='CHALLENGE_EXPIRED')setSent(false);
        throw new Error(data.error||'Please try again.');
      }
      if(data.verified){go();return;}
      if(action==='start'){
        setSent(true);setEmail(data.email||'');setRetryAt(Date.now()+60000);setCode('');
      }
    }catch(e){setError(e.message||'Email verification is temporarily unavailable.');}
    finally{busyRef.current=false;setBusy(false);}
  },[go,signOut]);
  useEffect(()=>{if(!started.current){started.current=true;action('start');}},[action]);
  useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[]);
  const remaining=Math.max(0,Math.ceil((retryAt-now)/1000));
  return <div className="mfa-screen">
    <main className="mfa-card">
      <div className="mfa-brand"><img src={appIcon.src} width={44} height={44} alt=""/><strong>Place to All</strong></div>
      <div className="mfa-lock" aria-hidden><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg></div>
      <h1>Verify your sign-in</h1>
      <p className="mfa-sub">{sent ? <>Enter the 6-digit code sent to <strong>{email || 'your email address'}</strong>.</> : busy ? 'Checking this browser and sending a code if needed…' : 'Request a secure verification code to continue.'}</p>
      <form className="login-form" onSubmit={e=>{e.preventDefault();action('verify',{code,remember});}}>
        <label className="login-field-label" htmlFor="mfa-code">Verification code</label>
        <input className="mfa-code" id="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" value={code} maxLength={6} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} disabled={busy||!sent} required pattern="[0-9]{6}"/>
        <label className="mfa-remember"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/><span><strong>Remember this browser for 30 days</strong><small>Use only on a personal, trusted device. Your password is still required.</small></span></label>
        {error&&<div className="alert alert-error" role="alert">{error}</div>}
        <button className="login-submit" disabled={busy||!sent||code.length!==6} type="submit">{busy?'Please wait…':'Verify and sign in'}</button>
      </form>
      <button className="mfa-link" disabled={busy||remaining>0} onClick={()=>action('start')}>{remaining>0?'Send another code in '+remaining+'s':sent?'Resend code':'Send verification code'}</button>
      <button className="mfa-back" disabled={busy} onClick={signOut}>Back to sign in</button>
    </main>
  </div>;
}
