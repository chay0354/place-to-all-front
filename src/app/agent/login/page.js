'use client';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import appIcon from '../../icon.png';
import { createClient } from '@/lib/supabase/client';
import '../../admin/backoffice.css';

export default function AgentLogin(){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{if(new URLSearchParams(window.location.search).get('denied'))setError('This workspace is only for approved agent accounts. Use wallet sign in for a customer account.');},[]);
  async function signIn(e){
    e.preventDefault();if(busy)return;setBusy(true);setError('');
    try{
      const {data,error}=await createClient().auth.signInWithPassword({email:email.trim().toLowerCase(),password});
      if(error||!data.user)throw new Error('Invalid email or password. Please try again.');
      window.location.assign('/agent');
    }catch(e){setError(e.message||'Unable to sign in.');setBusy(false);}
  }
  return <main className="bo-login"><section className="bo-login-side"><div className="bo-brand"><span className="bo-mark"><img src={appIcon.src} alt="" width={40} height={40} draggable={false}/></span><span>Place to All<small>AGENT OFFICE</small></span></div><div><p className="bo-login-kicker">AGENT WORKSPACE</p><h1>Manage your network.</h1><p>Track referral activity, review your commission credits and manage payment links in one place.</p></div><small>Agent, super agent and super super agent accounts</small></section><section className="bo-login-form"><form onSubmit={signIn}><div className="bo-login-brand"><span className="bo-mark"><img src={appIcon.src} alt="" width={40} height={40} draggable={false}/></span> Place to All · Agent Office</div><h2>Agent sign in</h2><p>Use your existing Place to All account.</p><label>Email address<input type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com"/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter password"/></label>{error&&<p role="alert" className="bo-error">{error}</p>}<button type="submit" disabled={busy}>{busy?'Signing in…':'Sign in to Agent Office'}</button><div className="bo-login-links"><Link href="/forgot-password?next=%2Fagent%2Flogin">Forgot password?</Link><Link href="/login">Wallet sign in</Link></div></form></section></main>;
}
