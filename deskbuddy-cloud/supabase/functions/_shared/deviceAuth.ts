import { constantTimeEqual, sha256Hex } from './crypto.ts'
import { enforceRateLimit, getServiceClient } from './supabase.ts'

export interface AuthenticatedDevice {
  id: string
  user_id: string
  device_uid: string
  name: string
}

export async function authenticateDeviceRequest(
  req: Request,
  admin: ReturnType<typeof getServiceClient>,
): Promise<{ device?: AuthenticatedDevice; error?: string; status?: number }> {
  const deviceUid = req.headers.get('x-device-id')?.trim() ?? ''
  const deviceSecret = req.headers.get('x-device-secret')?.trim() ?? ''

  if (!/^[A-Za-z0-9_-]{6,48}$/.test(deviceUid) || deviceSecret.length < 16) {
    return { error: 'Invalid device credentials format.', status: 401 }
  }

  const allowed = await enforceRateLimit(admin, `device:${deviceUid}`, 60, 60)
  if (!allowed) {
    return { error: 'Rate limit exceeded for device.', status: 429 }
  }

  const { data: device, error: deviceErr } = await admin
    .from('devices')
    .select('id, user_id, device_uid, name')
    .eq('device_uid', deviceUid)
    .maybeSingle()

  if (deviceErr || !device) {
    return { error: 'Device not registered.', status: 401 }
  }

  const { data: creds, error: credErr } = await admin
    .from('device_credentials')
    .select('secret_hash, revoked_at')
    .eq('device_id', device.id)
    .maybeSingle()

  if (credErr || !creds || creds.revoked_at) {
    return { error: 'Device credentials missing or revoked.', status: 401 }
  }

  const presentedHash = await sha256Hex(deviceSecret)
  if (!constantTimeEqual(presentedHash, creds.secret_hash)) {
    return { error: 'Invalid device secret.', status: 401 }
  }

  return { device }
}
