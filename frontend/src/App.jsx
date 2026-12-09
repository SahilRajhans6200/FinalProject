import { Link, Route, Routes } from 'react-router-dom'
import { Dashboard } from './pages/Dashboard'
import { Demo } from './pages/Demo'
import { Landing } from './pages/Landing'
import { Login } from './pages/Login'

export function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/login" element={<Login />} />
    <Route path="/dashboard" element={<Dashboard />} />
    <Route path="/demo" element={<Demo />} />
    <Route path="*" element={<main className="loading"><h1>Page not found</h1><Link className="button primary" to="/">Back to home</Link></main>} />
  </Routes>
}
