import { TriangleAlert } from 'lucide-react'

const verdictLabels = {
  phishing: 'Phishing',
  ham: 'Ham',
}

export function Badge({ verdict, probability }) {
  const label = verdictLabels[verdict] ?? verdict
  const isLow = verdict === 'ham' || verdict === 'Few indicators'
  return <span className={isLow ? 'badge low' : 'badge'}>{label}{verdict === 'phishing' && Number.isFinite(probability) ? ' (' + (probability * 100).toFixed(1) + '%)' : ''}</span>
}

export function Findings({ scan }) {
  const hasModelScores = typeof scan.phishing_probability === 'number'
  const findings = scan.findings ?? []

  return <section className="findings" aria-label="Scan findings">
    <div className="section-heading"><h3>Scan findings</h3><Badge verdict={scan.verdict} /></div>
    {hasModelScores && (
      <dl className="score-grid">
        <div>
          <dt>Phishing probability</dt>
          <dd>{(scan.phishing_probability * 100).toFixed(1)}%</dd>
        </div>
        <div>
          <dt>Transformer score</dt>
          <dd>{(scan.transformer_score * 100).toFixed(1)}%</dd>
        </div>
        <div>
          <dt>Metadata score</dt>
          <dd>{(scan.metadata_score * 100).toFixed(1)}%</dd>
        </div>
      </dl>
    )}
    {findings.length ? findings.map(finding => <div className="evidence" key={finding.title + finding.evidence}>
      <TriangleAlert size={18} /><div><strong>{finding.title}</strong><small><a className="evidence-link" href={"#evidence-" + finding.field}>{finding.field === 'sender' ? 'Sender' : 'Message body'}</a> · {finding.evidence}</small></div>
    </div>) : (
      <p>{hasModelScores
        ? 'No URL or sender metadata indicators were flagged in this message.'
        : 'No supporting findings in this sample. A low score cannot establish that an email is safe.'}</p>
    )}
  </section>
}
