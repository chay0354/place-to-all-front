'use client';
import appIcon from '../../icon.png';
import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { isAdminOperatorEmail } from '@/lib/admin-config';
import '../backoffice.css';

export default function AdminLogin(){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function signIn(e){
    e.preventDefault(); if(busy)return;
    setError('');setBusy(true);
    try{
      if(!isAdminOperatorEmail(email))throw new Error('Use your authorized operator account.');
      const supabase=createClient();
      const {data,error}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
      if(error)throw new Error('Invalid email or password. Please try again.');
      if(!data.user?.email_confirmed_at||!isAdminOperatorEmail(data.user.email)){
        await supabase.auth.signOut({scope:'local'});throw new Error('Admin access required.');
      }
      window.location.assign('/admin');
    }catch(e){setError(e.message||'Unable to sign in.');setBusy(false);}
  }
  return <main className="bo-login"><section className="bo-login-side"><div className="bo-brand"><span className="bo-mark"><img src={appIcon.src} alt="" width={40} height={40} draggable={false}/></span><span>Place to All<small>BACK OFFICE</small></span></div><div><p className="bo-login-kicker">OPERATOR WORKSPACE</p><h1>Manage your entire platform.</h1><p>Monitor wallet activity, accounts, agent networks and operations in one secure workspace.</p></div><small>Authorized administrators only</small></section><section className="bo-login-form"><form onSubmit={signIn}><div className="bo-login-brand"><span className="bo-mark"><img src={appIcon.src} alt="" width={40} height={40} draggable={false}/></span> Place to All · Back Office</div><h2>Admin sign in</h2><p>Enter your operator credentials.</p><label>Email address<input type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com"/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter password"/></label>{error&&<p role="alert" className="bo-error">{error}</p>}<button type="submit" disabled={busy}>{busy?'Signing in…':'Sign in to Back Office'}</button><div className="bo-login-links"><Link href="/forgot-password?next=%2Fadmin%2Flogin">Forgot password?</Link><Link href="/login">Wallet sign in</Link></div></form></section></main>;
}
