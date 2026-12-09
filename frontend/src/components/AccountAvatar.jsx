import { useState } from 'react'

export function AccountAvatar({ email, picture }) {
  const [failedPicture, setFailedPicture] = useState(null)

  return <span className="avatar account-avatar" aria-hidden="true">
    {picture && picture !== failedPicture
      ? <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setFailedPicture(picture)} />
      : email.charAt(0).toUpperCase()}
  </span>
}