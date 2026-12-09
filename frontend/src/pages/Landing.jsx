import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Check, FlaskConical, Inbox, Mail, ScanLine, Search, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Brand } from '../components/Brand'
import { LandingHeader, landingLinks } from '../components/LandingHeader'
import './landing.css'

function Preview() {
  return <div className="preview" aria-label="Example phishing scan">
    <div className="landing-window" aria-hidden="true"><i /><i /><i /></div>
    <div className="preview-top"><Inbox size={17} aria-hidden="true" />Inbox — Scan Sample</div>
    <div className="preview-grid">
      <div className="preview-list">
        <div><strong>Workspace Billing</strong><small>Verify your workspace</small></div>
        <div><strong>Maya Patel</strong><small>Design review notes</small></div>
        <div><strong>Studio Digest</strong><small>Weekly project roundup</small></div>
      </div>
      <div className="preview-message">
        <div className="landing-preview-verdict"><TriangleAlert size={16} aria-hidden="true" />Phishing indicators</div>
        <div className="landing-preview-risk" aria-hidden="true" />
        <div className="evidence"><TriangleAlert size={16} aria-hidden="true" /><div><strong>Sender domain mismatch</strong><small>billing@workspace-notice.example</small></div></div>
        <ul className="landing-preview-checklist" aria-label="Example findings">
          <li><Check size={14} aria-hidden="true" />Sender domain checked</li>
          <li><Check size={14} aria-hidden="true" />Urgent language flagged</li>
        </ul>
      </div>
    </div>
  </div>
}

const features = [
  { title: 'Gmail Inbox', description: 'Connect Gmail with read-only access and browse your inbox.', icon: Inbox, tint: 'blue' },
  { title: 'AI Phishing Analysis', description: 'Scan emails from your inbox using the trained NLP and metadata models.', icon: ScanLine, tint: 'violet' },
  { title: 'Explainable Findings', description: 'See the model verdict, probability scores, and detected indicators.', icon: Search, tint: 'mint' },
  { title: 'Sample Scan', description: 'Explore a fictional email and its scan result as a guest.', icon: FlaskConical, tint: 'gold' },
]

const workflow = [
  { title: 'Connect Gmail', description: 'Sign in with Google and grant read-only Gmail access.', icon: Mail },
  { title: 'Choose an email', description: 'Open a message from your NeuroSentinel inbox.', icon: Inbox },
  { title: 'Run a scan', description: 'Check the selected message for phishing signals.', icon: ScanLine },
  { title: 'Review findings', description: 'See the verdict and any supporting evidence.', icon: ShieldCheck },
]

export function Landing() {
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (landingLinks.some(([, section]) => section === id)) {
      document.getElementById(id)?.scrollIntoView({ behavior: 'instant' })
    }
  }, [])

  return <div className="landing-page">
    <LandingHeader />
    <main>
      <section className="hero">
        <div className="hero-copy">
          <span className="landing-eyebrow"><ShieldCheck size={14} aria-hidden="true" />Real-Time Phishing Protection &amp; Explainable AI</span>
          <h1>Spot phishing.<br /><span>See the evidence.</span></h1>
          <p>Scan suspicious emails from your Gmail inbox and see the sender details, links, and language behind a verdict. Connect with read-only Gmail access through Google OAuth 2.0.</p>
          <div className="actions">
            <Link className="button primary" to="/login"><span className="landing-google-mark" aria-hidden="true">G</span>Sign in with Google</Link>
            <Link className="button secondary" to="/demo">Try a sample scan as a guest</Link>
          </div>
          <div className="landing-reassurance"><Check size={15} aria-hidden="true" />Read-only Gmail access · OAuth 2.0 · Guest demo</div>
        </div>
        <Preview />
      </section>
      <section className="landing-section landing-features" id="features" aria-labelledby="features-heading">
        <h2 className="landing-section-title" id="features-heading">Features for a safer inbox</h2>
        <p className="workflow-note">Threat analysis built into your email workflow.</p>
        <div className="feature-grid">
          {features.map(({ title, description, icon: Icon, tint }) => <article className="feature-card" key={title}>
            <span className={'icon-box feature-icon ' + tint}><Icon aria-hidden size={23} /></span>
            <h3>{title}</h3>
            <p>{description}</p>
          </article>)}
        </div>
      </section>

      <section className="landing-section workflow-strip" id="how-it-works" aria-labelledby="workflow-heading">
        <h2 className="landing-section-title" id="workflow-heading">How NeuroSentinel Works</h2>
        <p className="workflow-note">Four steps to scan an email and review the evidence.</p>
        <ol className="workflow-grid">
          {workflow.map(({ title, description, icon: Icon }, index) => <li className="workflow-step" key={title}>
            <span className="icon-box"><Icon aria-hidden size={24} /></span>
            <div><h3>{index + 1}. {title}</h3><p>{description}</p></div>
            {index < workflow.length - 1 && <span className="workflow-arrow" aria-hidden="true" />}
          </li>)}
        </ol>
      </section>

      <section className="landing-section landing-about" id="about" aria-labelledby="about-heading">
        <div>
          <h2 id="about-heading">About NeuroSentinel</h2>
          <p>NeuroSentinel helps you check emails for phishing and understand why a message was flagged. Review the evidence behind each verdict before you decide whether to trust an email.</p>
        </div>
        <div className="landing-about-aside">
          <dl className="landing-facts">
            <div><dt>Read-only</dt><dd>Gmail access</dd></div>
            <div><dt>OAuth 2.0</dt><dd>Google sign-in</dd></div>
            <div><dt>Guest</dt><dd>Sample scan</dd></div>
          </dl>
          <div className="landing-about-cta">
            <span>Ready to check an email?</span>
            <Link className="button secondary" to="/demo">Try a sample scan</Link>
            <Link className="button primary" to="/login">Sign in with Google</Link>
          </div>
        </div>
      </section>
    </main>
    <footer className="landing-footer">
      <div><Brand /><small>© 2026 NeuroSentinel Security</small></div>
      <nav aria-label="Footer">
        {landingLinks.map(([label, id]) => <a key={id} href={'#' + id}>{label}</a>)}
        <Link to="/demo">Sample scan</Link>
      </nav>
    </footer>
  </div>
}
