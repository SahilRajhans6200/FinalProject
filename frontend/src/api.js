import { configureStore } from '@reduxjs/toolkit'
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'

const apiOrigin = (import.meta.env.VITE_API_ORIGIN || 'http://localhost:8000').replace(/\/$/, '')
export const googleSignInUrl = apiOrigin + '/auth/google/start'
export const googleReconnectUrl = apiOrigin + '/auth/google/start?prompt=consent'

export const sample = {
  id: 'billing',
  name: 'Workspace Billing',
  sender: 'billing@workspace-notice.example',
  subject: 'Action required: Verify your workspace',
  date: 'Dec 4',
  body: 'Hi Jamie,\n\nYour workspace access will be suspended today unless you verify your billing information. Please confirm your details using the link below.\n\nhttps://workspace-review.example/verify\n\nWorkspace Billing',
}

const sampleScan = {
  id: sample.id,
  verdict: 'Phishing indicators',
  findings: [
    { title: 'Sender domain mismatch', field: 'sender', evidence: 'workspace-notice.example' },
    { title: 'Urgent request', field: 'body', evidence: 'Your workspace access will be suspended today' },
    { title: 'Verification link uses a different domain', field: 'body', evidence: 'https://workspace-review.example/verify' },
  ],
}

export function extractErrorMessage(error, fallback) {
  return error?.data?.detail || error?.message || error?.error || fallback
}

export const api = createApi({
  baseQuery: fetchBaseQuery({ baseUrl: apiOrigin, credentials: 'include' }),
  tagTypes: ['Session', 'Inbox', 'Scans'],
  endpoints: build => ({
    session: build.query({
      query: () => '/auth/session',
      transformResponse: ({ user, gmail_connected }) =>
        user ? { account: user.email, userId: user.id, picture: user.picture, gmail: gmail_connected } : null,
      providesTags: ['Session'],
    }),
    signOut: build.mutation({
      query: () => ({ url: '/auth/logout', method: 'POST' }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled
          dispatch(api.util.resetApiState())
        } catch {
          // Leave existing state intact when logout fails
        }
      },
    }),
    inbox: build.query({
      query: () => '/fetch-gmail',
      transformResponse: response =>
        response.emails.map(email => ({
          ...email,
          subject: email.subject || '(No subject)',
          name: email.sender.split('<')[0].trim().replace(/^"|"$/g, '') || email.sender || 'Unknown sender',
          date: Number.isNaN(Date.parse(email.date))
            ? email.date
            : new Date(email.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        })),
      providesTags: ['Inbox'],
    }),
    scans: build.query({
      query: () => '/gmail/scans',
      transformResponse: response => response.scans ?? [],
      providesTags: ['Scans'],
    }),
    scan: build.mutation({
      query: messageId => ({
        url: '/gmail/scan',
        method: 'POST',
        body: { message_id: messageId },
      }),
      invalidatesTags: (_result, failure) => (failure ? [] : ['Scans']),
    }),
    sampleScan: build.query({
      queryFn: () => ({ data: sampleScan }),
    }),
  }),
})

export const store = configureStore({
  reducer: { [api.reducerPath]: api.reducer },
  middleware: defaults => defaults().concat(api.middleware),
})
