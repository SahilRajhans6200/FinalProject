import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { Brand } from './Brand'

export const landingLinks = [
  ['Features', 'features'],
  ['How It Works', 'how-it-works'],
  ['About', 'about'],
]

export function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false)

  return <header className="site-header landing-header">
    <div className="landing-brand"><Brand /><span className="landing-label">AI Email Security</span></div>
    <button className="button secondary menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="landing-nav" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuOpen(!menuOpen)}>
      {menuOpen ? <X size={20} /> : <Menu size={20} />}
    </button>
    <nav id="landing-nav" className={menuOpen ? 'landing-nav is-open' : 'landing-nav'} aria-label="Landing page">
      {landingLinks.map(([label, id]) => <a key={id} href={'#' + id} onClick={() => setMenuOpen(false)}>{label}</a>)}
    </nav>
    <div className="landing-header-actions">
      <Link className="button secondary" to="/demo">Try a sample scan</Link>
      <Link className="button primary landing-sign-in" to="/login">Sign in</Link>
    </div>
  </header>
}
