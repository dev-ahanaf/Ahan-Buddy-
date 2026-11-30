export type Page =
  | 'Dashboard'
  | 'Emotion Studio'
  | 'Clock & Time'
  | 'Display'
  | 'Personality'
  | 'Weather'
  | 'Notifications'
  | 'Devices'
  | 'Settings'

export interface EmotionMeta {
  name: string
  face: string
  note: string
  color: 'cyan' | 'mint' | 'blue' | 'coral' | 'violet' | 'pink' | 'yellow'
}

export type EyeShape = 'classic' | 'rounded' | 'narrow' | 'wide' | 'star' | 'pixel'
export type MouthExpression = 'auto' | 'smile' | 'flat' | 'open' | 'sad' | 'smirk' | 'wave'

export interface EmotionConfig {
  emotion: string
  eyeShape: EyeShape
  mouthExpression: MouthExpression
  eyeSize: number
  eyeSpacing: number
  blinkSpeedMs: number
  eyeSpeed: number
  durationSeconds: number
  randomEmotionMode: boolean
  idleEmotionMode: boolean
}

export interface ClockConfig {
  format: '12-hour' | '24-hour'
  timezone: string
  dateFormat: string
  autoNtpSync: boolean
  syncOnReconnect: boolean
  utcOffsetSeconds: number
}

export interface DisplayConfig {
  brightness: number
  eyeAnimationSpeed: number
  blinkIntervalMs: number
  animationEnabled: boolean
  defaultScreen: 'Face' | 'Clock' | 'Weather' | 'Notifications'
  idleScreen: 'Face' | 'Clock' | 'Dim display' | 'Sleep'
  screenTimeoutSeconds: number
  startupAnimation: boolean
  sleepMode: boolean
  wakeBehavior: 'Touch only' | 'Command only' | 'Touch or command'
}

export interface PersonalityConfig {
  robotName: string
  greetingMessage: string
  startupGreeting: string
  randomGreetings: boolean
  idleBehavior: 'Blink & look around' | 'Stay calm' | 'Playful micro-moods' | 'Show clock'
  defaultEmotion: string
  autoMoodChanges: boolean
}

export interface WeatherConfig {
  city: string
  latitude: number
  longitude: number
  refreshIntervalMinutes: number
  showOnOled: boolean
}

export interface WeatherSnapshot {
  cityName: string
  temperature: number
  humidity: number
  wind: number
  description: string
  updatedAt: string
}

export interface DeviceRecord {
  id: string
  user_id: string
  device_uid: string
  name: string
  hardware_profile: string
  oled_driver: string
  firmware_version: string
  created_at: string
  updated_at: string
}

export interface DeviceStatusRecord {
  device_id: string
  is_online: boolean
  last_seen_at: string | null
  last_communication_at: string | null
  wifi_connected: boolean
  wifi_ssid: string | null
  wifi_rssi: number | null
  ip_address: string | null
  current_emotion: string
  current_screen: string
  uptime_seconds: number
  firmware_version: string
  free_heap: number | null
  last_error: string | null
  updated_at: string
}

export interface DeviceSettingsRecord {
  device_id: string
  version: number
  emotion_config: EmotionConfig
  clock_config: ClockConfig
  display_config: DisplayConfig
  personality_config: PersonalityConfig
  weather_config: WeatherConfig
  updated_at: string
}

export interface EmotionPresetRecord {
  id: string
  name: string
  emotion: string
  eye_shape: EyeShape
  mouth_expression: MouthExpression
  eye_size: number
  eye_spacing: number
  blink_speed_ms: number
  eye_speed: number
  duration_seconds: number
  created_at?: string
}

export interface CommandQueueRecord {
  id: string
  device_id: string
  command_type: string
  payload: Record<string, unknown>
  status: 'pending' | 'dispatched' | 'acked' | 'failed' | 'expired'
  attempts: number
  error_message: string | null
  created_at: string
  acked_at: string | null
}

export interface NotificationRecord {
  id: string
  device_id: string
  kind: 'message' | 'alarm' | 'pomodoro' | 'countdown' | 'system'
  title: string
  body: string
  delivery_status: string
  created_at: string
}

export interface ReminderRecord {
  id: string
  device_id: string
  title: string
  message: string
  kind: 'reminder' | 'alarm'
  scheduled_for: string
  repeat_rule: 'once' | 'daily' | 'weekdays'
  enabled: boolean
  triggered_at: string | null
}

export interface FirmwareVersionRecord {
  id: string
  version: string
  hardware_target: string
  release_notes: string
  checksum_sha256: string
  download_url: string
  created_at: string
}
