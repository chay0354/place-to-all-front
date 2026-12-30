'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { getPublicPaymentLink, simulatePublicPaymentLink, getCoinbasePrice, getCoinbaseSellQuote, getMoonPayPaymentLinkUrl } from '@/lib/api';
import { BuyProviderList } from '@/components/BuyProviderList';
import { AppLoadingScreen } from '@/components/AppLoadingScreen';
import { useClientSearchParams } from '@/lib/use-query-param';

function PayLinkPageInner() {
  const params = useParams();
  const searchParams = useClientSearchParams();
  const router = useRouter();
  const token = params?.token || '';
  const thankyou = process.env.NODE_ENV !== 'production' && searchParams.get('thankyou') === '1';
  const moonpayReturn = searchParams.get('moonpay') === 'return';

  const [linkData, setLinkData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [flexAmount, setFlexAmount] = useState('');
  const [usdHint, setUsdHint] = useState(null);
  const [payErr, setPayErr] = useState('');
  const [paying, setPaying] = useState(false);
  const [moonPayLoading, setMoonPayLoading] = useState(false);
  const [moonPayErr, setMoonPayErr] = useState('');

  useEffect(() => {
    if (!token) return;
    getPublicPaymentLink(token)
      .then(setLinkData)
      .catch((e) => setLoadErr(e.message || 'Could not load payment link'));
  }, [token]);

  const fixedAmount =
    linkData?.amount != null && Number(linkData.amount) > 0 ? Number(linkData.amount) : null;
  const currency = linkData?.currency ? String(linkData.currency).toUpperCase() : '';
  const deducted = linkData?.paymentModel === 'deducted';
  const commissionLink = deducted || linkData?.paymentModel === 'additive';
  const effectiveCrypto = commissionLink ? Number(linkData.totalAmount) : fixedAmount ?? (Number(flexAmount) > 0 ? Number(flexAmount) : 0);

  useEffect(() => {
    if (!(effectiveCrypto > 0) || !currency) {
      setUsdHint(null);
      return;
    }
    getCoinbaseSellQuote(effectiveCrypto, currency, 'USD')
      .then((q) => {
        const usd = q.estimated_fiat ?? q.fiat_amount ?? q.total_fiat;
        setUsdHint(usd != null ? Number(usd) : null);
      })
      .catch(async () => {
        try {
          const { priceUsd } = await getCoinbasePrice(currency);
          setUsdHint(effectiveCrypto * priceUsd);
        } catch {
          setUsdHint(null);
        }
      });
  }, [effectiveCrypto, currency]);

  const handlePay = useCallback(async () => {
    setPayErr('');
    if (!token) {
      setPayErr('Invalid payment link.');
      return;
    }
    if (!(effectiveCrypto > 0)) {
      setPayErr(fixedAmount == null ? 'Enter an amount greater than 0.' : 'This link needs a valid amount.');
      return;
    }

    setPaying(true);
    try {
      const body = fixedAmount == null ? { amount: effectiveCrypto } : {};
      await simulatePublicPaymentLink(token, body);
      router.replace(`/pay/${encodeURIComponent(token)}?thankyou=1`);
      router.refresh();
    } catch (err) {
      setPayErr(err?.message || 'Payment failed');
    } finally {
      setPaying(false);
    }
  }, [token, effectiveCrypto, fixedAmount]);

  const handleMoonPay = useCallback(async () => {
    setMoonPayErr('');
    if (!token) {
      setMoonPayErr('Invalid payment link.');
      return;
    }
    if (!(effectiveCrypto > 0)) {
      setMoonPayErr(fixedAmount == null ? 'Enter an amount greater than 0.' : 'This link needs a valid amount.');
      return;
    }

    const cur = linkData?.currency ? String(linkData.currency).toUpperCase() : '';
    let usd = usdHint != null && Number(usdHint) > 0 ? Number(usdHint) : null;
    if (!(usd > 0) && cur) {
      try {
        const { priceUsd } = await getCoinbasePrice(cur);
        usd = effectiveCrypto * priceUsd;
      } catch {
        setMoonPayErr('Could not estimate USD for MoonPay. Try again in a moment.');
        return;
      }
    }
    if (!(usd > 0)) {
      setMoonPayErr('Could not estimate USD for this payment.');
      return;
    }

    setMoonPayLoading(true);
    const popup = typeof window !== 'undefined' ? window.open('', '_blank') : null;
    try {
      const { url } = await getMoonPayPaymentLinkUrl(token, {
        baseCurrencyAmount: usd,
        quoteCurrencyAmount: effectiveCrypto,
      });
      if (!url) {
        popup?.close();
        setMoonPayErr('MoonPay did not return a checkout URL.');
        return;
      }
      if (popup) popup.location.href = url;
      else window.location.assign(url);
    } catch (err) {
      popup?.close();
      setMoonPayErr(err?.message || 'Could not start MoonPay');
    } finally {
      setMoonPayLoading(false);
    }
  }, [token, effectiveCrypto, fixedAmount, usdHint, linkData?.currency]);

  const moonPayForLink = !!linkData && !!linkData.currency && !commissionLink;
  if (moonpayReturn) {
    return (
      <div className="app-dark" style={{ minHeight: '100vh', padding: '1.5rem' }}>
        <main style={{ maxWidth: 440, margin: '2rem auto', textAlign: 'center' }} className="auth-card">
          <div
            style={{
              width: 64,
              height: 64,
              margin: '0 auto 1.25rem',
              borderRadius: '50%',
              background: 'var(--success-muted, rgba(46, 160, 67, 0.2))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2rem',
            }}
            aria-hidden
          >
            ✓
          </div>
          <h1 className="auth-title" style={{ fontSize: '1.5rem' }}>
            Returned from MoonPay
          </h1>
          <p className="auth-sub" style={{ marginTop: '0.75rem', lineHeight: 1.5 }}>
            If you completed checkout, crypto is being sent to the recipient’s wallet address on file. Their in-app balance
            may update shortly after MoonPay confirms (webhook). You can close this tab.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1.75rem' }}>
            <Link href="/" className="btn btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', width: '100%' }}>
              Home
            </Link>
            <Link href="/login" style={{ color: 'var(--dash-accent)', fontSize: '0.9375rem' }}>
              Sign in to your wallet
            </Link>
          </div>
        </main>
      </div>
    );
  }

  if (thankyou) {
    return (
      <div className="app-dark" style={{ minHeight: '100vh', padding: '1.5rem' }}>
        <main style={{ maxWidth: 440, margin: '2rem auto', textAlign: 'center' }} className="auth-card">
          <div
            style={{
              width: 64,
              height: 64,
              margin: '0 auto 1.25rem',
              borderRadius: '50%',
              background: 'var(--success-muted, rgba(46, 160, 67, 0.2))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2rem',
            }}
            aria-hidden
          >
            ✓
          </div>
          <h1 className="auth-title" style={{ fontSize: '1.5rem' }}>
            Thank you for your payment
          </h1>
          <p className="auth-sub" style={{ marginTop: '0.75rem', lineHeight: 1.5 }}>
            Your payment was recorded successfully. The recipient has been credited in the app. The platform admin fee
            was applied. No account was required for this payment.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1.75rem' }}>
            <Link href="/" className="btn btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', width: '100%' }}>
              Home
            </Link>
            <Link href="/login" style={{ color: 'var(--dash-accent)', fontSize: '0.9375rem' }}>
              Sign in to your wallet
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-dark" style={{ minHeight: '100vh', padding: '1.5rem' }}>
      <main style={{ maxWidth: 440, margin: '2rem auto' }} className="auth-card">
        <h1 className="auth-title" style={{ fontSize: '1.35rem' }}>Pay with crypto</h1>
        {loadErr && <div className="alert alert-error" style={{ marginTop: '1rem' }}>{loadErr}</div>}
        {!loadErr && !linkData && <AppLoadingScreen fullScreen={false} className="app-loading-screen--inline" size={64} />}
        {linkData && (
          <>
            <p className="auth-sub" style={{ marginTop: '0.5rem' }}>
              {linkData.title || 'Someone requested a payment'}
            </p>
            <div className="pay-request-card">
              <div><strong>Asset:</strong> {linkData.currency}</div>
              {fixedAmount != null && (
                <div className="pay-request-line"><strong>{commissionLink?'Requested amount:':'Amount:'}</strong> {String(fixedAmount)} {linkData.currency}</div>
              )}
              {commissionLink&&<>
                <div className="pay-request-line"><strong>Agent commission ({linkData.agentFeePercent}%):</strong> {linkData.agentFeeAmount} {currency}</div>
                <div className="pay-request-line"><strong>Platform fee ({linkData.systemFeePercent}%):</strong> {linkData.systemFeeAmount} {currency}</div>
                <div className="pay-request-line" style={{borderTop:'1px solid var(--dash-border)',paddingTop:10,marginTop:10}}><strong>Total to pay:</strong> {linkData.totalAmount} {currency}</div>
                {deducted&&<div className="pay-request-line"><strong>Net amount after fees:</strong> {linkData.recipientAmount} {currency}</div>}
                <div className="auth-sub" style={{fontSize:12,marginTop:8}}>Payment provider fees and exchange rate, if applicable, are separate.</div>
              </>}
              {fixedAmount == null && (
                <div className="form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                  <label className="form-label" htmlFor="pay-flex-amount">Amount ({linkData.currency})</label>
                  <input
                    id="pay-flex-amount"
                    type="number"
                    step="any"
                    min="0"
                    className="form-input"
                    value={flexAmount}
                    onChange={(e) => setFlexAmount(e.target.value)}
                    placeholder="e.g. 25"
                  />
                </div>
              )}
              {effectiveCrypto > 0 && usdHint != null && (
                <div className="pay-request-estimate">
                  ≈{' '}
                  {usdHint.toLocaleString('en-US', { style: 'currency', currency: 'USD' })} USD (estimate)
                </div>
              )}
            </div>

            {process.env.NODE_ENV !== "production" && !deducted && <div className="alert alert-success" style={{ marginTop: '1rem', borderRadius: 12, fontSize: '0.8125rem' }}>
              Demo: tap Pay — no sign-in. We simulate a successful payment, credit the recipient, take the platform fee,
              then close this link so it cannot be reused.
            </div>}

            {commissionLink&&<div className="alert alert-error" role="status" style={{marginTop:16}}>Live payment is not available for this link yet. The commission settlement connection is not configured. No payment has been initiated.</div>}
            {moonPayForLink && (
              <p className="auth-sub" style={{ marginTop: '1rem', fontSize: '0.8125rem', lineHeight: 1.45 }}>
                Pay with card/bank via MoonPay. For EVM tokens on this link, crypto can go to the recipient’s linked
                wallet when they have one; for other assets, MoonPay will ask for the correct receiving address in checkout.
              </p>
            )}

            <div style={{ marginTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {payErr && <div className="alert alert-error">{payErr}</div>}
              {moonPayErr && <div className="alert alert-error">{moonPayErr}</div>}
              {process.env.NODE_ENV !== "production" && !deducted && <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={paying || moonPayLoading || !(effectiveCrypto > 0)}
                onClick={handlePay}
              >
                {paying ? 'Processing…' : 'Pay (simulated)'}
              </button>}
              {moonPayForLink && (
                <>
                <p className="text-muted" style={{fontSize:'0.8rem'}}>Provider estimates are not final quotes. Any platform ledger fee is separate{linkData?.ledgerFeePercent!=null ? ' ('+Number(linkData.ledgerFeePercent).toLocaleString('en-US',{maximumFractionDigits:6})+'%)' : ''}.</p>
                <BuyProviderList
                  currency={currency}
                  usdAmount={usdHint || ((currency === 'USDT' || currency === 'USDC') && effectiveCrypto > 0 ? effectiveCrypto : undefined)}
                  cryptoAmount={effectiveCrypto > 0 ? effectiveCrypto : undefined}
                  loadingProviderId={moonPayLoading ? 'moonpay' : null}
                  disabled={paying || moonPayLoading || !(effectiveCrypto > 0)}
                  onSelectProvider={(id) => {
                    if (id === 'moonpay') handleMoonPay();
                  }}
                />
                </>
              )}
            </div>
          </>
        )}
        <p style={{ marginTop: '2rem', fontSize: '0.8125rem' }}>
          <Link href="/" style={{ color: 'var(--dash-accent)' }}>← Home</Link>
        </p>
      </main>
    </div>
  );
}

export default function PayLinkPage() {
  return <PayLinkPageInner />;
}
