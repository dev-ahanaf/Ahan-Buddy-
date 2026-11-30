import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { enforceRateLimit, getAuthenticatedUser, getServiceClient } from '../_shared/supabase.ts'

const ALLOWED_COMMANDS = new Set([
  'set_emotion',
  'sync_clock',
  'update_display',
  'update_personality',
  'update_weather',
  'send_notification',
  'start_timer',
  'stop_timer',
  'restart_device',
  'sync_settings',
  'restore_backup',
  'check_firmware',
])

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
    const allowed = await enforceRateLimit(admin, `cmd:${user.id}`, 45, 60)
    if (!allowed) {
      return jsonResponse({ error: 'Command rate limit exceeded. Please wait briefly.' }, 429)
    }

    const body = await req.json().catch(() => ({}))
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId : ''
    const commandType = typeof body.commandType === 'string' ? body.commandType : ''
    const payload = body.payload && typeof body.payload === 'object' ? body.payload : {}
    const expiresInSeconds = Math.min(Math.max(Number(body.expiresInSeconds) || 600, 30), 86400)

    if (!deviceId || !ALLOWED_COMMANDS.has(commandType)) {
      return jsonResponse({ error: 'Invalid deviceId or commandType.' }, 400)
    }

    const { data: device } = await admin
      .from('devices')
      .select('id, user_id')
      .eq('id', deviceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!device) {
      return jsonResponse({ error: 'Device not found or access denied.' }, 403)
    }

    // Persist relevant settings sections atomically when applicable
    const { data: currentSettings } = await admin
      .from('device_settings')
      .select('*')
      .eq('device_id', device.id)
      .maybeSingle()

    if (currentSettings) {
      const updates: Record<string, unknown> = {
        version: Number(currentSettings.version ?? 1) + 1,
        updated_at: new Date().toISOString(),
      }
      if (commandType === 'set_emotion') {
        updates.emotion_config = { ...currentSettings.emotion_config, ...payload }
      } else if (commandType === 'sync_clock' && payload.clockConfig) {
        updates.clock_config = { ...currentSettings.clock_config, ...payload.clockConfig }
      } else if (commandType === 'update_display') {
        updates.display_config = { ...currentSettings.display_config, ...payload }
      } else if (commandType === 'update_personality') {
        updates.personality_config = { ...currentSettings.personality_config, ...payload }
        if (typeof payload.robotName === 'string' && payload.robotName.trim()) {
          await admin
            .from('devices')
            .update({ name: payload.robotName.trim().slice(0, 40), updated_at: new Date().toISOString() })
            .eq('id', device.id)
        }
      } else if (commandType === 'update_weather') {
        updates.weather_config = { ...currentSettings.weather_config, ...payload }
      } else if (commandType === 'restore_backup' && payload.settings) {
        const s = payload.settings
        if (s.emotion_config) updates.emotion_config = s.emotion_config
        if (s.clock_config) updates.clock_config = s.clock_config
        if (s.display_config) updates.display_config = s.display_config
        if (s.personality_config) updates.personality_config = s.personality_config
        if (s.weather_config) updates.weather_config = s.weather_config
      }

      if (Object.keys(updates).length > 2) {
        await admin.from('device_settings').update(updates).eq('device_id', device.id)
      }
    }

    let notificationId: string | null = null
    if (commandType === 'send_notification' || commandType === 'start_timer') {
      const kind = commandType === 'start_timer'
        ? (payload.mode === 'pomodoro' ? 'pomodoro' : 'countdown')
        : (payload.kind === 'alarm' ? 'alarm' : 'message')
      const title = typeof payload.title === 'string' ? payload.title.slice(0, 60) : 'DeskBuddy Alert'
      const msgBody = typeof payload.message === 'string' ? payload.message.slice(0, 140) : ''

      const { data: notif } = await admin
        .from('notifications')
        .insert({
          device_id: device.id,
          user_id: user.id,
          kind,
          title,
          body: msgBody,
          duration_seconds: Math.min(Math.max(Number(payload.durationSeconds) || 12, 3), 3600),
          delivery_status: 'queued',
        })
        .select('id')
        .single()

      notificationId = notif?.id ?? null
    }

    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString()
    const enrichedPayload = notificationId ? { ...payload, notificationId } : payload

    const { data: cmd, error: cmdErr } = await admin
      .from('command_queue')
      .insert({
        device_id: device.id,
        user_id: user.id,
        command_type: commandType,
        payload: enrichedPayload,
        status: 'pending',
        priority: commandType === 'restart_device' ? 1 : 5,
        expires_at: expiresAt,
      })
      .select()
      .single()

    if (cmdErr || !cmd) {
      return jsonResponse({ error: cmdErr?.message ?? 'Failed to queue command.' }, 500)
    }

    return jsonResponse({ command: cmd, notificationId }, 201)
  } catch (err) {
    console.error('send-command error:', err)
    return jsonResponse({ error: 'Internal server error' }, 500)
  }
})
