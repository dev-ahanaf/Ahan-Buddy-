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
    const body = await req.json().catch(() => ({}))
    const commandId = typeof body.commandId === 'string' ? body.commandId : ''
    const success = Boolean(body.success)
    const errorMessage = typeof body.errorMessage === 'string' ? body.errorMessage.slice(0, 240) : null
    const deviceResponse = body.deviceResponse && typeof body.deviceResponse === 'object' ? body.deviceResponse : null

    if (!commandId) {
      return jsonResponse({ error: 'commandId is required.' }, 400)
    }

    const { data: cmd } = await admin
      .from('command_queue')
      .select('*')
      .eq('id', commandId)
      .eq('device_id', device.id)
      .maybeSingle()

    if (!cmd) {
      return jsonResponse({ error: 'Command not found for device.' }, 404)
    }

    const nowIso = new Date().toISOString()

    if (!success && cmd.attempts < cmd.max_attempts) {
      await admin
        .from('command_queue')
        .update({
          status: 'pending',
          error_message: errorMessage ?? 'Device reported transient failure; retrying.',
        })
        .eq('id', cmd.id)

      return jsonResponse({ status: 'requeued', commandId: cmd.id })
    }

    const finalStatus = success ? 'acked' : 'failed'

    await admin
      .from('command_queue')
      .update({
        status: finalStatus,
        acked_at: nowIso,
        error_message: success ? null : (errorMessage ?? 'Execution failed on device.'),
      })
      .eq('id', cmd.id)

    await admin.from('command_history').insert({
      command_id: cmd.id,
      device_id: cmd.device_id,
      user_id: cmd.user_id,
      command_type: cmd.command_type,
      payload: cmd.payload,
      final_status: finalStatus,
      attempts: cmd.attempts,
      error_message: success ? null : (errorMessage ?? 'Execution failed on device.'),
      device_response: deviceResponse,
      created_at: cmd.created_at,
      completed_at: nowIso,
    })

    if (cmd.payload?.notificationId) {
      await admin
        .from('notifications')
        .update({
          delivery_status: success ? 'delivered' : 'failed',
          delivered_at: success ? nowIso : null,
        })
        .eq('id', cmd.payload.notificationId)
    }

    // Update live emotion/screen if device reported it in ack
    const statusPatch: Record<string, unknown> = {
      is_online: true,
      last_seen_at: nowIso,
      last_communication_at: nowIso,
      updated_at: nowIso,
    }
    if (typeof body.currentEmotion === 'string') statusPatch.current_emotion = body.currentEmotion.slice(0, 32)
    if (typeof body.currentScreen === 'string') statusPatch.current_screen = body.currentScreen.slice(0, 32)
    await admin.from('device_status').update(statusPatch).eq('device_id', device.id)

    return jsonResponse({ status: finalStatus, commandId: cmd.id })
  } catch (err) {
    console.error('device-ack error:', err)
    return jsonResponse({ error: 'Internal server error' }, 500)
  }
})
