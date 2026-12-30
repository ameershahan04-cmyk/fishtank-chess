// Lichess OAuth (PKCE, no server or registration) and the Board API.
const HOST = 'https://lichess.org'
const CLIENT_ID = 'fishtank-chess'
const here = () => location.origin + location.pathname

export const token = () => localStorage.getItem('lichess-token')

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

export async function signIn() {
  const verifier = random()
  const state = random()
  sessionStorage.setItem('lichess-pkce', JSON.stringify({ verifier, state }))
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  location.assign(`${HOST}/oauth?${new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: here(),
    scope: 'board:play',
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(hash)),
    state,
  })}`)
}

let pending: Promise<boolean> | null = null
/** Finishes a sign-in if this page load is the redirect back. Runs once. */
export function finishSignIn() {
  return (pending ??= (async () => {
    const params = new URLSearchParams(location.search)
    const saved = JSON.parse(sessionStorage.getItem('lichess-pkce') ?? 'null')
    if (!saved || params.get('state') !== saved.state) return false
    sessionStorage.removeItem('lichess-pkce')
    history.replaceState(null, '', location.pathname)
    const code = params.get('code')
    if (!code) return true
    const res = await fetch(`${HOST}/api/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: saved.verifier, redirect_uri: here(), client_id: CLIENT_ID }),
    })
    if (res.ok) localStorage.setItem('lichess-token', (await res.json()).access_token)
    return true
  })())
}

export async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(HOST + path, { ...init, headers: { Authorization: `Bearer ${token()}`, ...init.headers } })
  if (res.status === 401) {
    localStorage.removeItem('lichess-token')
    throw new Error('Your Lichess sign-in expired. Sign in again.')
  }
  if (res.status === 429) throw new Error('Lichess is rate limiting. Wait a minute.')
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Lichess answered ${res.status}.`)
  return res
}

export async function signOut() {
  await api('/api/token', { method: 'DELETE' }).catch(() => {})
  localStorage.removeItem('lichess-token')
}

/** Calls `onValue` for each JSON line of a stream; blank keep-alive lines are skipped. */
export async function readLines(res: Response, onValue: (value: any) => void) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    const lines = (rest + value).split('\n')
    rest = lines.pop()!
    for (const line of lines) if (line.trim()) onValue(JSON.parse(line))
  }
}
