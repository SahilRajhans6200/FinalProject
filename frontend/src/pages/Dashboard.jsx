import { useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { History, Inbox, LogOut, RefreshCw, Search, TriangleAlert } from 'lucide-react'
import { api, extractErrorMessage, googleReconnectUrl, googleSignInUrl } from '../api'
import { AccountAvatar } from '../components/AccountAvatar'
import { AccountMenu } from '../components/AccountMenu'
import { Brand } from '../components/Brand'
import { EmailReader } from '../components/EmailReader'
import { Loading, Panel } from '../components/InboxStates'
import { Badge } from '../components/ScanFindings'
import './dashboard.css'

const sections = [
  { label: 'Inbox', icon: Inbox },
  { label: 'Flagged', icon: TriangleAlert },
  { label: 'Scan history', icon: History },
]

const statusOptions = [
  { value: 'All statuses', label: 'All' },
  { value: 'Unscanned', label: 'Unscanned' },
  { value: 'phishing', label: 'Phishing' },
  { value: 'ham', label: 'Ham' },
]

export function Dashboard() {
  const navigate = useNavigate()
  const session = api.useSessionQuery(undefined, { refetchOnMountOrArgChange: true })
  const connected = session.data?.gmail === true
  const account = session.data?.account
  const inbox = api.useInboxQuery(account, { skip: !connected })
  const scans = api.useScansQuery(account, { skip: !connected })
  const [signOut, signOutState] = api.useSignOutMutation()
  const [section, setSection] = useState('Inbox')
  const [selected, setSelected] = useState()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('All statuses')
  const [signOutError, setSignOutError] = useState('')
  const signOutDialog = useRef(null)

  if (session.isLoading) return <Loading checkingSession />
  if (session.isError) return <main><Panel title="Could not check your session"><button className="button secondary" onClick={session.refetch}>Retry</button></Panel></main>
  if (!session.data) return <Navigate replace to="/login" />
  if (connected && inbox.isLoading) return <Loading />

  const history = scans.currentData ?? []
  const scansById = new Map(history.map(scan => [scan.id, scan]))
  const source = inbox.currentData ?? []
  const hasAuthFailure = inbox.error?.status === 401 || inbox.error?.status === 403
  const selectedMessage = hasAuthFailure ? undefined : source.find(message => message.id === selected)
  const ordered = section === 'Scan history'
    ? history.flatMap(scan => source.filter(message => message.id === scan.id))
    : source
  const flaggedCount = source.filter(message => scansById.get(message.id)?.verdict === 'phishing').length
  const shownMessages = section === 'Flagged'
    ? ordered.filter(message => scansById.get(message.id)?.verdict === 'phishing')
    : ordered
  const query = search.trim().toLowerCase()
  const matchingMessages = shownMessages.filter(message =>
    [message.subject, message.name, message.sender].some(value => value.toLowerCase().includes(query)),
  )
  const statusCounts = new Map()
  for (const message of matchingMessages) {
    const verdict = scansById.get(message.id)?.verdict ?? 'Unscanned'
    statusCounts.set(verdict, (statusCounts.get(verdict) ?? 0) + 1)
  }
  const visible = status === 'All statuses' ? matchingMessages : matchingMessages.filter(message =>
    status === (scansById.get(message.id)?.verdict ?? 'Unscanned'),
  )

  function openSignOutDialog() {
    setSignOutError('')
    signOutDialog.current.showModal()
  }

  async function handleSignOut() {
    if (signOutState.isLoading) return
    setSignOutError('')
    try {
      await signOut().unwrap()
      navigate('/login', { replace: true })
    } catch (failure) {
      setSignOutError(extractErrorMessage(failure, 'Could not sign out. Try again.'))
    }
  }

  return <div className="dashboard">
    <dialog className="sign-out-dialog" ref={signOutDialog} aria-labelledby="sign-out-title"
      aria-describedby="sign-out-description" onCancel={event => {
        if (signOutState.isLoading) event.preventDefault()
      }}>
      <span className="icon-box" aria-hidden="true"><LogOut size={22} /></span>
      <h2 id="sign-out-title">Sign out of NeuroSentinel?</h2>
      <p id="sign-out-description">You’ll need to sign in again to access your inbox.</p>
      {signOutError && <p className="field-error" role="alert">{signOutError}</p>}
      <div className="sign-out-dialog-actions">
        <button className="button secondary" type="button" disabled={signOutState.isLoading}
          onClick={() => signOutDialog.current.close()}>Cancel</button>
        <button className="button primary" type="button" disabled={signOutState.isLoading}
          onClick={handleSignOut}>{signOutState.isLoading ? 'Signing out…' : 'Sign out'}</button>
      </div>
    </dialog>
    <header className="dash-header">
      <div className="dash-brand"><Brand /><small>AI Email Security</small></div>
      {connected && (
        <div className="dash-search">
          <label className="search">
            <Search size={17} aria-hidden="true" />
            <input aria-label="Search emails" placeholder="Search emails or senders…" value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <div className="dash-search-filters" role="group" aria-label="Quick scan filters">
            {statusOptions.filter(option => option.value !== 'All statuses').map(option => (
              <button key={option.value} type="button" aria-pressed={status === option.value}
                onClick={() => setStatus(status === option.value ? 'All statuses' : option.value)}>{option.label}</button>
            ))}
          </div>
        </div>
      )}
      <div className="dash-status">
        <strong><span className={'dash-status-dot' + (connected ? ' connected' : '')} />{connected ? 'Gmail connected' : 'Gmail disconnected'}</strong>
        {connected && <small>{flaggedCount} flagged in inbox</small>}
      </div>
      <AccountMenu key={account} email={account} picture={session.data.picture} onSignOut={openSignOutDialog}
        signingOut={signOutState.isLoading} />
    </header>
    <aside className="sidebar">
      <nav aria-label="Inbox navigation">{sections.map(({ label, icon: Icon }) => <button key={label} aria-current={section === label ? 'page' : undefined} onClick={() => { setSection(label); setSelected(undefined); setStatus('All statuses') }}><Icon size={18} />{label}{connected && label !== 'Scan history' && <span className="dash-count">{label === 'Inbox' ? source.length : flaggedCount}</span>}</button>)}</nav>
      <div className="dash-sidebar-footer">
        <div className="dash-sidebar-account">
          <div className="dash-sidebar-identity">
            <AccountAvatar email={account} picture={session.data.picture} />
            <div><strong>{account}</strong><small>{connected ? 'Gmail connected' : 'Gmail disconnected'}</small></div>
          </div>
          <div className="dash-sidebar-actions">
            <a href={googleSignInUrl}>Switch account</a>
            <button type="button" disabled={signOutState.isLoading} onClick={openSignOutDialog}>Sign out</button>
          </div>
        </div>
        {connected && <button className="button secondary" type="button" disabled={inbox.isFetching} onClick={inbox.refetch}>
          {inbox.isFetching ? 'Refreshing…' : 'Refresh inbox'}
        </button>}
      </div>
    </aside>
    {!connected ? <main className="dash-main"><Panel title="Connect Gmail"><p>Allow read-only access to open your inbox.</p><a className="button primary" href={googleReconnectUrl}>Connect Gmail</a></Panel></main> :
      <main className={'dash-main workspace' + (selectedMessage ? ' has-selection' : '')}>
        <section className="inbox">
          <div className="inbox-toolbar">
            <div className="section-heading"><div><h1>{section}</h1><p className="muted">{visible.length} {visible.length === 1 ? 'email' : 'emails'}</p></div><button className="button secondary refresh" disabled={inbox.isFetching} onClick={inbox.refetch} aria-label={inbox.isFetching ? 'Refreshing inbox' : 'Refresh inbox'}><RefreshCw size={17} className={inbox.isFetching ? 'spin' : ''} /></button></div>
            <div className="dash-filters" role="group" aria-label="Filter by scan status">
              {statusOptions.map(option => <button key={option.value} type="button" aria-pressed={status === option.value} onClick={() => setStatus(option.value)}>{option.label} ({option.value === 'All statuses' ? matchingMessages.length : (statusCounts.get(option.value) ?? 0)})</button>)}
            </div>
          </div>
          {hasAuthFailure ? (
            <Panel title={inbox.error.status === 401 ? 'Google session expired' : 'Gmail access is unavailable'}>
              <p>{extractErrorMessage(inbox.error, 'Sign in with Google to continue.')}</p>
              <a className="button primary" href={inbox.error.status === 403 ? googleReconnectUrl : googleSignInUrl}>Continue with Google</a>
            </Panel>
          ) : inbox.isError && !source.length ? (
            <Panel title="Could not load inbox">
              <p>{extractErrorMessage(inbox.error, 'Gmail could not load your inbox.')}</p>
              <button className="button secondary" disabled={inbox.isFetching} onClick={inbox.refetch}>{inbox.isFetching ? 'Retrying…' : 'Retry'}</button>
            </Panel>
          ) : (
            <>
              {inbox.isError && (
                <div className="inbox-alert" role="alert">
                  <span>{extractErrorMessage(inbox.error, 'Could not refresh inbox.')}</span>
                  <button className="button secondary" disabled={inbox.isFetching} onClick={inbox.refetch}>
                    {inbox.isFetching ? 'Retrying…' : 'Retry'}
                  </button>
                </div>
              )}
              {!visible.length ? (
                <Panel title={source.length ? 'No matching emails' : 'Your inbox is empty'}>
                  {!source.length && <p>No messages were found in your Gmail inbox.</p>}
                </Panel>
              ) : (
                visible.map(message => {
                  const scan = scansById.get(message.id)
                  return <button className={scan?.verdict === 'phishing' ? 'email-row is-phishing' : 'email-row'} key={message.id} aria-pressed={selected === message.id} onClick={() => setSelected(message.id)}>
                    <span className="avatar">{message.name[0]}</span>
                    <span className="row-text"><strong>{message.name}</strong><span>{message.subject}</span>{message.body && <small>{message.body}</small>}{scan && <Badge verdict={scan.verdict} probability={scan.phishing_probability} />}</span>
                    <time>{message.date}</time>
                  </button>
                })
              )}
            </>
          )}
        </section>
        <div className="reader-pane">{selectedMessage ? <EmailReader key={selected} message={selectedMessage} scan={scansById.get(selected)} onBack={() => setSelected(undefined)} /> : <Panel title="Select an email"><p>Open a message to read it and review scan findings.</p></Panel>}</div>
      </main>}
  </div>
}
