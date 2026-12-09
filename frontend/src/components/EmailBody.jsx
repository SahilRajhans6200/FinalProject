import { Fragment } from 'react'

function EmailLink({ href, children }) {
  const url = URL.canParse(href) ? new URL(href) : null
  if (!url || !['http:', 'https:'].includes(url.protocol)) return children

  return <a href={url.href} target="_blank" rel="noopener noreferrer" onClick={event => {
    if (!window.confirm('Open this email link?\n\n' + url.href)) event.preventDefault()
  }}>{children}</a>
}

function linkify(text) {
  return text.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
    if (index % 2 === 0) return part
    const href = part.replace(/[.,!?;:]+$/, '')
    return <Fragment key={index}><EmailLink href={href}>{href}</EmailLink>{part.slice(href.length)}</Fragment>
  })
}

export function EmailBody({ message }) {
  return <div className="message-body" id="evidence-body">
    {message.body_parts?.length ? message.body_parts.map(({ kind, text, href }, index) => {
      if (kind === 'heading') return <h3 key={index}>{text}</h3>
      if (kind === 'emphasis') return <strong key={index}>{text}</strong>
      if (kind === 'link') return <EmailLink key={index} href={href}>{text}</EmailLink>
      return <Fragment key={index}>{linkify(text)}</Fragment>
    }) : linkify(message.body.trim().replace(/(?:\r?\n[^\S\r\n]*){3,}/g, '\n\n'))}
  </div>
}
