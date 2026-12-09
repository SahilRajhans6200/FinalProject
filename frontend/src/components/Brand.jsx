import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'

export function Brand() {
  return <Link to="/" className="brand"><ShieldCheck aria-hidden />NeuroSentinel</Link>
}
