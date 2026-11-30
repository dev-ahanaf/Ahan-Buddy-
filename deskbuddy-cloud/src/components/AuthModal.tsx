import { useState, type FormEvent } from 'react'
import { Lock, Mail, ShieldCheck, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface AuthModalProps {
  open: boolean
  onClose: () => void
  onAuthenticated: (message: string) => void
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needsConfirmation, setNeedsConfirmation] = useState(false)
  const [resendMsg, setResendMsg] = useState('')

  if (!open) return null

  async function handleResend() {
    if (!supabase || !email.trim()) return
    setBusy(true)
    setResendMsg('')
    try {
      const { error: err } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
      })
      if (err) throw err
      setResendMsg('Confirmation email resent. Check your inbox and Spam folder.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend confirmation email.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    setNeedsConfirmation(false)
    setResendMsg('')

    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (err) throw err
        onAuthenticated('Signed in to DeskBuddy Cloud.')
        onClose()
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: displayName.trim() || 'DeskBuddy User' },
          },
        })
        if (err) throw err
        if (data.session) {
          onAuthenticated('Account created and signed in.')
          onClose()
        } else {
          setNeedsConfirmation(true)
          setResendMsg('Account created! Check your email to confirm, or disable Confirm Email in Supabase Auth settings.')
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.'
      setError(msg)
      if (msg.toLowerCase().includes('email not confirmed')) {
        setNeedsConfirmation(true)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="confirm-modal auth-modal" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn modal-close" onClick={onClose} aria-label="Close sign in">
          <X size={16} />
        </button>
        <div className="modal-icon modal-icon-cyan">
          <ShieldCheck size={22} />
        </div>
        <h3>{mode === 'signin' ? 'Sign in to DeskBuddy Cloud' : 'Create your DeskBuddy account'}</h3>
        <p>Authenticate with Supabase to register devices, save presets, and send commands worldwide.</p>

        <div className="segmented modal-tabs">
          <button type="button" className={mode === 'signin' ? 'selected' : ''} onClick={() => setMode('signin')}>
            Sign in
          </button>
          <button type="button" className={mode === 'signup' ? 'selected' : ''} onClick={() => setMode('signup')}>
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          {mode === 'signup' && (
            <div className="field-block">
              <label>Your name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ahanaf"
              />
            </div>
          )}
          <div className="field-block">
            <label>
              <Mail size={12} /> Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div className="field-block">
            <label>
              <Lock size={12} /> Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
            />
          </div>

          {error && <div className="error-note">{error}</div>}
          {resendMsg && <div className="local-note">{resendMsg}</div>}
          {needsConfirmation && (
            <button type="button" className="outline-btn full-btn" disabled={busy} onClick={handleResend}>
              Resend confirmation email
            </button>
          )}

          <button type="submit" className="primary-btn full-btn" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  )
}
