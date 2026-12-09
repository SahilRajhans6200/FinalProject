import { Link } from 'react-router-dom'
import { ScanLine } from 'lucide-react'
import { api, sample } from '../api'
import { Brand } from '../components/Brand'
import { Findings } from '../components/ScanFindings'

export function Demo() {
  const [run, scan] = api.useLazySampleScanQuery()
  return <><header className="site-header"><Brand /><Link className="button secondary" to="/">Back to home</Link></header>
    <main className="demo">
      <div className="section-heading"><h1>Try a sample scan</h1><span className="fixture">Sample data</span></div>
      <article className="demo-card">
        <h2>{sample.subject}</h2><p id="evidence-sender">{sample.sender}</p>
        <div className="message-body" id="evidence-body">{sample.body}</div>
        <button className="button primary" onClick={() => run()} disabled={scan.isFetching}><ScanLine size={18} />{scan.isFetching ? 'Scanning…' : scan.data ? 'Rescan sample' : 'Scan sample email'}</button>
        {scan.data && <Findings scan={scan.data} />}
      </article>
    </main>
  </>
}
