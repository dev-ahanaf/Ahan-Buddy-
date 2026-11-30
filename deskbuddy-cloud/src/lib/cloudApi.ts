import { supabase } from './supabase'
import type {
  CommandQueueRecord,
  DeviceRecord,
  DeviceSettingsRecord,
  DeviceStatusRecord,
  EmotionPresetRecord,
  FirmwareVersionRecord,
  NotificationRecord,
  ReminderRecord,
  WeatherSnapshot,
} from '../types'

export async function fetchOpenMeteoWeather(city: string): Promise<{
  snapshot: WeatherSnapshot
  latitude: number
  longitude: number
}> {
  const geo = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
  )
  if (!geo.ok) throw new Error('Could not reach the location service.')
  const geoData = await geo.json()
  const place = geoData.results?.[0]
  if (!place) throw new Error(`No matching city found for "${city}".`)

  const forecast = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`,
  )
  if (!forecast.ok) throw new Error('Could not retrieve weather data.')
  const data = await forecast.json()
  const current = data.current
  const code = Number(current.weather_code)
  const description =
    code === 0
      ? 'Clear sky'
      : code <= 3
        ? 'Partly cloudy'
        : code <= 48
          ? 'Foggy'
          : code <= 67
            ? 'Rain'
            : code <= 77
              ? 'Snow'
              : code <= 82
                ? 'Rain showers'
                : code <= 86
                  ? 'Snow showers'
                  : 'Thunderstorm'

  return {
    latitude: Number(place.latitude),
    longitude: Number(place.longitude),
    snapshot: {
      cityName: String(place.name),
      temperature: Math.round(current.temperature_2m),
      humidity: Math.round(current.relative_humidity_2m),
      wind: Math.round(current.wind_speed_10m),
      description,
      updatedAt: new Date().toLocaleTimeString(),
    },
  }
}

export async function loadUserDevices(): Promise<DeviceRecord[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('devices')
    .select('*')
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as DeviceRecord[]
}

export async function loadDeviceBundle(deviceId: string): Promise<{
  status: DeviceStatusRecord | null
  settings: DeviceSettingsRecord | null
  commands: CommandQueueRecord[]
  notifications: NotificationRecord[]
  reminders: ReminderRecord[]
}> {
  if (!supabase) {
    return { status: null, settings: null, commands: [], notifications: [], reminders: [] }
  }

  const [statusRes, settingsRes, commandsRes, notifRes, remindersRes] = await Promise.all([
    supabase.from('device_status').select('*').eq('device_id', deviceId).maybeSingle(),
    supabase.from('device_settings').select('*').eq('device_id', deviceId).maybeSingle(),
    supabase.from('command_queue').select('*').eq('device_id', deviceId).order('created_at', { ascending: false }).limit(12),
    supabase.from('notifications').select('*').eq('device_id', deviceId).order('created_at', { ascending: false }).limit(15),
    supabase.from('reminders').select('*').eq('device_id', deviceId).order('scheduled_for', { ascending: true }).limit(20),
  ])

  return {
    status: (statusRes.data as DeviceStatusRecord | null) ?? null,
    settings: (settingsRes.data as DeviceSettingsRecord | null) ?? null,
    commands: (commandsRes.data as CommandQueueRecord[]) ?? [],
    notifications: (notifRes.data as NotificationRecord[]) ?? [],
    reminders: (remindersRes.data as ReminderRecord[]) ?? [],
  }
}

export async function loadEmotionPresets(): Promise<EmotionPresetRecord[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('emotion_presets')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as EmotionPresetRecord[]
}

export async function loadFirmwareCatalog(): Promise<FirmwareVersionRecord[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('firmware_versions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(5)
  if (error) return []
  return (data ?? []) as FirmwareVersionRecord[]
}

async function extractInvokeError(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: unknown }).context
    if (ctx instanceof Response) {
      try {
        const cloned = ctx.clone()
        const json = await cloned.json().catch(() => null)
        if (json && typeof json.error === 'string') {
          return `${json.error} (HTTP ${ctx.status})`
        }
        const text = await ctx.text().catch(() => '')
        if (text) return `${text} (HTTP ${ctx.status})`
      } catch {
        // Ignore parse failure
      }
    }
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}

export async function registerCloudDevice(input: {
  action?: 'register' | 'rotate_secret'
  name?: string
  deviceUid?: string
  deviceId?: string
}): Promise<{
  device?: DeviceRecord
  deviceUid: string
  deviceSecret: string
  secretPrefix: string
}> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.functions.invoke('register-device', {
    body: input,
  })
  if (error) throw new Error(await extractInvokeError(error, 'Device registration failed.'))
  if (data?.error) throw new Error(data.error)
  return data
}

export async function queueDeviceCommand(
  deviceId: string,
  commandType: string,
  payload: Record<string, unknown>,
): Promise<{ command: CommandQueueRecord; notificationId?: string | null }> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.functions.invoke('send-command', {
    body: { deviceId, commandType, payload },
  })
  if (error) throw new Error(await extractInvokeError(error, 'Failed to send command.'))
  if (data?.error) throw new Error(data.error)
  return data
}

export async function createEmotionPreset(
  userId: string,
  deviceId: string | null,
  preset: Omit<EmotionPresetRecord, 'id' | 'created_at'>,
): Promise<EmotionPresetRecord> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase
    .from('emotion_presets')
    .insert({ ...preset, user_id: userId, device_id: deviceId })
    .select()
    .single()
  if (error) throw error
  return data as EmotionPresetRecord
}

export async function deleteEmotionPreset(id: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('emotion_presets').delete().eq('id', id)
  if (error) throw error
}

export async function createCloudReminder(
  userId: string,
  deviceId: string,
  reminder: Omit<ReminderRecord, 'id' | 'device_id' | 'triggered_at'>,
): Promise<ReminderRecord> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase
    .from('reminders')
    .insert({ ...reminder, user_id: userId, device_id: deviceId })
    .select()
    .single()
  if (error) throw error
  return data as ReminderRecord
}

export async function toggleCloudReminder(id: string, enabled: boolean): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('reminders').update({ enabled }).eq('id', id)
  if (error) throw error
}

export async function deleteCloudReminder(id: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('reminders').delete().eq('id', id)
  if (error) throw error
}
