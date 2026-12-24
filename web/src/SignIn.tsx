import { ArrowRight } from 'lucide-react'

export function SignIn({ expired }: { expired: boolean }) {
  const status = new URLSearchParams(location.search).get('signin')
  const error =
    expired || status === 'expired'
      ? 'Your session expired. Sign in again to continue.'
      : status === 'denied'
        ? 'This account does not have access. Contact your workspace administrator.'
        : status === 'failed'
          ? 'Sign-in was unsuccessful. Please try again.'
          : ''
  return (
    <main className="signin">
      <section className="panel" aria-labelledby="welcome">
        <div className="signin-header">
          <div className="brand row">
            <img src="/mark.svg" alt="" width="32" height="32" />
            OKR Planner
          </div>
        </div>
        <div className="signin-body">
          <h1 id="welcome">{status === 'out' ? 'You’re signed out' : 'Sign in to your workspace'}</h1>
          <p>Use your organization’s account to access your team’s quarterly plans.</p>
          {error && (
            <p role="alert" className="negative">
              {error}
            </p>
          )}
          <a className="button primary" href="/api/auth/login">
            Continue with SSO <ArrowRight size={17} />
          </a>
        </div>
      </section>
    </main>
  )
}
