import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { generateRandomToken, sha256Hex } from '../_shared/crypto.ts'
import { enforceRateLimit, getAuthenticatedUser, getServiceClient } from '../_shared/supabase.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  try {
    const user = await getAuthenticatedUser(req)
    if (!user) {
      return jsonResponse({ error: 'Authentication required.' }, 401)
    }

    const admin = getServiceClient()
    const allowed = await enforceRateLimit(admin, `register:${user.id}`, 10, 60)
    if (!allowed) {
      return jsonResponse({ error: 'Too many device operations. Please wait a minute.' }, 429)
    }

    const body = await req.json().catch(() => ({}))
    const action = typeof body.action === 'string' ? body.action : 'register'

    if (action === 'rotate_secret') {
      const deviceId = typeof body.deviceId === 'string' ? body.deviceId : ''
      if (!deviceId) {
        return jsonResponse({ error: 'deviceId is required.' }, 400)
      }

      const { data: device } = await admin
        .from('devices')
        .select('id, device_uid, user_id')
        .eq('id', deviceId)
        .eq('user_id', user.id)
        .maybeSingle()

      if (!device) {
        return jsonResponse({ error: 'Device not found.' }, 404)
      }

      const newSecret = `dbc_${generateRandomToken(24)}`
      const secretHash = await sha256Hex(newSecret)

      const { error: updateErr } = await admin
        .from('device_credentials')
        .update({
          secret_hash: secretHash,
          secret_prefix: newSecret.slice(0, 10),
          last_rotated_at: new Date().toISOString(),
          revoked_at: null,
        })
        .eq('device_id', device.id)

      if (updateErr) {
        return jsonResponse({ error: updateErr.message }, 500)
      }

      return jsonResponse({
        deviceId: device.id,
        deviceUid: device.device_uid,
        deviceSecret: newSecret,
        secretPrefix: newSecret.slice(0, 10),
      })
    }

    const rawName = typeof body.name === 'string' ? body.name.trim() : 'My DeskBuddy'
    const name = rawName.slice(0, 40) || 'My DeskBuddy'
    const requestedUid = typeof body.deviceUid === 'string' ? body.deviceUid.trim() : ''
    const deviceUid = requestedUid || `db_${generateRandomToken(6)}`

    if (!/^[A-Za-z0-9_-]{6,48}$/.test(deviceUid)) {
      return jsonResponse({ error: 'Device ID must be 6-48 characters using letters, numbers, _ or -.' }, 400)
    }

    const { data: existing } = await admin
      .from('devices')
      .select('id')
      .eq('device_uid', deviceUid)
      .maybeSingle()

    if (existing) {
      return jsonResponse({ error: 'This Device ID is already registered.' }, 409)
    }

    const deviceSecret = `dbc_${generateRandomToken(24)}`
    const secretHash = await sha256Hex(deviceSecret)

    const { data: createdDevice, error: createErr } = await admin
      .from('devices')
      .insert({
        user_id: user.id,
        device_uid: deviceUid,
        name,
        hardware_profile: 'ESP32-S3 Mini N4R2',
        oled_driver: 'SSD1306 128x64',
        firmware_version: 'Not reported',
      })
      .select()
      .single()

    if (createErr || !createdDevice) {
      return jsonResponse({ error: createErr?.message ?? 'Failed to register device.' }, 500)
    }

    const { error: credErr } = await admin.from('device_credentials').insert({
      device_id: createdDevice.id,
      secret_hash: secretHash,
      secret_prefix: deviceSecret.slice(0, 10),
    })

    if (credErr) {
      await admin.from('devices').delete().eq('id', createdDevice.id)
      return jsonResponse({ error: 'Failed to store device credentials.' }, 500)
    }

    await admin.from('device_status').insert({
      device_id: createdDevice.id,
      is_online: false,
      wifi_connected: false,
      current_emotion: 'Normal',
      current_screen: 'Face',
      firmware_version: 'Not reported',
    })

    await admin.from('device_settings').insert({
      device_id: createdDevice.id,
      version: 1,
    })

    return jsonResponse({
      device: createdDevice,
      deviceUid: createdDevice.device_uid,
      deviceSecret,
      secretPrefix: deviceSecret.slice(0, 10),
    }, 201)
  } catch (err) {
    console.error('register-device error:', err)
    return jsonResponse({ error: 'Internal server error' }, 500)
  }
})
