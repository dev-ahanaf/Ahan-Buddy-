import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { authenticateDeviceRequest } from '../_shared/deviceAuth.ts'
import { getServiceClient } from '../_shared/supabase.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  try {
    const admin = getServiceClient()
    const auth = await authenticateDeviceRequest(req, admin)
    if (!auth.device) {
      return jsonResponse({ error: auth.error ?? 'Unauthorized' }, auth.status ?? 401)
    }

    const device = auth.device
    const nowIso = new Date().toISOString()
    const body = await req.json().catch(() => ({}))

    // 1. Expire stale pending/dispatched commands and archive them
    const { data: expiredCommands } = await admin
      .from('command_queue')
      .select('*')
      .eq('device_id', device.id)
      .in('status', ['pending', 'dispatched'])
      .lt('expires_at', nowIso)

    if (expiredCommands && expiredCommands.length > 0) {
      const expiredIds = expiredCommands.map((c) => c.id)
      await admin
        .from('command_queue')
        .update({ status: 'expired', error_message: 'Command expired before device acknowledgement.' })
        .in('id', expiredIds)

      await admin.from('command_history').insert(
        expiredCommands.map((c) => ({
          command_id: c.id,
          device_id: c.device_id,
          user_id: c.user_id,
          command_type: c.command_type,
          payload: c.payload,
          final_status: 'expired',
          attempts: c.attempts,
          error_message: 'Command expired before device acknowledgement.',
          created_at: c.created_at,
          completed_at: nowIso,
        })),
      )

      for (const c of expiredCommands) {
        if (c.payload?.notificationId) {
          await admin
            .from('notifications')
            .update({ delivery_status: 'expired' })
            .eq('id', c.payload.notificationId)
        }
      }
    }

    // 2. Update device_status from heartbeat
    const statusUpdate: Record<string, unknown> = {
      is_online: true,
      last_seen_at: nowIso,
      last_communication_at: nowIso,
      wifi_connected: typeof body.wifiConnected === 'boolean' ? body.wifiConnected : true,
      updated_at: nowIso,
    }
    if (typeof body.wifiSsid === 'string') statusUpdate.wifi_ssid = body.wifiSsid.slice(0, 64)
    if (typeof body.wifiRssi === 'number') statusUpdate.wifi_rssi = Math.round(body.wifiRssi)
    if (typeof body.ipAddress === 'string') statusUpdate.ip_address = body.ipAddress.slice(0, 45)
    if (typeof body.currentEmotion === 'string') statusUpdate.current_emotion = body.currentEmotion.slice(0, 32)
    if (typeof body.currentScreen === 'string') statusUpdate.current_screen = body.currentScreen.slice(0, 32)
    if (typeof body.uptimeSeconds === 'number') statusUpdate.uptime_seconds = Math.max(0, Math.floor(body.uptimeSeconds))
    if (typeof body.firmwareVersion === 'string') {
      const fw = body.firmwareVersion.slice(0, 32)
      statusUpdate.firmware_version = fw
      await admin.from('devices').update({ firmware_version: fw, updated_at: nowIso }).eq('id', device.id)
    }
    if (typeof body.freeHeap === 'number') statusUpdate.free_heap = Math.max(0, Math.floor(body.freeHeap))
    if (typeof body.lastError === 'string') statusUpdate.last_error = body.lastError.slice(0, 200)

    await admin
      .from('device_status')
      .upsert({ device_id: device.id, ...statusUpdate }, { onConflict: 'device_id' })

    // 3. Check due reminders and promote them to commands
    const { data: dueReminders } = await admin
      .from('reminders')
      .select('*')
      .eq('device_id', device.id)
      .eq('enabled', true)
      .lte('scheduled_for', nowIso)
      .is('triggered_at', null)
      .limit(5)

    if (dueReminders && dueReminders.length > 0) {
      for (const rem of dueReminders) {
        const { data: notif } = await admin
          .from('notifications')
          .insert({
            device_id: device.id,
            user_id: device.user_id,
            kind: rem.kind === 'alarm' ? 'alarm' : 'message',
            title: rem.title,
            body: rem.message || rem.title,
            duration_seconds: 15,
            delivery_status: 'queued',
          })
          .select('id')
          .single()

        await admin.from('command_queue').insert({
          device_id: device.id,
          user_id: device.user_id,
          command_type: 'send_notification',
          payload: {
            kind: rem.kind,
            title: rem.title,
            message: rem.message || rem.title,
            durationSeconds: 15,
            notificationId: notif?.id ?? null,
          },
          status: 'pending',
          priority: 2,
          expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        })

        if (rem.repeat_rule === 'daily') {
          const next = new Date(new Date(rem.scheduled_for).getTime() + 24 * 60 * 60 * 1000).toISOString()
          await admin.from('reminders').update({ scheduled_for: next }).eq('id', rem.id)
        } else {
          await admin.from('reminders').update({ triggered_at: nowIso, enabled: false }).eq('id', rem.id)
        }
      }
    }

    // 4. Fetch pending commands (or retryable dispatched commands)
    const { data: commands } = await admin
      .from('command_queue')
      .select('id, command_type, payload, attempts, max_attempts, created_at')
      .eq('device_id', device.id)
      .eq('status', 'pending')
      .gte('expires_at', nowIso)
      .order('priority', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(5)

    if (commands && commands.length > 0) {
      for (const cmd of commands) {
        await admin
          .from('command_queue')
          .update({
            status: 'dispatched',
            dispatched_at: nowIso,
            attempts: Number(cmd.attempts ?? 0) + 1,
          })
          .eq('id', cmd.id)

        if (cmd.payload?.notificationId) {
          await admin
            .from('notifications')
            .update({ delivery_status: 'dispatched' })
            .eq('id', cmd.payload.notificationId)
        }
      }
    }

    // 5. Return settings if ESP32's settingsVersion is behind
    const knownVersion = typeof body.settingsVersion === 'number' ? body.settingsVersion : 0
    const { data: settings } = await admin
      .from('device_settings')
      .select('*')
      .eq('device_id', device.id)
      .maybeSingle()

    const settingsPayload = settings && settings.version > knownVersion ? settings : null

    return jsonResponse({
      serverTimeUtc: nowIso,
      serverEpoch: Math.floor(Date.now() / 1000),
      commands: commands ?? [],
      settings: settingsPayload,
    })
  } catch (err) {
    console.error('device-poll error:', err)
    return jsonResponse({ error: 'Internal server error' }, 500)
  }
})
