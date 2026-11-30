import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  Activity, AlarmClock, Bell, Bot, Check, ChevronDown, ChevronRight, Clock3, Cloud,
  CloudSun, Cpu, Download, Heart, Home, Info, KeyRound, LogIn, LogOut, Menu, Monitor,
  Moon, MoreHorizontal, Pause, Play, Plus, Power, RefreshCw, RotateCcw, Save, Send,
  Settings, ShieldCheck, Smile, Sparkles, Sun, Thermometer, Timer, Trash2, Upload,
  Wifi, Wind, X, Zap,
} from 'lucide-react'
import { AuthModal } from './components/AuthModal'
import { RegisterDeviceModal, RestartModal } from './components/DeviceModals'
import { FacePreview } from './components/FacePreview'
import { SettingRow, Slider, StatusCard, Toggle, formatDurationClock, formatTimestamp, formatUptime } from './components/UiControls'
import { UsbFlasherPanel } from './components/UsbFlasherPanel'
import {
  DEFAULT_CLOCK_CONFIG,
  DEFAULT_DISPLAY_CONFIG,
  DEFAULT_EMOTION_CONFIG,
  DEFAULT_PERSONALITY_CONFIG,
  DEFAULT_WEATHER_CONFIG,
  EMOTIONS,
  TIMEZONE_OPTIONS,
} from './data/emotions'
import {
  createCloudReminder,
  createEmotionPreset,
  deleteCloudReminder,
  deleteEmotionPreset,
  fetchOpenMeteoWeather,
  loadDeviceBundle,
  loadEmotionPresets,
  loadFirmwareCatalog,
  loadUserDevices,
  queueDeviceCommand,
  registerCloudDevice,
  toggleCloudReminder,
} from './lib/cloudApi'
import { getConfiguredSupabaseUrl, isSupabaseConfigured, supabase } from './lib/supabase'
import type {
  ClockConfig,
  CommandQueueRecord,
  DeviceRecord,
  DeviceStatusRecord,
  DisplayConfig,
  EmotionConfig,
  EmotionPresetRecord,
  EyeShape,
  FirmwareVersionRecord,
  MouthExpression,
  NotificationRecord,
  Page,
  PersonalityConfig,
  ReminderRecord,
  WeatherConfig,
  WeatherSnapshot,
} from './types'

const navItems: { name: Page; icon: typeof Home }[] = [
  { name: 'Dashboard', icon: Home },
  { name: 'Emotion Studio', icon: Smile },
  { name: 'Clock & Time', icon: Clock3 },
  { name: 'Display', icon: Monitor },
  { name: 'Personality', icon: Heart },
  { name: 'Weather', icon: CloudSun },
  { name: 'Notifications', icon: Bell },
  { name: 'Devices', icon: Cpu },
  { name: 'Settings', icon: Settings },
]

const LOCAL_PRESETS_KEY = 'deskbuddy_local_presets_v1'

