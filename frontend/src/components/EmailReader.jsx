import { ChevronLeft, ScanLine } from 'lucide-react'
import { api, extractErrorMessage, googleReconnectUrl, googleSignInUrl } from '../api'
import { EmailBody } from './EmailBody'
import { Findings } from './ScanFindings'

export function EmailReader({ message, scan, onBack }) {
  const [run, result] = api.useScanMutation()
  const scanErrorStatus = result.error?.status
  const needsAuth = scanErrorStatus === 401 || scanErrorStatus === 403

  return <article className="reader">
    <button className="button secondary mobile-back" onClick={onBack}><ChevronLeft size={16} />Back to inbox</button>
    <div className="section-heading"><h2>{message.subject}</h2></div>
    <div className="sender-line"><span className="avatar">{message.name[0]}</span><div><strong>{message.name}</strong><p id="evidence-sender">{message.sender}</p></div><time>{message.date}</time></div>
    <div className={scan?.verdict === 'phishing' ? 'scan-card is-phishing' : 'scan-card'}>
      {scan && <Findings scan={scan} />}
    <button className="button primary" disabled={result.isLoading} onClick={() => run(message.id)}>
      <ScanLine size={18} />{result.isLoading ? 'Scanning…' : scan ? 'Rescan' : 'Scan email'}
    </button>
    {result.error && (
      <div className="scan-error" role="alert">
        <p className="field-error">{extractErrorMessage(result.error, 'The scan failed. Try again.')}</p>
        {needsAuth && (
          <a className="button secondary" href={scanErrorStatus === 403 ? googleReconnectUrl : googleSignInUrl}>
            Continue with Google
          </a>
        )}
      </div>
    )}
    </div>
    <EmailBody message={message} />
  </article>
}
