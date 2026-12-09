import { useEffect, useRef } from 'react'
import { ChevronDown, LogOut, Repeat2 } from 'lucide-react'
import { googleSignInUrl } from '../api'
import { AccountAvatar } from './AccountAvatar'

export function AccountMenu({ email, picture, onSignOut, signingOut }) {
  const menu = useRef(null)
  const trigger = useRef(null)

  useEffect(() => {
    function dismissOutside(event) {
      if (!menu.current.contains(event.target)) menu.current.open = false
    }

    document.addEventListener('pointerdown', dismissOutside)
    return () => document.removeEventListener('pointerdown', dismissOutside)
  }, [])

  function handleEscape(event) {
    if (event.key === 'Escape' && menu.current.open) {
      menu.current.open = false
      trigger.current.focus()
    }
  }

  return (
    <details className="account-menu" ref={menu} onKeyDown={handleEscape}>
      <summary className="account-trigger" ref={trigger} aria-label="Account options">
        <AccountAvatar email={email} picture={picture} />
        <span className="dash-account-email">{email}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="account-dropdown">
        <p className="account-email">{email}</p>
        <a className="account-action" href={googleSignInUrl}><Repeat2 size={17} aria-hidden="true" />Switch account</a>
        <button className="account-action" type="button" disabled={signingOut} onClick={onSignOut}>
          <LogOut size={17} aria-hidden="true" />{signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </details>
  )
}
