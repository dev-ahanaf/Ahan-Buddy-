import { useState, type FormEvent } from 'react'
import { Check, Copy, Cpu, KeyRound, Power, X } from 'lucide-react'

interface RegisterDeviceModalProps {
  open: boolean
  onClose: () => void
  onSubmit: (name: string, deviceUid: string) => Promise<{ deviceUid: string; deviceSecret: string }>
}

export function RegisterDeviceModal({ open, onClose, onSubmit }: RegisterDeviceModalProps) {
  const [name, setName] = useState('My DeskBuddy')
  const [deviceUid, setDeviceUid] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [credentials, setCredentials] = useState<{ deviceUid: string; deviceSecret: string } | null>(null)
  const [copied, setCopied] = useState(false)

  if (!open) return null

  function resetAndClose() {
    setCredentials(null)
    setError('')
    setCopied(false)
    onClose()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await onSubmit(name, deviceUid)
      setCredentials(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register device.')
    } finally {
      setBusy(false)
    }
  }

  async function copyCredentials() {
    if (!credentials) return
    const text = `DESKBUDDY_DEVICE_ID=${credentials.deviceUid}\nDESKBUDDY_DEVICE_SECRET=${credentials.deviceSecret}`
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="modal-backdrop" onClick={resetAndClose}>
      <div className="confirm-modal auth-modal" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn modal-close" onClick={resetAndClose} aria-label="Close device registration">
          <X size={16} />
        </button>

        {!credentials ? (
          <>
            <div className="modal-icon modal-icon-cyan">
              <Cpu size={22} />
            </div>
            <h3>Register a DeskBuddy</h3>
            <p>Each ESP32-S3 receives a unique Device ID and a secret token hashed server-side.</p>
            <form onSubmit={handleSubmit} className="modal-form">
              <div className="field-block">
                <label>Device name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                  required
                  placeholder="My DeskBuddy"
                />
              </div>
              <div className="field-block">
                <label>Custom Device ID (optional)</label>
                <input
                  value={deviceUid}
                  onChange={(e) => setDeviceUid(e.target.value)}
                  placeholder="Leave blank to auto-generate (e.g. db_a1b2c3...)"
                />
                <small>6–48 chars: letters, numbers, underscores or hyphens.</small>
              </div>
              {error && <div className="error-note">{error}</div>}
              <button type="submit" className="primary-btn full-btn" disabled={busy}>
                {busy ? 'Generating credentials…' : 'Register device'}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="modal-icon modal-icon-mint">
              <KeyRound size={22} />
            </div>
            <h3>Save your ESP32 credentials</h3>
            <p>
              This secret is shown <strong>only once</strong>. Copy it into your ESP32 provisioning config before closing.
            </p>
            <div className="credential-box">
              <div>
                <span>DEVICE ID</span>
                <code>{credentials.deviceUid}</code>
              </div>
              <div>
                <span>DEVICE SECRET</span>
                <code>{credentials.deviceSecret}</code>
              </div>
            </div>
            <div className="modal-actions-row">
              <button type="button" className="outline-btn" onClick={copyCredentials}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copied' : 'Copy credentials'}
              </button>
              <button type="button" className="primary-btn" onClick={resetAndClose}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export function RestartModal({
  open,
  connected,
  deviceName,
  onClose,
  onConfirm,
}: {
  open: boolean
  connected: boolean
  deviceName: string
  onClose: () => void
  onConfirm: () => void
}) {
  if (!open) return null
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-icon">
          <Power size={22} />
        </div>
        <h3>Restart {deviceName}?</h3>
        {connected ? (
          <>
            <p>
              This sends a remote reboot command to your ESP32-S3. The OLED will restart and reconnect to Wi-Fi within a few seconds.
            </p>
            <div className="modal-actions-row">
              <button className="outline-btn" onClick={onClose}>
                Cancel
              </button>
              <button className="primary-btn" onClick={onConfirm}>
                Restart now
              </button>
            </div>
          </>
        ) : (
          <>
            <p>Your device is not connected to the cloud yet, so a restart command cannot be delivered.</p>
            <button className="primary-btn" onClick={onClose}>
              Got it
            </button>
          </>
        )}
      </div>
    </div>
  )
}