function App() {
  const [page, setPage] = useState<Page>('Dashboard')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [showMobileQuick, setShowMobileQuick] = useState(false)
  const [toast, setToast] = useState('')
  const [now, setNow] = useState(new Date())

  // Auth & Cloud state
  const [session, setSession] = useState<Session | null>(null)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [registerModalOpen, setRegisterModalOpen] = useState(false)
  const [showDeviceMenu, setShowDeviceMenu] = useState(false)
  const [devices, setDevices] = useState<DeviceRecord[]>([])
  const [activeDeviceId, setActiveDeviceId] = useState<string>('')
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatusRecord | null>(null)
  const [cloudCommands, setCloudCommands] = useState<CommandQueueRecord[]>([])
  const [cloudNotifications, setCloudNotifications] = useState<NotificationRecord[]>([])
  const [cloudReminders, setCloudReminders] = useState<ReminderRecord[]>([])
  const [firmwareCatalog, setFirmwareCatalog] = useState<FirmwareVersionRecord[]>([])
  const [rotatedSecret, setRotatedSecret] = useState<{ deviceUid: string; deviceSecret: string } | null>(null)

  // Settings & studio state
  const [emotionCfg, setEmotionCfg] = useState<EmotionConfig>(DEFAULT_EMOTION_CONFIG)
  const [clockCfg, setClockCfg] = useState<ClockConfig>(DEFAULT_CLOCK_CONFIG)
  const [displayCfg, setDisplayCfg] = useState<DisplayConfig>(DEFAULT_DISPLAY_CONFIG)
  const [personalityCfg, setPersonalityCfg] = useState<PersonalityConfig>(DEFAULT_PERSONALITY_CONFIG)
  const [weatherCfg, setWeatherCfg] = useState<WeatherConfig>(DEFAULT_WEATHER_CONFIG)

  // Presets
  const [presetName, setPresetName] = useState('')
  const [presets, setPresets] = useState<EmotionPresetRecord[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_PRESETS_KEY)
      return raw ? (JSON.parse(raw) as EmotionPresetRecord[]) : []
    } catch {
      return []
    }
  })

  // Weather live preview
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [weatherError, setWeatherError] = useState('')

  // Notifications, reminders, timers
  const [message, setMessage] = useState('')
  const [reminderTitle, setReminderTitle] = useState('')
  const [reminderTime, setReminderTime] = useState('')
  const [reminderKind, setReminderKind] = useState<'reminder' | 'alarm'>('reminder')
  const [reminderRepeat, setReminderRepeat] = useState<'once' | 'daily' | 'weekdays'>('once')
  const [localHistory, setLocalHistory] = useState<string[]>([])

  // Pomodoro & countdown timers
  const [pomodoroMinutes, setPomodoroMinutes] = useState(25)
  const [pomodoroPhase, setPomodoroPhase] = useState<'focus' | 'break'>('focus')
  const [pomodoroRemaining, setPomodoroRemaining] = useState(25 * 60)
  const [pomodoroRunning, setPomodoroRunning] = useState(false)

  const [countdownMinutes, setCountdownMinutes] = useState(5)
  const [countdownLabel, setCountdownLabel] = useState('Tea timer')
  const [countdownRemaining, setCountdownRemaining] = useState(5 * 60)
  const [countdownRunning, setCountdownRunning] = useState(false)

  const [showRestart, setShowRestart] = useState(false)
  const backupInputRef = useRef<HTMLInputElement | null>(null)

  const activeDevice = useMemo(
    () => devices.find((d) => d.id === activeDeviceId) ?? null,
    [devices, activeDeviceId],
  )

  const isDeviceOnline = useMemo(() => {
    if (!deviceStatus || !deviceStatus.is_online || !deviceStatus.last_seen_at) return false
    const ageMs = now.getTime() - new Date(deviceStatus.last_seen_at).getTime()
    return ageMs < 20_000
  }, [deviceStatus, now])

  const notify = useCallback((text: string) => {
    setToast(text)
  }, [])

  const addLocalHistory = useCallback((entry: string) => {
    setLocalHistory((prev) => [entry, ...prev].slice(0, 12))
  }, [])

  // Live 1s clock + local timer countdowns
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!pomodoroRunning) return
    const id = window.setInterval(() => {
      setPomodoroRemaining((prev) => {
        if (prev <= 1) {
          setPomodoroRunning(false)
          notify(pomodoroPhase === 'focus' ? 'Focus session complete! Time for a break.' : 'Break finished!')
          addLocalHistory(`Pomodoro ${pomodoroPhase} session completed`)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [pomodoroRunning, pomodoroPhase, notify, addLocalHistory])

  useEffect(() => {
    if (!countdownRunning) return
    const id = window.setInterval(() => {
      setCountdownRemaining((prev) => {
        if (prev <= 1) {
          setCountdownRunning(false)
          notify(`Countdown finished: ${countdownLabel}`)
          addLocalHistory(`Countdown completed: ${countdownLabel}`)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [countdownRunning, countdownLabel, notify, addLocalHistory])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3400)
    return () => window.clearTimeout(timer)
  }, [toast])

  // Random emotion mode preview cycling
  useEffect(() => {
    if (!emotionCfg.randomEmotionMode) return
    const intervalMs = emotionCfg.durationSeconds > 0 ? emotionCfg.durationSeconds * 1000 : 12000
    const id = window.setInterval(() => {
      const idx = Math.floor(Math.random() * EMOTIONS.length)
      setEmotionCfg((prev) => ({ ...prev, emotion: EMOTIONS[idx].name }))
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [emotionCfg.randomEmotionMode, emotionCfg.durationSeconds])

  // Supabase Auth listener
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // Load user devices & presets when authenticated
  const refreshAccountData = useCallback(async () => {
    if (!supabase || !session?.user) {
      setDevices([])
      setActiveDeviceId('')
      setDeviceStatus(null)
      return
    }
    try {
      const [userDevices, cloudPresets, catalog] = await Promise.all([
        loadUserDevices(),
        loadEmotionPresets(),
        loadFirmwareCatalog(),
      ])
      setDevices(userDevices)
      setPresets(cloudPresets)
      setFirmwareCatalog(catalog)
      setActiveDeviceId((prev) => (userDevices.some((d) => d.id === prev) ? prev : userDevices[0]?.id ?? ''))
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load account devices.')
    }
  }, [session, notify])

  useEffect(() => {
    refreshAccountData()
  }, [refreshAccountData])

  // Load bundle + Realtime subscription for active device
  const refreshActiveBundle = useCallback(async (deviceId: string, applySettings = false) => {
    if (!deviceId || !supabase) return
    const bundle = await loadDeviceBundle(deviceId)
    setDeviceStatus(bundle.status)
    setCloudCommands(bundle.commands)
    setCloudNotifications(bundle.notifications)
    setCloudReminders(bundle.reminders)
    if (applySettings && bundle.settings) {
      setEmotionCfg({ ...DEFAULT_EMOTION_CONFIG, ...bundle.settings.emotion_config })
      setClockCfg({ ...DEFAULT_CLOCK_CONFIG, ...bundle.settings.clock_config })
      setDisplayCfg({ ...DEFAULT_DISPLAY_CONFIG, ...bundle.settings.display_config })
      setPersonalityCfg({ ...DEFAULT_PERSONALITY_CONFIG, ...bundle.settings.personality_config })
      setWeatherCfg({ ...DEFAULT_WEATHER_CONFIG, ...bundle.settings.weather_config })
    }
  }, [])

  useEffect(() => {
    if (!supabase || !activeDeviceId) return
    refreshActiveBundle(activeDeviceId, true)

    const channel = supabase
      .channel(`device-live-${activeDeviceId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'device_status', filter: `device_id=eq.${activeDeviceId}` },
        (payload) => {
          if (payload.new) setDeviceStatus(payload.new as DeviceStatusRecord)
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'command_queue', filter: `device_id=eq.${activeDeviceId}` },
        () => {
          loadDeviceBundle(activeDeviceId).then((b) => setCloudCommands(b.commands))
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `device_id=eq.${activeDeviceId}` },
        () => {
          loadDeviceBundle(activeDeviceId).then((b) => setCloudNotifications(b.notifications))
        },
      )
      .subscribe()

    const pollId = window.setInterval(() => {
      refreshActiveBundle(activeDeviceId, false)
    }, 15_000)

    return () => {
      window.clearInterval(pollId)
      supabase?.removeChannel(channel)
    }
  }, [activeDeviceId, refreshActiveBundle])

  // Formatted date & time
  const timeText = useMemo(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: clockCfg.timezone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: clockCfg.format === '12-hour',
      }).format(now),
    [now, clockCfg.timezone, clockCfg.format],
  )

  const dateText = useMemo(() => {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: clockCfg.timezone,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).formatToParts(now)
      const part = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
      const day = part('day')
      const month = part('month')
      const year = part('year')
      if (clockCfg.dateFormat === 'dd/MM/yyyy') return `${day}/${month}/${year}`
      if (clockCfg.dateFormat === 'MM/dd/yyyy') return `${month}/${day}/${year}`
      if (clockCfg.dateFormat === 'yyyy-MM-dd') return `${year}-${month}-${day}`
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: clockCfg.timezone,
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(now)
    } catch {
      return now.toDateString()
    }
  }, [now, clockCfg.timezone, clockCfg.dateFormat])

  const canSendCloud = Boolean(isSupabaseConfigured && session && activeDevice)

  async function dispatchCommand(commandType: string, payload: Record<string, unknown>, successMsg: string) {
    if (!canSendCloud || !activeDevice) {
      notify('Saved locally. Connect Supabase and pair a device to push to hardware.')
      addLocalHistory(`Local update: ${commandType.replace('_', ' ')}`)
      return
    }
    try {
      await queueDeviceCommand(activeDevice.id, commandType, payload)
      if (commandType === 'update_personality' && typeof payload.robotName === 'string' && payload.robotName.trim()) {
        const nextName = payload.robotName.trim().slice(0, 40)
        setDevices((prev) => prev.map((d) => (d.id === activeDevice.id ? { ...d, name: nextName } : d)))
      }
      notify(
        isDeviceOnline
          ? successMsg
          : `${activeDevice.name} is offline — queued (${commandType}) until it reconnects.`,
      )
      addLocalHistory(`Queued ${commandType} for ${activeDevice.name}`)
      refreshActiveBundle(activeDevice.id, false)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to queue cloud command.')
    }
  }

  async function fetchWeather() {
    setWeatherLoading(true)
    setWeatherError('')
    try {
      const res = await fetchOpenMeteoWeather(weatherCfg.city)
      setWeather(res.snapshot)
      setWeatherCfg((prev) => ({
        ...prev,
        city: res.snapshot.cityName,
        latitude: res.latitude,
        longitude: res.longitude,
      }))
      addLocalHistory(`Weather refreshed for ${res.snapshot.cityName}`)
      notify('Weather updated using Open-Meteo.')
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Weather request failed.')
    } finally {
      setWeatherLoading(false)
    }
  }

  async function handleSavePreset() {
    const label = presetName.trim() || `${emotionCfg.emotion} preset`
    if (session?.user && isSupabaseConfigured) {
      try {
        const created = await createEmotionPreset(session.user.id, activeDevice?.id ?? null, {
          name: label,
          emotion: emotionCfg.emotion,
          eye_shape: emotionCfg.eyeShape,
          mouth_expression: emotionCfg.mouthExpression,
          eye_size: emotionCfg.eyeSize,
          eye_spacing: emotionCfg.eyeSpacing,
          blink_speed_ms: emotionCfg.blinkSpeedMs,
          eye_speed: emotionCfg.eyeSpeed,
          duration_seconds: emotionCfg.durationSeconds,
        })
        setPresets((prev) => [created, ...prev])
        setPresetName('')
        notify(`Saved preset “${label}” to your cloud library.`)
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not save preset.')
      }
    } else {
      const localItem: EmotionPresetRecord = {
        id: `local_${Date.now()}`,
        name: label,
        emotion: emotionCfg.emotion,
        eye_shape: emotionCfg.eyeShape,
        mouth_expression: emotionCfg.mouthExpression,
        eye_size: emotionCfg.eyeSize,
        eye_spacing: emotionCfg.eyeSpacing,
        blink_speed_ms: emotionCfg.blinkSpeedMs,
        eye_speed: emotionCfg.eyeSpeed,
        duration_seconds: emotionCfg.durationSeconds,
        created_at: new Date().toISOString(),
      }
      const next = [localItem, ...presets].slice(0, 12)
      setPresets(next)
      localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(next))
      setPresetName('')
      notify(`Saved preset “${label}” in browser storage.`)
    }
  }

  async function handleDeletePreset(id: string) {
    if (session?.user && isSupabaseConfigured && !id.startsWith('local_')) {
      await deleteEmotionPreset(id)
    }
    const next = presets.filter((p) => p.id !== id)
    setPresets(next)
    localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(next.filter((p) => p.id.startsWith('local_'))))
  }

  function applyPreset(preset: EmotionPresetRecord) {
    setEmotionCfg((prev) => ({
      ...prev,
      emotion: preset.emotion,
      eyeShape: preset.eye_shape,
      mouthExpression: preset.mouth_expression,
      eyeSize: Number(preset.eye_size),
      eyeSpacing: Number(preset.eye_spacing),
      blinkSpeedMs: preset.blink_speed_ms,
      eyeSpeed: Number(preset.eye_speed),
      durationSeconds: preset.duration_seconds,
    }))
    notify(`Loaded preset “${preset.name}”.`)
  }

  async function handleSendMessage() {
    const trimmed = message.trim()
    if (!trimmed) return
    await dispatchCommand(
      'send_notification',
      { kind: 'message', title: 'Message', message: trimmed, durationSeconds: 15 },
      'Message queued for DeskBuddy OLED.',
    )
    setMessage('')
  }

  async function handleSaveReminder() {
    if (!reminderTitle.trim() || !reminderTime) return
    const iso = new Date(reminderTime).toISOString()
    if (canSendCloud && session?.user && activeDevice) {
      try {
        const created = await createCloudReminder(session.user.id, activeDevice.id, {
          title: reminderTitle.trim(),
          message: reminderTitle.trim(),
          kind: reminderKind,
          scheduled_for: iso,
          repeat_rule: reminderRepeat,
          enabled: true,
        })
        setCloudReminders((prev) => [...prev, created])
        notify(`${reminderKind === 'alarm' ? 'Visual alarm' : 'Reminder'} scheduled in cloud.`)
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save reminder.')
      }
    } else {
      addLocalHistory(`${reminderKind === 'alarm' ? 'Alarm' : 'Reminder'} drafted: ${reminderTitle.trim()} · ${reminderTime}`)
      notify('Saved locally. Sign in and pair a device to schedule cloud reminders.')
    }
    setReminderTitle('')
    setReminderTime('')
  }

  async function handleStartPomodoro(phase: 'focus' | 'break', mins: number) {
    setPomodoroPhase(phase)
    setPomodoroMinutes(mins)
    setPomodoroRemaining(mins * 60)
    setPomodoroRunning(true)
    await dispatchCommand(
      'start_timer',
      {
        mode: 'pomodoro',
        title: phase === 'focus' ? 'Focus' : 'Break',
        message: phase === 'focus' ? `${mins}m Focus Session` : `${mins}m Break`,
        durationSeconds: mins * 60,
      },
      `Pomodoro ${phase} (${mins}m) sent to DeskBuddy.`,
    )
  }

  async function handleStartCountdown() {
    const secs = Math.max(10, countdownMinutes * 60)
    setCountdownRemaining(secs)
    setCountdownRunning(true)
    await dispatchCommand(
      'start_timer',
      {
        mode: 'countdown',
        title: countdownLabel.trim() || 'Timer',
        message: `${countdownMinutes}m Countdown`,
        durationSeconds: secs,
      },
      `Countdown (${countdownMinutes}m) sent to DeskBuddy.`,
    )
  }

  function handleDownloadBackup() {
    const bundle = {
      exportedAt: new Date().toISOString(),
      deviceName: activeDevice?.name ?? personalityCfg.robotName,
      settings: {
        emotion_config: emotionCfg,
        clock_config: clockCfg,
        display_config: displayCfg,
        personality_config: personalityCfg,
        weather_config: weatherCfg,
      },
      presets,
    }
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `deskbuddy-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    notify('Configuration backup downloaded.')
  }

  async function handleRestoreBackup(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      const s = parsed.settings
      if (!s) throw new Error('Invalid backup file.')
      if (s.emotion_config) setEmotionCfg({ ...DEFAULT_EMOTION_CONFIG, ...s.emotion_config })
      if (s.clock_config) setClockCfg({ ...DEFAULT_CLOCK_CONFIG, ...s.clock_config })
      if (s.display_config) setDisplayCfg({ ...DEFAULT_DISPLAY_CONFIG, ...s.display_config })
      if (s.personality_config) setPersonalityCfg({ ...DEFAULT_PERSONALITY_CONFIG, ...s.personality_config })
      if (s.weather_config) setWeatherCfg({ ...DEFAULT_WEATHER_CONFIG, ...s.weather_config })
      await dispatchCommand('restore_backup', { settings: s }, 'Backup restored and queued for device sync.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not restore backup file.')
    } finally {
      e.target.value = ''
    }
  }

  const pageSubtitle: Record<Page, string> = {
    Dashboard: 'A little window into your desktop companion.',
    'Emotion Studio': 'Give your DeskBuddy a little personality.',
    'Clock & Time': 'Keep your companion in sync with your day.',
    Display: 'Fine-tune the way DeskBuddy looks and moves.',
    Personality: 'Make your companion feel a little more like yours.',
    Weather: 'A quick look at the sky, wherever you are.',
    Notifications: 'Messages, reminders, alarms and focus timers in one place.',
    Devices: 'Manage the devices connected to your account.',
    Settings: 'Your DeskBuddy Cloud account and connection details.',
  }

  function navigate(target: Page) {
    setPage(target)
    setMobileMenu(false)
    setShowMobileQuick(false)
  }

  const connectionLabel = !isSupabaseConfigured
    ? 'Preview mode'
    : !session
      ? 'Sign in required'
      : !activeDevice
        ? 'No device paired'
        : isDeviceOnline
          ? 'Device online'
          : 'Device offline'

  const previewEmotion = emotionCfg.emotion
  const activeBanner = pomodoroRunning
    ? `FOCUS ${formatDurationClock(pomodoroRemaining)}`
    : countdownRunning
      ? `TIMER ${formatDurationClock(countdownRemaining)}`
      : null

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <Bot size={25} strokeWidth={1.8} />
          </div>
          <div>
            <strong>DeskBuddy</strong>
            <span>Cloud</span>
          </div>
          <button className="icon-btn sidebar-close" onClick={() => setMobileMenu(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <div className="device-switcher-wrap">
          <button
            type="button"
            className="device-switcher"
            onClick={() => setShowDeviceMenu((v) => !v)}
          >
            <div className="device-avatar">
              <Bot size={17} />
            </div>
            <div className="device-switch-text">
              <strong>{activeDevice?.name ?? 'My DeskBuddy'}</strong>
              <span>
                <i className={`status-dot ${isDeviceOnline ? 'online' : 'offline'}`} />
                {isDeviceOnline ? 'Online' : activeDevice ? 'Offline' : 'Not connected'}
              </span>
            </div>
            <ChevronDown size={15} />
          </button>
          {showDeviceMenu && (
            <div className="device-dropdown">
              {devices.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowDeviceMenu(false)
                    navigate('Devices')
                  }}
                >
                  + Pair a DeskBuddy
                </button>
              ) : (
                devices.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={d.id === activeDeviceId ? 'active' : ''}
                    onClick={() => {
                      setActiveDeviceId(d.id)
                      setShowDeviceMenu(false)
                    }}
                  >
                    <span>{d.name}</span>
                    <small>{d.device_uid}</small>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.name}
                className={`nav-item ${page === item.name ? 'active' : ''}`}
                onClick={() => navigate(item.name)}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{item.name}</span>
                {item.name === 'Notifications' && (cloudNotifications.length > 0 || localHistory.length > 0) && (
                  <span className="nav-mini-dot" />
                )}
              </button>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <button className="help-card" type="button" onClick={() => navigate('Emotion Studio')}>
            <div className="help-icon">
              <Sparkles size={17} />
            </div>
            <div>
              <strong>Make it yours</strong>
              <span>Explore your buddy's personality.</span>
            </div>
            <ChevronRight size={15} />
          </button>
          <div className="profile-row">
            <div className="profile-avatar">
              {session?.user?.email?.[0]?.toUpperCase() ?? 'D'}
            </div>
            <div>
              <strong>{session?.user?.email ?? 'DeskBuddy User'}</strong>
              <span>{isSupabaseConfigured ? (session ? 'Cloud session' : 'Not signed in') : 'Local preview'}</span>
            </div>
            {isSupabaseConfigured && !session ? (
              <button className="icon-btn" onClick={() => setAuthModalOpen(true)} title="Sign in">
                <LogIn size={16} />
              </button>
            ) : session ? (
              <button
                className="icon-btn"
                onClick={() => supabase?.auth.signOut().then(() => notify('Signed out.'))}
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            ) : (
              <MoreHorizontal size={18} />
            )}
          </div>
        </div>
      </aside>

      {mobileMenu && <button className="mobile-scrim" onClick={() => setMobileMenu(false)} aria-label="Close navigation" />}

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-btn mobile-menu-btn" onClick={() => setMobileMenu(true)} aria-label="Open menu">
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              <span>Workspace</span>
              <ChevronRight size={14} />
              <strong>{page}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <div className="preview-pill">
              <span className={`preview-pulse ${isDeviceOnline ? 'online' : ''}`} />
              {isSupabaseConfigured ? (session ? 'Cloud connected' : 'Cloud ready') : 'Frontend preview'}
            </div>
            {isSupabaseConfigured && !session && (
              <button className="outline-btn top-signin-btn" onClick={() => setAuthModalOpen(true)}>
                <LogIn size={13} /> Sign in
              </button>
            )}
            <button className="icon-btn notification-btn" onClick={() => navigate('Notifications')} aria-label="Notifications">
              <Bell size={18} />
              <i />
            </button>
            <div className="top-avatar">{session?.user?.email?.slice(0, 2).toUpperCase() ?? 'DU'}</div>
          </div>
        </header>

        <div className="content-wrap">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span className="eyebrow-line" /> YOUR DESKBUDDY SPACE
              </div>
              <h1>{page === 'Dashboard' ? <>A little joy for your <em>everyday.</em></> : page}</h1>
              <p>{pageSubtitle[page]}</p>
            </div>
            <div className="heading-right">
              <div className="connection-chip">
                <i className={`status-dot ${isDeviceOnline ? 'online' : 'offline'}`} />
                {connectionLabel}
              </div>
            </div>
          </div>

          {page === 'Dashboard' && (
            <section className="dashboard-grid">
              <div className="hero-card panel">
                <div className="hero-orb orb-one" />
                <div className="hero-orb orb-two" />
                <div className="hero-copy">
                  <div className="small-kicker">
                    <Sparkles size={14} /> YOUR DESKTOP COMPANION
                  </div>
                  <h2>
                    {isDeviceOnline ? (
                      <>
                        {personalityCfg.robotName || 'DeskBuddy'} is<br />
                        <span>online & ready.</span>
                      </>
                    ) : (
                      <>
                        Meet your little<br />
                        <span>desk-side friend.</span>
                      </>
                    )}
                  </h2>
                  <p>
                    {isDeviceOnline
                      ? `Connected as ${activeDevice?.device_uid}. Emotion commands, timers, and settings sync in real time.`
                      : 'Your DeskBuddy is waiting to connect. Set up your companion and bring personality to your workspace.'}
                  </p>
                  <div className="hero-actions-row">
                    <button
                      className="primary-btn"
                      onClick={() => navigate(activeDevice ? 'Emotion Studio' : 'Devices')}
                    >
                      {activeDevice ? 'Open Emotion Studio' : 'Set up your device'} <ChevronRight size={16} />
                    </button>
                    {activeDevice && (
                      <button className="outline-btn" onClick={() => setShowRestart(true)}>
                        <Power size={14} /> Restart
                      </button>
                    )}
                  </div>
                  <div className="hero-footnote">
                    <ShieldCheck size={14} /> Private by design · Secure HTTPS + RLS
                  </div>
                </div>
                <div className="hero-robot">
                  <div className="robot-halo" />
                  <div className="robot-body">
                    <div className="robot-top">
                      <span />
                      <span />
                    </div>
                    <FacePreview
                      emotion={deviceStatus?.current_emotion && isDeviceOnline ? deviceStatus.current_emotion : previewEmotion}
                      eyeShape={emotionCfg.eyeShape}
                      mouthExpression={emotionCfg.mouthExpression}
                      eyeSize={emotionCfg.eyeSize}
                      eyeSpacing={emotionCfg.eyeSpacing}
                      blinkSpeedMs={emotionCfg.blinkSpeedMs}
                      eyeSpeed={emotionCfg.eyeSpeed}
                      animationEnabled={displayCfg.animationEnabled}
                      brightness={displayCfg.brightness}
                      sleepMode={displayCfg.sleepMode}
                      bannerText={activeBanner}
                    />
                    <div className="robot-chin" />
                  </div>
                  <div className="robot-shadow" />
                  <div className="robot-caption">
                    <span className="caption-spark">✦</span> {personalityCfg.robotName || 'DeskBuddy'} · {displayCfg.defaultScreen}
                  </div>
                </div>
                <div className="hero-corner">01 / 09</div>
              </div>

              <div className="side-stack">
                <div className="clock-card panel">
                  <div className="card-topline">
                    <span>
                      <Clock3 size={15} /> {clockCfg.timezone}
                    </span>
                    <span className="live-label">{clockCfg.format.toUpperCase()}</span>
                  </div>
                  <div className="clock-time">{timeText}</div>
                  <div className="clock-date">{dateText}</div>
                  <div className="clock-bottom">
                    <span>
                      <i className="tiny-check" /> {clockCfg.autoNtpSync ? 'Auto NTP enabled' : 'Manual clock'}
                    </span>
                    <button onClick={() => navigate('Clock & Time')}>
                      Configure <ChevronRight size={13} />
                    </button>
                  </div>
                </div>

                <div className="weather-card panel">
                  <div className="weather-head">
                    <div>
                      <span className="weather-icon">
                        <CloudSun size={19} />
                      </span>
                      <div>
                        <strong>{weatherCfg.city || 'Your city'}</strong>
                        <small>{weather ? weather.description : 'Weather not loaded'}</small>
                      </div>
                    </div>
                    <button className="icon-btn" onClick={fetchWeather} aria-label="Refresh weather">
                      <RefreshCw size={15} />
                    </button>
                  </div>
                  {weather ? (
                    <div className="weather-main">
                      <strong>{weather.temperature}°</strong>
                      <div>
                        <span>
                          <Thermometer size={13} /> {weather.humidity}% humidity
                        </span>
                        <span>
                          <Wind size={13} /> {weather.wind} km/h wind
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="weather-empty">
                      <span>—°</span>
                      <p>Refresh to fetch current conditions from Open-Meteo.</p>
                    </div>
                  )}
                  <div className="weather-foot">
                    <span>{weather ? `Updated ${weather.updatedAt}` : 'No weather data yet'}</span>
                    <button onClick={() => navigate('Weather')}>
                      Weather settings <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="status-grid status-grid-extended">
                <StatusCard
                  icon={<Activity />}
                  label="DEVICE STATUS"
                  value={isDeviceOnline ? 'Online' : activeDevice ? 'Offline' : 'Not connected'}
                  detail={
                    deviceStatus?.last_communication_at
                      ? `Last comm: ${formatTimestamp(deviceStatus.last_communication_at)}`
                      : 'No heartbeat received'
                  }
                  tone="violet"
                />
                <StatusCard
                  icon={<Smile />}
                  label="CURRENT EMOTION"
                  value={isDeviceOnline && deviceStatus ? deviceStatus.current_emotion : previewEmotion}
                  detail={isDeviceOnline ? 'Reported by ESP32' : 'Local preview'}
                  tone="pink"
                />
                <StatusCard
                  icon={<Monitor />}
                  label="CURRENT SCREEN"
                  value={isDeviceOnline && deviceStatus ? deviceStatus.current_screen : displayCfg.defaultScreen}
                  detail={`Idle: ${displayCfg.idleScreen}`}
                  tone="cyan"
                />
                <StatusCard
                  icon={<Wifi />}
                  label="WI-FI STATUS"
                  value={
                    deviceStatus?.wifi_connected
                      ? deviceStatus.wifi_ssid || 'Connected'
                      : 'Unknown'
                  }
                  detail={
                    deviceStatus?.wifi_rssi !== null && deviceStatus?.wifi_rssi !== undefined
                      ? `${deviceStatus.wifi_rssi} dBm`
                      : 'Awaiting device report'
                  }
                  tone="cyan"
                />
                <StatusCard
                  icon={<Timer />}
                  label="DEVICE UPTIME"
                  value={isDeviceOnline ? formatUptime(deviceStatus?.uptime_seconds) : 'Not reported'}
                  detail={deviceStatus?.last_seen_at ? `Seen ${formatTimestamp(deviceStatus.last_seen_at)}` : 'Awaiting heartbeat'}
                  tone="mint"
                />
                <StatusCard
                  icon={<Cpu />}
                  label="FIRMWARE"
                  value={deviceStatus?.firmware_version && deviceStatus.firmware_version !== 'Not reported' ? deviceStatus.firmware_version : activeDevice?.firmware_version || 'Not reported'}
                  detail={activeDevice ? activeDevice.hardware_profile : 'Connect a device to view'}
                  tone="mint"
                />
              </div>

              <div className="panel emotion-panel">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">A LITTLE EXPRESSION</div>
                    <h3>Pick a mood</h3>
                  </div>
                  <button className="text-btn" onClick={() => navigate('Emotion Studio')}>
                    Open Emotion Studio <ChevronRight size={14} />
                  </button>
                </div>
                <div className="quick-emotions">
                  {EMOTIONS.slice(0, 8).map((item) => (
                    <button
                      key={item.name}
                      className={`quick-emotion ${emotionCfg.emotion === item.name ? 'selected' : ''}`}
                      onClick={() => {
                        setEmotionCfg((prev) => ({ ...prev, emotion: item.name }))
                        if (canSendCloud) {
                          dispatchCommand('set_emotion', { ...emotionCfg, emotion: item.name }, `Sent ${item.name} to DeskBuddy.`)
                        }
                      }}
                    >
                      <span className={`emotion-face ${item.color}`}>{item.face}</span>
                      <span>{item.name}</span>
                    </button>
                  ))}
                </div>
                <div className="local-note">
                  <Info size={14} />
                  {canSendCloud
                    ? 'Clicking a mood sends it to your paired DeskBuddy command queue.'
                    : 'Selecting a mood updates this local preview. Pair a device in Devices to send commands.'}
                </div>
              </div>

              <div className="panel activity-panel">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">COMMAND & SESSION FEED</div>
                    <h3>Recent activity</h3>
                  </div>
                  <span className="muted-tag">{canSendCloud ? 'Cloud queue' : 'This session'}</span>
                </div>
                {cloudCommands.length > 0 ? (
                  <div className="activity-list">
                    {cloudCommands.slice(0, 5).map((cmd) => (
                      <div className="activity-item" key={cmd.id}>
                        <span className="activity-bullet">
                          <Check size={12} />
                        </span>
                        <span>
                          {cmd.command_type} · <strong>{cmd.status}</strong>
                        </span>
                        <small>{formatTimestamp(cmd.created_at)}</small>
                      </div>
                    ))}
                  </div>
                ) : localHistory.length > 0 ? (
                  <div className="activity-list">
                    {localHistory.slice(0, 5).map((item, i) => (
                      <div className="activity-item" key={`${item}-${i}`}>
                        <span className="activity-bullet">
                          <Check size={12} />
                        </span>
                        <span>{item}</span>
                        <small>Session</small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-activity">
                    <div className="empty-icon">
                      <Sparkles size={18} />
                    </div>
                    <div>
                      <strong>It's quiet here for now.</strong>
                      <p>Your emotion commands, weather refreshes, and reminders will appear here.</p>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {page === 'Emotion Studio' && (
            <section className="studio-layout">
              <div className="panel studio-preview">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">LIVE CANVAS · {canSendCloud ? 'CLOUD READY' : 'LOCAL PREVIEW'}</div>
                    <h3>Expression preview</h3>
                  </div>
                  <span className="muted-tag">128 × 64 OLED</span>
                </div>
                <div className="preview-stage">
                  <div className="preview-glow" />
                  <div className="preview-device">
                    <div className="preview-device-top">
                      <span />
                      <span />
                    </div>
                    <FacePreview
                      emotion={emotionCfg.emotion}
                      eyeShape={emotionCfg.eyeShape}
                      mouthExpression={emotionCfg.mouthExpression}
                      eyeSize={emotionCfg.eyeSize}
                      eyeSpacing={emotionCfg.eyeSpacing}
                      blinkSpeedMs={emotionCfg.blinkSpeedMs}
                      eyeSpeed={emotionCfg.eyeSpeed}
                      animationEnabled={displayCfg.animationEnabled}
                      brightness={displayCfg.brightness}
                      sleepMode={displayCfg.sleepMode}
                    />
                    <div className="preview-device-base" />
                  </div>
                </div>
                <div className="preview-caption">
                  <div>
                    <strong>{emotionCfg.emotion}</strong>
                    <span>{EMOTIONS.find((e) => e.name === emotionCfg.emotion)?.note}</span>
                  </div>
                  <span className="local-badge">
                    <i /> {canSendCloud ? 'PAIRED' : 'LOCAL'}
                  </span>
                </div>
                <button
                  className={canSendCloud ? 'primary-btn full-btn' : 'outline-btn full-btn'}
                  disabled={!canSendCloud}
                  onClick={() =>
                    dispatchCommand('set_emotion', { ...emotionCfg }, `Queued ${emotionCfg.emotion} for physical OLED.`)
                  }
                >
                  <Send size={15} /> Send emotion to device
                  {!canSendCloud && <span className="lock-label">Pair device</span>}
                </button>
              </div>

              <div className="panel emotion-picker-panel">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">15 BUILT-IN EXPRESSIONS</div>
                    <h3>Choose an emotion</h3>
                  </div>
                </div>
                <div className="emotion-grid">
                  {EMOTIONS.map((item) => (
                    <button
                      key={item.name}
                      className={`emotion-tile ${emotionCfg.emotion === item.name ? 'active' : ''}`}
                      onClick={() => setEmotionCfg((prev) => ({ ...prev, emotion: item.name }))}
                    >
                      <span className={`emotion-face ${item.color}`}>{item.face}</span>
                      <strong>{item.name}</strong>
                      {emotionCfg.emotion === item.name && (
                        <span className="tile-check">
                          <Check size={11} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="control-divider" />
                <div className="section-heading compact">
                  <div>
                    <div className="section-kicker">EXPRESSION TUNING</div>
                    <h3>Eye & mouth customization</h3>
                  </div>
                </div>

                <div className="two-col-fields">
                  <div className="field-block">
                    <label>Eye shape</label>
                    <select
                      value={emotionCfg.eyeShape}
                      onChange={(e) => setEmotionCfg((p) => ({ ...p, eyeShape: e.target.value as EyeShape }))}
                    >
                      <option value="classic">Classic emotion default</option>
                      <option value="rounded">Rounded pupils</option>
                      <option value="narrow">Narrow visor</option>
                      <option value="wide">Wide open</option>
                      <option value="star">Sparkle stars</option>
                      <option value="pixel">Pixel blocks</option>
                    </select>
                  </div>
                  <div className="field-block">
                    <label>Mouth expression</label>
                    <select
                      value={emotionCfg.mouthExpression}
                      onChange={(e) =>
                        setEmotionCfg((p) => ({ ...p, mouthExpression: e.target.value as MouthExpression }))
                      }
                    >
                      <option value="auto">Auto (match emotion)</option>
                      <option value="smile">Smile</option>
                      <option value="smirk">Smirk</option>
                      <option value="flat">Flat</option>
                      <option value="open">Surprised open</option>
                      <option value="sad">Frown</option>
                      <option value="wave">Playful wave</option>
                    </select>
                  </div>
                </div>

                <Slider
                  label="Eye size"
                  value={emotionCfg.eyeSize}
                  min={0.6}
                  max={1.5}
                  step={0.1}
                  suffix="×"
                  onChange={(v) => setEmotionCfg((p) => ({ ...p, eyeSize: v }))}
                />
                <Slider
                  label="Eye spacing"
                  value={emotionCfg.eyeSpacing}
                  min={0.6}
                  max={1.6}
                  step={0.1}
                  suffix="×"
                  onChange={(v) => setEmotionCfg((p) => ({ ...p, eyeSpacing: v }))}
                />
                <Slider
                  label="Blink speed"
                  value={emotionCfg.blinkSpeedMs}
                  min={300}
                  max={2400}
                  step={50}
                  suffix=" ms"
                  onChange={(v) => setEmotionCfg((p) => ({ ...p, blinkSpeedMs: v }))}
                />
                <Slider
                  label="Eye movement speed"
                  value={emotionCfg.eyeSpeed}
                  min={0.5}
                  max={2}
                  step={0.1}
                  suffix="×"
                  onChange={(v) => setEmotionCfg((p) => ({ ...p, eyeSpeed: v }))}
                />

                <div className="preset-save-row">
                  <input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    maxLength={40}
                    placeholder="Name this preset (e.g. Late Night Focus)"
                  />
                  <button className="outline-btn" onClick={handleSavePreset}>
                    <Save size={14} /> Save preset
                  </button>
                  <button
                    className="primary-btn"
                    onClick={() =>
                      dispatchCommand('set_emotion', { ...emotionCfg }, 'Emotion settings synced to device.')
                    }
                  >
                    Apply <Check size={14} />
                  </button>
                </div>

                {presets.length > 0 && (
                  <div className="presets-list">
                    <div className="section-kicker">SAVED PRESETS</div>
                    <div className="preset-chips">
                      {presets.map((p) => (
                        <div className="preset-chip" key={p.id}>
                          <button type="button" onClick={() => applyPreset(p)}>
                            <strong>{p.name}</strong>
                            <span>
                              {p.emotion} · {p.eye_shape}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Delete ${p.name}`}
                            onClick={() => handleDeletePreset(p.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="panel behavior-panel">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">AUTOMATIC PERSONALITY</div>
                    <h3>Expression behavior</h3>
                  </div>
                </div>
                <SettingRow
                  title="Random emotion mode"
                  description="Cycle through moods automatically in preview and on the robot."
                  control={
                    <Toggle
                      checked={emotionCfg.randomEmotionMode}
                      onChange={(v) => setEmotionCfg((p) => ({ ...p, randomEmotionMode: v }))}
                      label="Random emotion mode"
                    />
                  }
                />
                <SettingRow
                  title="Automatic idle emotions"
                  description="Switch to relaxed idle expressions when no interaction occurs."
                  control={
                    <Toggle
                      checked={emotionCfg.idleEmotionMode}
                      onChange={(v) => setEmotionCfg((p) => ({ ...p, idleEmotionMode: v }))}
                      label="Automatic idle emotions"
                    />
                  }
                />
                <div className="field-block">
                  <label>Emotion duration</label>
                  <select
                    value={String(emotionCfg.durationSeconds)}
                    onChange={(e) => setEmotionCfg((p) => ({ ...p, durationSeconds: Number(e.target.value) }))}
                  >
                    <option value="0">Until changed</option>
                    <option value="10">10 seconds</option>
                    <option value="30">30 seconds</option>
                    <option value="60">1 minute</option>
                    <option value="300">5 minutes</option>
                  </select>
                </div>
              </div>
            </section>
          )}

          {page === 'Clock & Time' && (
            <section className="settings-layout">
              <div className="panel settings-main">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">TIME EXPERIENCE</div>
                    <h3>Clock & time</h3>
                    <p>Configure digital clock format, timezone, and NTP synchronization.</p>
                  </div>
                </div>
                <div className="clock-preview-large">
                  <span>DIGITAL CLOCK PREVIEW</span>
                  <strong>{timeText}</strong>
                  <small>{dateText}</small>
                  <div>
                    <Clock3 size={14} /> {clockCfg.timezone} · {clockCfg.format}
                  </div>
                </div>
                <div className="field-block">
                  <label>Time format</label>
                  <div className="segmented">
                    <button
                      className={clockCfg.format === '12-hour' ? 'selected' : ''}
                      onClick={() => setClockCfg((p) => ({ ...p, format: '12-hour' }))}
                    >
                      12-hour
                    </button>
                    <button
                      className={clockCfg.format === '24-hour' ? 'selected' : ''}
                      onClick={() => setClockCfg((p) => ({ ...p, format: '24-hour' }))}
                    >
                      24-hour
                    </button>
                  </div>
                </div>
                <div className="field-block">
                  <label>Timezone</label>
                  <select
                    value={clockCfg.timezone}
                    onChange={(e) => {
                      const opt = TIMEZONE_OPTIONS.find((t) => t.value === e.target.value)
                      setClockCfg((p) => ({
                        ...p,
                        timezone: e.target.value,
                        utcOffsetSeconds: opt?.utcOffsetSeconds ?? 0,
                      }))
                    }}
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                  <small>Asia/Dhaka is the initial DeskBuddy timezone.</small>
                </div>
                <div className="field-block">
                  <label>Date format</label>
                  <select
                    value={clockCfg.dateFormat}
                    onChange={(e) => setClockCfg((p) => ({ ...p, dateFormat: e.target.value }))}
                  >
                    <option value="EEE, dd MMM yyyy">Fri, 28 Nov 2026</option>
                    <option value="dd/MM/yyyy">28/11/2026</option>
                    <option value="MM/dd/yyyy">11/28/2026</option>
                    <option value="yyyy-MM-dd">2026-11-28</option>
                  </select>
                </div>
                <SettingRow
                  title="Automatic NTP sync"
                  description="Synchronize ESP32 internal clock via NTP when Wi-Fi is online."
                  control={
                    <Toggle
                      checked={clockCfg.autoNtpSync}
                      onChange={(v) => setClockCfg((p) => ({ ...p, autoNtpSync: v }))}
                      label="Automatic NTP sync"
                    />
                  }
                />
                <SettingRow
                  title="Sync after Wi-Fi reconnect"
                  description="Automatically re-sync NTP time whenever Wi-Fi reconnects."
                  control={
                    <Toggle
                      checked={clockCfg.syncOnReconnect}
                      onChange={(v) => setClockCfg((p) => ({ ...p, syncOnReconnect: v }))}
                      label="Sync after Wi-Fi reconnect"
                    />
                  }
                />
                <button
                  className="primary-btn"
                  onClick={() =>
                    dispatchCommand(
                      'sync_clock',
                      { clockConfig: clockCfg, epochUtc: Math.floor(Date.now() / 1000) },
                      'Manual clock sync command queued for ESP32.',
                    )
                  }
                >
                  <RefreshCw size={14} /> Sync clock now
                </button>
              </div>
              <div className="panel settings-aside">
                <div className="aside-icon">
                  <Moon size={20} />
                </div>
                <h3>Offline clock while powered</h3>
                <p>
                  Once synced via NTP or cloud heartbeat, the ESP32-S3 maintains time locally using its internal timer while powered, even if Wi-Fi drops.
                </p>
                <div className="aside-divider" />
                <div className="aside-icon">
                  <Info size={20} />
                </div>
                <h3>No RTC power-loss guarantee</h3>
                <p>
                  Because no external RTC module is installed, accurate time cannot be guaranteed after a complete power loss until Wi-Fi reconnects and NTP sync runs again.
                </p>
              </div>
            </section>
          )}

          {page === 'Display' && (
            <section className="settings-layout">
              <div className="panel settings-main">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">OLED EXPERIENCE</div>
                    <h3>Display settings</h3>
                    <p>Remote control for brightness, animations, sleep mode, and screen routing.</p>
                  </div>
                </div>
                <div className="display-demo">
                  <FacePreview
                    emotion={emotionCfg.emotion}
                    eyeShape={emotionCfg.eyeShape}
                    mouthExpression={emotionCfg.mouthExpression}
                    eyeSize={emotionCfg.eyeSize}
                    eyeSpacing={emotionCfg.eyeSpacing}
                    blinkSpeedMs={displayCfg.blinkIntervalMs}
                    eyeSpeed={displayCfg.eyeAnimationSpeed}
                    animationEnabled={displayCfg.animationEnabled}
                    brightness={displayCfg.brightness}
                    sleepMode={displayCfg.sleepMode}
                  />
                  <span>
                    128 × 64 · SSD1306 {displayCfg.sleepMode ? 'SLEEP MODE' : `${displayCfg.brightness}% BRIGHTNESS`}
                  </span>
                </div>

                <Slider
                  label="OLED brightness"
                  value={displayCfg.brightness}
                  min={10}
                  max={100}
                  step={1}
                  suffix="%"
                  onChange={(v) => setDisplayCfg((p) => ({ ...p, brightness: v }))}
                />
                <Slider
                  label="Eye animation speed"
                  value={displayCfg.eyeAnimationSpeed}
                  min={0.5}
                  max={2}
                  step={0.1}
                  suffix="×"
                  onChange={(v) => setDisplayCfg((p) => ({ ...p, eyeAnimationSpeed: v }))}
                />
                <Slider
                  label="Blink interval"
                  value={displayCfg.blinkIntervalMs}
                  min={300}
                  max={2400}
                  step={50}
                  suffix=" ms"
                  onChange={(v) => setDisplayCfg((p) => ({ ...p, blinkIntervalMs: v }))}
                />

                <div className="settings-divider" />

                <SettingRow
                  title="Eye animations"
                  description="Enable or disable blinking and gaze movement."
                  control={
                    <Toggle
                      checked={displayCfg.animationEnabled}
                      onChange={(v) => setDisplayCfg((p) => ({ ...p, animationEnabled: v }))}
                      label="Eye animations"
                    />
                  }
                />
                <SettingRow
                  title="Startup animation"
                  description="Play welcome eye animation when powering on."
                  control={
                    <Toggle
                      checked={displayCfg.startupAnimation}
                      onChange={(v) => setDisplayCfg((p) => ({ ...p, startupAnimation: v }))}
                      label="Startup animation"
                    />
                  }
                />
                <SettingRow
                  title="Sleep mode"
                  description="Dim the OLED and pause active expressions."
                  control={
                    <Toggle
                      checked={displayCfg.sleepMode}
                      onChange={(v) => setDisplayCfg((p) => ({ ...p, sleepMode: v }))}
                      label="Sleep mode"
                    />
                  }
                />

                <div className="two-col-fields">
                  <div className="field-block">
                    <label>Default screen</label>
                    <select
                      value={displayCfg.defaultScreen}
                      onChange={(e) =>
                        setDisplayCfg((p) => ({
                          ...p,
                          defaultScreen: e.target.value as DisplayConfig['defaultScreen'],
                        }))
                      }
                    >
                      <option value="Face">Face</option>
                      <option value="Clock">Clock</option>
                      <option value="Weather">Weather</option>
                      <option value="Notifications">Notifications</option>
                    </select>
                  </div>
                  <div className="field-block">
                    <label>Idle screen</label>
                    <select
                      value={displayCfg.idleScreen}
                      onChange={(e) =>
                        setDisplayCfg((p) => ({
                          ...p,
                          idleScreen: e.target.value as DisplayConfig['idleScreen'],
                        }))
                      }
                    >
                      <option value="Face">Face</option>
                      <option value="Clock">Clock</option>
                      <option value="Dim display">Dim display</option>
                      <option value="Sleep">Sleep</option>
                    </select>
                  </div>
                </div>

                <div className="two-col-fields">
                  <div className="field-block">
                    <label>Screen timeout</label>
                    <select
                      value={String(displayCfg.screenTimeoutSeconds)}
                      onChange={(e) =>
                        setDisplayCfg((p) => ({ ...p, screenTimeoutSeconds: Number(e.target.value) }))
                      }
                    >
                      <option value="0">Always on</option>
                      <option value="30">30 seconds</option>
                      <option value="60">1 minute</option>
                      <option value="300">5 minutes</option>
                      <option value="900">15 minutes</option>
                    </select>
                  </div>
                  <div className="field-block">
                    <label>Wake-up behavior</label>
                    <select
                      value={displayCfg.wakeBehavior}
                      onChange={(e) =>
                        setDisplayCfg((p) => ({
                          ...p,
                          wakeBehavior: e.target.value as DisplayConfig['wakeBehavior'],
                        }))
                      }
                    >
                      <option value="Touch or command">Touch (GPIO 1) or cloud command</option>
                      <option value="Touch only">Touch sensor (GPIO 1) only</option>
                      <option value="Command only">Cloud command only</option>
                    </select>
                  </div>
                </div>

                <button
                  className="primary-btn"
                  onClick={() => dispatchCommand('update_display', { ...displayCfg }, 'Display settings queued for DeskBuddy.')}
                >
                  <Save size={14} /> Save & sync display settings
                </button>
              </div>

              <div className="panel settings-aside">
                <div className="aside-icon">
                  <Sun size={20} />
                </div>
                <h3>Comfortable by default</h3>
                <p>Subtle brightness and gentle animations help DeskBuddy feel present without becoming distracting.</p>
                <div className="aside-divider" />
                <div className="aside-icon">
                  <Zap size={20} />
                </div>
                <h3>Non-blocking OLED loop</h3>
                <p>
                  Firmware animates eyes independently of HTTPS cloud polling so expressions stay smooth during network calls.
                </p>
              </div>
            </section>
          )}

          {page === 'Personality' && (
            <section className="settings-layout">
              <div className="panel settings-main">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">THE PERSONAL TOUCH</div>
                    <h3>Personality</h3>
                    <p>Configure your companion's name, greetings, and autonomous mood habits.</p>
                  </div>
                </div>
                <div className="personality-hero">
                  <div className="personality-face">
                    <FacePreview emotion={personalityCfg.defaultEmotion} small />
                  </div>
                  <div>
                    <span className="section-kicker">YOUR COMPANION</span>
                    <strong>{personalityCfg.robotName || 'DeskBuddy'}</strong>
                    <p>{personalityCfg.idleBehavior}</p>
                  </div>
                </div>
                <div className="field-block">
                  <label>Robot name</label>
                  <input
                    value={personalityCfg.robotName}
                    onChange={(e) => setPersonalityCfg((p) => ({ ...p, robotName: e.target.value }))}
                    maxLength={24}
                  />
                </div>
                <div className="field-block">
                  <label>Greeting message</label>
                  <textarea
                    value={personalityCfg.greetingMessage}
                    onChange={(e) => setPersonalityCfg((p) => ({ ...p, greetingMessage: e.target.value }))}
                    rows={2}
                    maxLength={90}
                  />
                </div>
                <div className="field-block">
                  <label>Startup greeting</label>
                  <textarea
                    value={personalityCfg.startupGreeting}
                    onChange={(e) => setPersonalityCfg((p) => ({ ...p, startupGreeting: e.target.value }))}
                    rows={2}
                    maxLength={90}
                  />
                </div>
                <SettingRow
                  title="Random greetings"
                  description="Occasionally show friendly greetings on touch or wake-up."
                  control={
                    <Toggle
                      checked={personalityCfg.randomGreetings}
                      onChange={(v) => setPersonalityCfg((p) => ({ ...p, randomGreetings: v }))}
                      label="Random greetings"
                    />
                  }
                />
                <SettingRow
                  title="Automatic mood changes"
                  description="Let your companion vary moods gently throughout the day."
                  control={
                    <Toggle
                      checked={personalityCfg.autoMoodChanges}
                      onChange={(v) => setPersonalityCfg((p) => ({ ...p, autoMoodChanges: v }))}
                      label="Automatic mood changes"
                    />
                  }
                />
                <div className="two-col-fields">
                  <div className="field-block">
                    <label>Idle behavior</label>
                    <select
                      value={personalityCfg.idleBehavior}
                      onChange={(e) =>
                        setPersonalityCfg((p) => ({
                          ...p,
                          idleBehavior: e.target.value as PersonalityConfig['idleBehavior'],
                        }))
                      }
                    >
                      <option value="Blink & look around">Blink & look around</option>
                      <option value="Playful micro-moods">Playful micro-moods</option>
                      <option value="Show clock">Switch to clock</option>
                      <option value="Stay calm">Stay calm</option>
                    </select>
                  </div>
                  <div className="field-block">
                    <label>Default emotion</label>
                    <select
                      value={personalityCfg.defaultEmotion}
                      onChange={(e) => setPersonalityCfg((p) => ({ ...p, defaultEmotion: e.target.value }))}
                    >
                      {EMOTIONS.map((e) => (
                        <option key={e.name} value={e.name}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  className="primary-btn"
                  onClick={() =>
                    dispatchCommand('update_personality', { ...personalityCfg }, 'Personality preferences queued.')
                  }
                >
                  <Save size={14} /> Save & sync personality
                </button>
              </div>
              <div className="panel settings-aside">
                <div className="aside-icon">
                  <Heart size={20} />
                </div>
                <h3>A companion, not a gadget</h3>
                <p>Keep greetings concise so they fit cleanly on the 128 × 64 SSD1306 OLED without truncation.</p>
                <div className="aside-divider" />
                <div className="quote-card">
                  “{personalityCfg.greetingMessage || 'Hello there!'}”
                  <span>— {personalityCfg.robotName || 'DeskBuddy'}</span>
                </div>
              </div>
            </section>
          )}

          {page === 'Weather' && (
            <section className="settings-layout">
              <div className="panel settings-main">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">OPEN-METEO FORECAST</div>
                    <h3>Weather</h3>
                    <p>Configure city, refresh interval, and OLED weather display.</p>
                  </div>
                  <span className="free-pill">NO API KEY</span>
                </div>
                <div className="field-block">
                  <label>City</label>
                  <div className="input-with-action">
                    <input
                      value={weatherCfg.city}
                      onChange={(e) => setWeatherCfg((p) => ({ ...p, city: e.target.value }))}
                      onKeyDown={(e) => e.key === 'Enter' && fetchWeather()}
                      placeholder="Enter a city"
                    />
                    <button className="primary-btn" onClick={fetchWeather} disabled={weatherLoading}>
                      {weatherLoading ? (
                        'Loading…'
                      ) : (
                        <>
                          <RefreshCw size={14} /> Refresh
                        </>
                      )}
                    </button>
                  </div>
                </div>
                {weatherError && (
                  <div className="error-note">
                    <Info size={15} /> {weatherError}
                  </div>
                )}
                <div className="weather-result-card">
                  {weather ? (
                    <>
                      <div className="weather-result-top">
                        <div className="weather-big-icon">
                          <CloudSun size={35} />
                        </div>
                        <div>
                          <strong>{weather.temperature}°C</strong>
                          <span>
                            {weather.cityName} · {weather.description}
                          </span>
                        </div>
                      </div>
                      <div className="weather-metrics">
                        <div>
                          <Thermometer size={17} />
                          <span>Humidity</span>
                          <strong>{weather.humidity}%</strong>
                        </div>
                        <div>
                          <Wind size={17} />
                          <span>Wind speed</span>
                          <strong>{weather.wind} km/h</strong>
                        </div>
                      </div>
                      <small>Updated {weather.updatedAt} · Open-Meteo</small>
                    </>
                  ) : (
                    <div className="weather-placeholder">
                      <Cloud size={28} />
                      <strong>Your forecast will appear here.</strong>
                      <span>Enter a city and click Refresh to load current conditions.</span>
                    </div>
                  )}
                </div>
                <div className="field-block">
                  <label>Automatic refresh interval</label>
                  <select
                    value={String(weatherCfg.refreshIntervalMinutes)}
                    onChange={(e) =>
                      setWeatherCfg((p) => ({ ...p, refreshIntervalMinutes: Number(e.target.value) }))
                    }
                  >
                    <option value="15">15 minutes</option>
                    <option value="30">30 minutes</option>
                    <option value="60">1 hour</option>
                    <option value="180">3 hours</option>
                  </select>
                </div>
                <SettingRow
                  title="Show weather on OLED"
                  description="Include weather screen in DeskBuddy's OLED cycle."
                  control={
                    <Toggle
                      checked={weatherCfg.showOnOled}
                      onChange={(v) => setWeatherCfg((p) => ({ ...p, showOnOled: v }))}
                      label="Show weather on OLED"
                    />
                  }
                />
                <button
                  className="primary-btn"
                  onClick={() => dispatchCommand('update_weather', { ...weatherCfg }, 'Weather settings synced to DeskBuddy.')}
                >
                  <Save size={14} /> Save & sync weather settings
                </button>
              </div>
              <div className="panel settings-aside">
                <div className="aside-icon">
                  <CloudSun size={20} />
                </div>
                <h3>Open-Meteo powered</h3>
                <p>Both the portal and ESP32 firmware query Open-Meteo directly using your city's coordinates—no API key needed.</p>
                <div className="aside-divider" />
                <div className="source-row">
                  <span>Coordinates</span>
                  <strong>
                    {weatherCfg.latitude.toFixed(2)}, {weatherCfg.longitude.toFixed(2)}
                  </strong>
                </div>
                <div className="source-row">
                  <span>Cloud sync</span>
                  <strong>{canSendCloud ? 'Active' : 'Preview only'}</strong>
                </div>
              </div>
            </section>
          )}

          {page === 'Notifications' && (
            <section className="notifications-layout">
              <div className="panel notification-compose">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">SAY SOMETHING</div>
                    <h3>Send a message</h3>
                    <p>Display a custom note on your DeskBuddy OLED.</p>
                  </div>
                </div>
                <div className="message-preview">
                  <div className="message-face">
                    <FacePreview emotion="Happy" small />
                  </div>
                  <div>
                    <span>MESSAGE PREVIEW</span>
                    <strong>{message || 'Your message will appear here…'}</strong>
                    <small>Fits best in 2–3 short lines</small>
                  </div>
                </div>
                <div className="field-block">
                  <label>Message</label>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={90}
                    rows={3}
                    placeholder="e.g. Time for a little break!"
                  />
                  <small>{message.length}/90 characters</small>
                </div>
                <button className="primary-btn" onClick={handleSendMessage} disabled={!message.trim()}>
                  <Send size={14} /> {canSendCloud ? 'Send to OLED' : 'Save message draft'}
                </button>
              </div>

              <div className="panel reminder-compose">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">SCHEDULE & ALARMS</div>
                    <h3>Reminders & visual alarms</h3>
                    <p>Visual OLED alerts only — no speaker is installed.</p>
                  </div>
                </div>
                <div className="two-col-fields">
                  <div className="field-block">
                    <label>Type</label>
                    <select value={reminderKind} onChange={(e) => setReminderKind(e.target.value as 'reminder' | 'alarm')}>
                      <option value="reminder">Reminder</option>
                      <option value="alarm">Visual alarm</option>
                    </select>
                  </div>
                  <div className="field-block">
                    <label>Repeat</label>
                    <select
                      value={reminderRepeat}
                      onChange={(e) => setReminderRepeat(e.target.value as 'once' | 'daily' | 'weekdays')}
                    >
                      <option value="once">Once</option>
                      <option value="daily">Daily</option>
                      <option value="weekdays">Weekdays</option>
                    </select>
                  </div>
                </div>
                <div className="field-block">
                  <label>Title</label>
                  <input
                    value={reminderTitle}
                    onChange={(e) => setReminderTitle(e.target.value)}
                    placeholder="e.g. Stretch and drink water"
                  />
                </div>
                <div className="field-block">
                  <label>Date & time</label>
                  <input type="datetime-local" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} />
                </div>
                <button className="outline-btn" onClick={handleSaveReminder} disabled={!reminderTitle.trim() || !reminderTime}>
                  <AlarmClock size={15} /> Schedule {reminderKind}
                </button>
                <div className="no-audio-note">
                  <Bell size={14} /> Visual notifications only. Audio alarms are omitted because no speaker is installed.
                </div>
              </div>

              <div className="panel timer-card">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">DEEP WORK</div>
                    <h3>Pomodoro focus timer</h3>
                  </div>
                  <span className="muted-tag">{pomodoroPhase.toUpperCase()}</span>
                </div>
                <div className="timer-readout">{formatDurationClock(pomodoroRemaining)}</div>
                <div className="timer-controls">
                  <button className="primary-btn" onClick={() => handleStartPomodoro('focus', 25)}>
                    <Play size={13} /> 25m Focus
                  </button>
                  <button className="outline-btn" onClick={() => handleStartPomodoro('break', 5)}>
                    <Play size={13} /> 5m Break
                  </button>
                  <button
                    className="outline-btn"
                    onClick={() => {
                      setPomodoroRunning((r) => !r)
                    }}
                  >
                    {pomodoroRunning ? <Pause size={13} /> : <Play size={13} />}
                    {pomodoroRunning ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => {
                      setPomodoroRunning(false)
                      setPomodoroRemaining(pomodoroMinutes * 60)
                      dispatchCommand('stop_timer', { mode: 'pomodoro' }, 'Pomodoro stopped.')
                    }}
                    title="Reset timer"
                  >
                    <RotateCcw size={15} />
                  </button>
                </div>
              </div>

              <div className="panel timer-card">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">QUICK TIMER</div>
                    <h3>Countdown timer</h3>
                  </div>
                  <span className="muted-tag">{countdownRunning ? 'RUNNING' : 'READY'}</span>
                </div>
                <div className="timer-readout">{formatDurationClock(countdownRemaining)}</div>
                <div className="two-col-fields">
                  <div className="field-block">
                    <label>Label</label>
                    <input value={countdownLabel} onChange={(e) => setCountdownLabel(e.target.value)} maxLength={24} />
                  </div>
                  <div className="field-block">
                    <label>Minutes</label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={countdownMinutes}
                      onChange={(e) => setCountdownMinutes(Math.max(1, Number(e.target.value)))}
                    />
                  </div>
                </div>
                <div className="timer-controls">
                  <button className="primary-btn" onClick={handleStartCountdown}>
                    <Play size={13} /> Start countdown
                  </button>
                  <button className="outline-btn" onClick={() => setCountdownRunning((r) => !r)}>
                    {countdownRunning ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => {
                      setCountdownRunning(false)
                      setCountdownRemaining(countdownMinutes * 60)
                    }}
                    title="Reset countdown"
                  >
                    <RotateCcw size={15} />
                  </button>
                </div>
              </div>

              {cloudReminders.length > 0 && (
                <div className="panel history-panel">
                  <div className="section-heading">
                    <div>
                      <div className="section-kicker">SCHEDULED</div>
                      <h3>Cloud reminders & alarms</h3>
                    </div>
                  </div>
                  <div className="activity-list">
                    {cloudReminders.map((rem) => (
                      <div className="activity-item" key={rem.id}>
                        <span className="activity-bullet">
                          <AlarmClock size={12} />
                        </span>
                        <span>
                          <strong>{rem.title}</strong> ({rem.kind} · {rem.repeat_rule}) —{' '}
                          {new Date(rem.scheduled_for).toLocaleString()}
                        </span>
                        <Toggle
                          checked={rem.enabled}
                          onChange={async (val) => {
                            await toggleCloudReminder(rem.id, val)
                            setCloudReminders((prev) =>
                              prev.map((r) => (r.id === rem.id ? { ...r, enabled: val } : r)),
                            )
                          }}
                          label={`Toggle ${rem.title}`}
                        />
                        <button
                          className="icon-btn"
                          onClick={async () => {
                            await deleteCloudReminder(rem.id)
                            setCloudReminders((prev) => prev.filter((r) => r.id !== rem.id))
                          }}
                          aria-label="Delete reminder"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="panel history-panel">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">DELIVERY LOG</div>
                    <h3>Notification history</h3>
                  </div>
                  <span className="muted-tag">{canSendCloud ? 'Cloud' : 'Local preview'}</span>
                </div>
                {cloudNotifications.length > 0 ? (
                  <div className="activity-list">
                    {cloudNotifications.map((n) => (
                      <div className="activity-item" key={n.id}>
                        <span className="activity-bullet">
                          <Check size={12} />
                        </span>
                        <span>
                          <strong>[{n.kind}]</strong> {n.title}: {n.body} — <em>{n.delivery_status}</em>
                        </span>
                        <small>{formatTimestamp(n.created_at)}</small>
                      </div>
                    ))}
                  </div>
                ) : localHistory.length > 0 ? (
                  <div className="activity-list">
                    {localHistory.map((item, i) => (
                      <div className="activity-item" key={`${item}-${i}`}>
                        <span className="activity-bullet">
                          <Check size={12} />
                        </span>
                        <span>{item}</span>
                        <small>Session</small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-activity">
                    <div className="empty-icon">
                      <Bell size={18} />
                    </div>
                    <div>
                      <strong>No notifications yet.</strong>
                      <p>Your messages, alarms, and timers will appear here.</p>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {page === 'Devices' && (
            <section className="devices-layout">
              <div className="panel device-empty-card">
                <div className="device-empty-illustration">
                  <div className="device-ring">
                    <Bot size={48} />
                  </div>
                  <span className="orbit-dot dot-a" />
                  <span className="orbit-dot dot-b" />
                </div>
                <div className="section-kicker">YOUR DEVICE FLEET</div>
                {activeDevice ? (
                  <>
                    <h2>
                      {activeDevice.name}
                      <br />
                      <em>{isDeviceOnline ? 'is online.' : 'is awaiting heartbeat.'}</em>
                    </h2>
                    <p>
                      Device ID: <code>{activeDevice.device_uid}</code> · Firmware:{' '}
                      <strong>{deviceStatus?.firmware_version || activeDevice.firmware_version}</strong>
                    </p>
                    <div className="device-action-grid">
                      <button className="primary-btn" onClick={() => setRegisterModalOpen(true)}>
                        <Plus size={14} /> Add another device
                      </button>
                      <button className="outline-btn" onClick={() => setShowRestart(true)}>
                        <Power size={14} /> Remote restart
                      </button>
                      <button
                        className="outline-btn"
                        onClick={async () => {
                          try {
                            const res = await registerCloudDevice({
                              action: 'rotate_secret',
                              deviceId: activeDevice.id,
                            })
                            setRotatedSecret({ deviceUid: res.deviceUid, deviceSecret: res.deviceSecret })
                            notify('Generated new device secret.')
                          } catch (err) {
                            notify(err instanceof Error ? err.message : 'Failed to rotate secret.')
                          }
                        }}
                      >
                        <KeyRound size={14} /> Rotate secret
                      </button>
                      <button className="outline-btn" onClick={handleDownloadBackup}>
                        <Download size={14} /> Backup config
                      </button>
                      <button className="outline-btn" onClick={() => backupInputRef.current?.click()}>
                        <Upload size={14} /> Restore backup
                      </button>
                      <input
                        ref={backupInputRef}
                        type="file"
                        accept="application/json"
                        style={{ display: 'none' }}
                        onChange={handleRestoreBackup}
                      />
                    </div>
                    {rotatedSecret && (
                      <div className="credential-box">
                        <div>
                          <span>NEW DEVICE SECRET (SHOWN ONCE)</span>
                          <code>{rotatedSecret.deviceSecret}</code>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <h2>
                      Your first DeskBuddy
                      <br />
                      <em>isn't paired yet.</em>
                    </h2>
                    <p>
                      Register your ESP32-S3 Mini N4R2 to generate a unique Device ID and per-device secret token for HTTPS cloud polling.
                    </p>
                    <div className="device-action-grid">
                      <button
                        className="primary-btn"
                        onClick={() => {
                          if (!isSupabaseConfigured) {
                            notify('Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local first.')
                            return
                          }
                          if (!session) {
                            setAuthModalOpen(true)
                            return
                          }
                          setRegisterModalOpen(true)
                        }}
                      >
                        <Zap size={15} /> {session ? 'Register DeskBuddy' : 'Sign in to register'}
                      </button>
                      <button className="outline-btn" onClick={handleDownloadBackup}>
                        <Download size={14} /> Backup local config
                      </button>
                    </div>
                  </>
                )}
                <div className="device-checklist">
                  <span>
                    <Check size={14} /> Device-specific credentials
                  </span>
                  <span>
                    <Check size={14} /> Secure HTTPS + TLS
                  </span>
                  <span>
                    <Check size={14} /> No router port forwarding
                  </span>
                </div>
              </div>

              <div className="panel device-info-panel">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">TELEMETRY & HARDWARE</div>
                    <h3>Device inspector</h3>
                  </div>
                  <span className="muted-tag">{isDeviceOnline ? 'Online' : activeDevice ? 'Offline' : 'Not paired'}</span>
                </div>
                <div className="hardware-row">
                  <Cpu size={17} />
                  <div>
                    <strong>ESP32-S3 Mini N4R2</strong>
                    <span>4 MB Flash · 2 MB PSRAM · Firmware: {deviceStatus?.firmware_version || 'Not reported'}</span>
                  </div>
                </div>
                <div className="hardware-row">
                  <Monitor size={17} />
                  <div>
                    <strong>SSD1306 128 × 64 OLED</strong>
                    <span>SDA GPIO 8 · SCL GPIO 9 · Screen: {deviceStatus?.current_screen || 'Not reported'}</span>
                  </div>
                </div>
                <div className="hardware-row">
                  <Activity size={17} />
                  <div>
                    <strong>TTP223 touch sensor</strong>
                    <span>GPIO 1 · Uptime: {formatUptime(deviceStatus?.uptime_seconds)}</span>
                  </div>
                </div>
                <div className="hardware-row">
                  <Wifi size={17} />
                  <div>
                    <strong>Wi-Fi connectivity</strong>
                    <span>
                      {deviceStatus?.wifi_connected
                        ? `${deviceStatus.wifi_ssid || 'Connected'} (${deviceStatus.wifi_rssi ?? '—'} dBm · ${deviceStatus.ip_address || 'no IP'})`
                        : 'Awaiting device report'}
                    </span>
                  </div>
                </div>
                <div className="hardware-row">
                  <Clock3 size={17} />
                  <div>
                    <strong>Last seen</strong>
                    <span>{deviceStatus?.last_seen_at ? new Date(deviceStatus.last_seen_at).toLocaleString() : 'Never'}</span>
                  </div>
                </div>

                <div className="control-divider" />
                <div className="section-heading compact">
                  <div>
                    <div className="section-kicker">OTA PREPARATION</div>
                    <h3>Firmware readiness</h3>
                  </div>
                </div>
                <div className="source-row">
                  <span>Latest catalog release</span>
                  <strong>{firmwareCatalog[0]?.version ?? '1.0.0'}</strong>
                </div>
                <button
                  className="outline-btn full-btn"
                  style={{ marginTop: 12 }}
                  disabled={!canSendCloud}
                  onClick={() => dispatchCommand('check_firmware', { targetVersion: firmwareCatalog[0]?.version ?? '1.0.0' }, 'Firmware check queued.')}
                >
                  <RefreshCw size={14} /> Check firmware status
                </button>
              </div>

              <UsbFlasherPanel
                defaultCloudUrl={
                  getConfiguredSupabaseUrl()
                    ? `${getConfiguredSupabaseUrl().replace(/\/$/, '')}/functions/v1`
                    : ''
                }
                defaultDeviceUid={rotatedSecret?.deviceUid ?? activeDevice?.device_uid ?? ''}
                defaultDeviceSecret={rotatedSecret?.deviceSecret ?? ''}
                onToast={notify}
              />
            </section>
          )}

          {page === 'Settings' && (
            <section className="settings-layout">
              <div className="panel settings-main">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">ACCOUNT & CONNECTION</div>
                    <h3>Workspace settings</h3>
                    <p>
                      {isSupabaseConfigured
                        ? 'Supabase is configured using the public anon key and Row Level Security.'
                        : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local to enable cloud mode.'}
                    </p>
                  </div>
                </div>
                <div className="connection-status-card">
                  <div className="connection-status-icon">
                    <Cloud size={20} />
                  </div>
                  <div>
                    <strong>Supabase connection</strong>
                    <span>{isSupabaseConfigured ? getConfiguredSupabaseUrl() : 'Not configured in .env.local'}</span>
                  </div>
                  <span className="status-outline">
                    {isSupabaseConfigured ? (session ? 'Authenticated' : 'Configured') : 'Not configured'}
                  </span>
                </div>
                <div className="field-block">
                  <label>Supabase project URL</label>
                  <input disabled value={getConfiguredSupabaseUrl() || 'Set VITE_SUPABASE_URL in .env.local'} />
                </div>
                <div className="field-block">
                  <label>Public anon key</label>
                  <input disabled value={isSupabaseConfigured ? 'Configured (anon key only)' : 'Set VITE_SUPABASE_ANON_KEY in .env.local'} />
                </div>
                <div className="security-note">
                  <ShieldCheck size={17} />
                  <div>
                    <strong>Security boundary</strong>
                    <p>
                      Only the public Supabase anon key is used in browser code with Row Level Security enabled. Service-role keys and device secrets are strictly isolated to Edge Functions.
                    </p>
                  </div>
                </div>
                {isSupabaseConfigured && (
                  <div className="studio-actions">
                    {session ? (
                      <button
                        className="outline-btn"
                        onClick={() => supabase?.auth.signOut().then(() => notify('Signed out.'))}
                      >
                        <LogOut size={14} /> Sign out ({session.user.email})
                      </button>
                    ) : (
                      <button className="primary-btn" onClick={() => setAuthModalOpen(true)}>
                        <LogIn size={14} /> Sign in to DeskBuddy Cloud
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="panel settings-aside">
                <div className="aside-icon">
                  <ShieldCheck size={20} />
                </div>
                <h3>Security first</h3>
                <p>
                  Per-device secrets are SHA-256 hashed server-side, commands expire automatically, and Edge Functions enforce DB-backed rate limits.
                </p>
                <div className="aside-divider" />
                <div className="source-row">
                  <span>Frontend mode</span>
                  <strong>{isSupabaseConfigured ? 'Cloud-enabled' : 'Local preview'}</strong>
                </div>
                <div className="source-row">
                  <span>Auth session</span>
                  <strong>{session ? 'Signed in' : 'Guest'}</strong>
                </div>
                <div className="source-row">
                  <span>Device commands</span>
                  <strong>{canSendCloud ? 'Enabled' : 'Requires pairing'}</strong>
                </div>
              </div>
            </section>
          )}
        </div>

        <footer className="footer">
          <span>© 2026 DeskBuddy Cloud</span>
          <span>
            <i className={`status-dot ${isDeviceOnline ? 'online' : 'offline'}`} />
            {connectionLabel}
          </span>
          <span>Made with a little ✦</span>
        </footer>
      </main>

      {toast && (
        <div className="toast">
          <span>
            <Check size={15} />
          </span>
          {toast}
          <button onClick={() => setToast('')}>
            <X size={14} />
          </button>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(msg) => {
          notify(msg)
          refreshAccountData()
        }}
      />

      <RegisterDeviceModal
        open={registerModalOpen}
        onClose={() => setRegisterModalOpen(false)}
        onSubmit={async (name, uid) => {
          const res = await registerCloudDevice({ action: 'register', name, deviceUid: uid || undefined })
          setRotatedSecret({ deviceUid: res.deviceUid, deviceSecret: res.deviceSecret })
          await refreshAccountData()
          return { deviceUid: res.deviceUid, deviceSecret: res.deviceSecret }
        }}
      />

      <RestartModal
        open={showRestart}
        connected={canSendCloud}
        deviceName={activeDevice?.name ?? 'DeskBuddy'}
        onClose={() => setShowRestart(false)}
        onConfirm={async () => {
          setShowRestart(false)
          await dispatchCommand('restart_device', {}, 'Remote restart command queued.')
        }}
      />

      {showMobileQuick && (
        <button
          type="button"
          className="mobile-more-backdrop"
          aria-label="Close quick menu"
          onClick={() => setShowMobileQuick(false)}
        />
      )}
      <div className="mobile-bottom-nav">
        {[navItems[0], navItems[1], navItems[2], navItems[7]].map((item) => {
          const Icon = item.icon
          return (
            <button key={item.name} className={page === item.name ? 'active' : ''} onClick={() => navigate(item.name)}>
              <Icon size={18} />
              <span>{item.name === 'Emotion Studio' ? 'Emotions' : item.name === 'Clock & Time' ? 'Clock' : item.name}</span>
            </button>
          )
        })}
        <button
          className={
            ['Display', 'Personality', 'Weather', 'Notifications', 'Settings'].includes(page) ? 'active' : ''
          }
          onClick={() => setShowMobileQuick((v) => !v)}
        >
          <MoreHorizontal size={18} />
          <span>More</span>
        </button>
      </div>
      {showMobileQuick && (
        <div className="mobile-more-menu">
          {navItems
            .filter((item) => !['Dashboard', 'Emotion Studio', 'Clock & Time', 'Devices'].includes(item.name))
            .map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.name}
                  className={page === item.name ? 'active' : ''}
                  onClick={() => navigate(item.name)}
                >
                  <Icon size={15} />
                  <span>{item.name}</span>
                </button>
              )
            })}
        </div>
      )}
    </div>
  )
}

export default App
