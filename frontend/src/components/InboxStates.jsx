import { useEffect, useState } from 'react'
import { Check, Circle, Inbox, LoaderCircle, ShieldCheck } from 'lucide-react'
import './inbox-loading.css'

function LoadingProgress({ checkingSession }) {
  const start = checkingSession ? 5 : 25
  const limit = checkingSession ? 24 : 95
  const pace = checkingSession ? 900 : 3500
  const [percent, setPercent] = useState(start)

  useEffect(() => {
    const startedAt = performance.now()
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startedAt
      const estimate = Math.min(limit, start + Math.floor((limit - start + 1) * elapsed / (elapsed + pace)))
      setPercent(estimate)
      if (estimate === limit) window.clearInterval(timer)
    }, 120)

    return () => window.clearInterval(timer)
  }, [start, limit, pace])

  return <div className="inbox-loading-progress" aria-hidden="true">
    <span className="inbox-loading-track"><span style={{ width: percent + '%' }} /></span>
    <span className="inbox-loading-percent" title="Estimated loading progress">~{percent}%</span>
  </div>
}

export function Loading({ checkingSession = false }) {
  return <main className="inbox-loading">
    <div className="inbox-loading-card" role="status">
      <div className="inbox-loading-shield" aria-hidden="true"><ShieldCheck size={30} /></div>
      <h1>{checkingSession ? 'Checking your session…' : 'Loading your inbox…'}</h1>
      <p>{checkingSession ? 'Checking your Google sign-in.' : 'Retrieving your read-only Gmail messages.'}</p>
      <div className="inbox-loading-details">
        <ul>
          <li className={checkingSession ? 'is-current' : 'is-complete'}>
            {checkingSession ? <LoaderCircle size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
            {checkingSession ? 'Checking Google sign-in' : 'Google sign-in verified'}
          </li>
          <li className={checkingSession ? undefined : 'is-current'}>
            {checkingSession ? <Circle size={12} aria-hidden="true" /> : <LoaderCircle size={16} aria-hidden="true" />}
            Load inbox messages
          </li>
        </ul>
        <LoadingProgress key={checkingSession ? 'session' : 'inbox'} checkingSession={checkingSession} />
      </div>
    </div>
  </main>
}

export function Panel({ title, children }) {
  return <div className="panel"><span className="icon-box"><Inbox /></span><h2>{title}</h2>{children}</div>
}
