import { Link } from 'react-router-dom'
import { ChevronLeft, CirclePlay, Cpu, Link2, LockKeyhole, ShieldCheck, TriangleAlert } from 'lucide-react'
import { googleSignInUrl } from '../api'
import { Brand } from '../components/Brand'
import './login.css'

export function Login() {
  const googleError = new URLSearchParams(location.search).get('error')

  return <main className="login">
    <section className="login-panel" aria-labelledby="login-title">
      <header className="login-header">
        <div className="login-brand"><Brand /><span>AI Protection</span></div>
        <Link className="back" to="/"><ChevronLeft size={14} aria-hidden="true" />Back to home</Link>
      </header>
      <div className="login-content">
        <span className="login-tag">Real-Time Email Defense</span>
        <h1 id="login-title">Sign in to NeuroSentinel</h1>
        <p>Connect your Google account to analyze phishing, spoofing, and social engineering in real time.</p>
        <div className="login-actions">
          <a className="login-action login-google" href={googleSignInUrl}><span aria-hidden="true">G</span>Continue with Google</a>
          {googleError === 'google_not_configured' && <p className="field-error" role="alert">Google sign-in needs OAuth setup on the backend before connecting your inbox.</p>}
          {googleError === 'google_sign_in' && <p className="field-error" role="alert">Google sign-in could not finish. Try again.</p>}
          <Link className="login-action login-guest" to="/demo"><CirclePlay size={17} aria-hidden="true" />Try a sample scan as a guest</Link>
        </div>
        <div className="login-switch"><a href={googleSignInUrl}>Use another Google account</a></div>
        <section className="login-privacy" id="login-privacy">
          <ShieldCheck size={21} aria-hidden="true" />
          <div>
            <h2>Strict Read-Only Access</h2>
            <p>NeuroSentinel uses Google OAuth 2.0 to read email headers and content for threat analysis.</p>
            <div className="login-privacy-tags"><span>OAuth 2.0</span><span>Read-only Gmail</span></div>
          </div>
        </section>
        <footer className="login-footer">
          <span>© 2026 NeuroSentinel Security</span>
          <a href="#login-privacy">Gmail access</a>
          <Link to="/demo">Sample scan</Link>
        </footer>
      </div>
    </section>
    <aside className="login-example" aria-labelledby="login-example-title">
      <div className="login-showcase">
        <span className="login-engine-label">Explainable Threat Engine</span>
        <h2 id="login-example-title">See why an email was flagged</h2>
        <p>Transparent AI forensics decode every malicious signal before you click.</p>
        <div className="login-threat">
          <div className="login-threat-heading">
            <TriangleAlert size={18} aria-hidden="true" />
            <strong>High-Risk Phishing Detected</strong>
            <span className="login-risk login-risk-high">99.4% Risk</span>
            <code>#NS-8841-X</code>
          </div>
          <div className="login-threat-body">
            <div className="login-threat-evidence">
              <div><TriangleAlert size={18} aria-hidden="true" /><div><strong>Sender domain mismatch</strong><code>billing@workspace-notice.example</code></div></div>
              <p>In this sample, the sender’s domain differs from the organization named in the email.</p>
            </div>
            <dl className="login-signals">
              <div><dt><LockKeyhole size={15} aria-hidden="true" />DKIM / DMARC Alignment:</dt><dd className="login-risk login-risk-warn">Failed</dd></div>
              <div><dt><Cpu size={15} aria-hidden="true" />NLP Urgency Score:</dt><dd className="login-risk login-risk-high">0.94 / 1.00</dd></div>
              <div><dt><Link2 size={15} aria-hidden="true" />Hidden Redirects:</dt><dd className="login-risk login-risk-info">2 hops masked</dd></div>
            </dl>
          </div>
        </div>
      </div>
    </aside>
  </main>
}
