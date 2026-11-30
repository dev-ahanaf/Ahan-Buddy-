import type { ClockConfig, DisplayConfig, EmotionConfig, EmotionMeta, PersonalityConfig, WeatherConfig } from '../types'

export const EMOTIONS: EmotionMeta[] = [
  { name: 'Normal', face: '• •', note: 'Calm and present', color: 'cyan' },
  { name: 'Happy', face: '⌒ ⌒', note: 'A cheerful little smile', color: 'mint' },
  { name: 'Sad', face: '╲ ╱', note: 'A little down', color: 'blue' },
  { name: 'Angry', face: '◣ ◢', note: 'Not in the mood', color: 'coral' },
  { name: 'Sleepy', face: '— —', note: 'Time to rest', color: 'violet' },
  { name: 'Love', face: '♥ ♥', note: 'Sending affection', color: 'pink' },
  { name: 'Surprised', face: '○ ○', note: 'Did not expect that', color: 'yellow' },
  { name: 'Confused', face: '• ?', note: 'Thinking it through', color: 'violet' },
  { name: 'Laughing', face: '≧ ≦', note: 'That was funny', color: 'mint' },
  { name: 'Crying', face: 'T T', note: 'A few digital tears', color: 'blue' },
  { name: 'Shy', face: '◕ ◕', note: 'A little bashful', color: 'pink' },
  { name: 'Excited', face: '✦ ✦', note: 'Ready for anything', color: 'yellow' },
  { name: 'Thinking', face: '• •', note: 'Processing thoughts', color: 'cyan' },
  { name: 'Bored', face: '— —', note: 'Waiting for something fun', color: 'blue' },
  { name: 'Cool', face: '▰ ▰', note: 'Looking sharp', color: 'violet' },
]

export const TIMEZONE_OPTIONS: { label: string; value: string; utcOffsetSeconds: number }[] = [
  { label: 'Asia/Dhaka (UTC+06:00)', value: 'Asia/Dhaka', utcOffsetSeconds: 6 * 3600 },
  { label: 'Asia/Kolkata (UTC+05:30)', value: 'Asia/Kolkata', utcOffsetSeconds: 5.5 * 3600 },
  { label: 'Asia/Singapore (UTC+08:00)', value: 'Asia/Singapore', utcOffsetSeconds: 8 * 3600 },
  { label: 'Asia/Tokyo (UTC+09:00)', value: 'Asia/Tokyo', utcOffsetSeconds: 9 * 3600 },
  { label: 'Europe/London (UTC+00:00)', value: 'Europe/London', utcOffsetSeconds: 0 },
  { label: 'America/New_York (UTC-05:00)', value: 'America/New_York', utcOffsetSeconds: -5 * 3600 },
  { label: 'UTC', value: 'UTC', utcOffsetSeconds: 0 },
]

export const DEFAULT_EMOTION_CONFIG: EmotionConfig = {
  emotion: 'Happy',
  eyeShape: 'classic',
  mouthExpression: 'auto',
  eyeSize: 1,
  eyeSpacing: 1,
  blinkSpeedMs: 850,
  eyeSpeed: 1,
  durationSeconds: 0,
  randomEmotionMode: false,
  idleEmotionMode: true,
}

export const DEFAULT_CLOCK_CONFIG: ClockConfig = {
  format: '12-hour',
  timezone: 'Asia/Dhaka',
  dateFormat: 'EEE, dd MMM yyyy',
  autoNtpSync: true,
  syncOnReconnect: true,
  utcOffsetSeconds: 21600,
}

export const DEFAULT_DISPLAY_CONFIG: DisplayConfig = {
  brightness: 82,
  eyeAnimationSpeed: 1,
  blinkIntervalMs: 850,
  animationEnabled: true,
  defaultScreen: 'Face',
  idleScreen: 'Face',
  screenTimeoutSeconds: 0,
  startupAnimation: true,
  sleepMode: false,
  wakeBehavior: 'Touch or command',
}

export const DEFAULT_PERSONALITY_CONFIG: PersonalityConfig = {
  robotName: 'DeskBuddy',
  greetingMessage: 'Hey there! Ready to make today awesome?',
  startupGreeting: 'I am back. Missed me?',
  randomGreetings: false,
  idleBehavior: 'Blink & look around',
  defaultEmotion: 'Happy',
  autoMoodChanges: true,
}

export const DEFAULT_WEATHER_CONFIG: WeatherConfig = {
  city: 'Dhaka',
  latitude: 23.8103,
  longitude: 90.4125,
  refreshIntervalMinutes: 30,
  showOnOled: true,
}
