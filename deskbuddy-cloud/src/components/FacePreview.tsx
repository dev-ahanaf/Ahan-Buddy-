import type { CSSProperties } from 'react'
import type { EyeShape, MouthExpression } from '../types'

interface FacePreviewProps {
  emotion: string
  small?: boolean
  eyeShape?: EyeShape
  mouthExpression?: MouthExpression
  eyeSize?: number
  eyeSpacing?: number
  blinkSpeedMs?: number
  eyeSpeed?: number
  animationEnabled?: boolean
  brightness?: number
  sleepMode?: boolean
  bannerText?: string | null
}

const EMOTION_FACES: Record<string, { eyes: [string, string]; mouth: string; style: string }> = {
  Normal: { eyes: ['●', '●'], mouth: '·', style: 'normal' },
  Happy: { eyes: ['⌒', '⌒'], mouth: 'ᴗ', style: 'happy' },
  Sad: { eyes: ['╲', '╱'], mouth: '﹏', style: 'sad' },
  Angry: { eyes: ['◣', '◢'], mouth: '﹀', style: 'angry' },
  Sleepy: { eyes: ['━', '━'], mouth: '·', style: 'sleepy' },
  Love: { eyes: ['♥', '♥'], mouth: '♡', style: 'love' },
  Surprised: { eyes: ['○', '○'], mouth: 'o', style: 'surprised' },
  Confused: { eyes: ['●', '◔'], mouth: '?', style: 'confused' },
  Laughing: { eyes: ['≧', '≦'], mouth: 'ᴗ', style: 'laughing' },
  Crying: { eyes: ['T', 'T'], mouth: '﹏', style: 'crying' },
  Shy: { eyes: ['◕', '◕'], mouth: 'ᴗ', style: 'shy' },
  Excited: { eyes: ['✦', '✦'], mouth: 'ᴗ', style: 'excited' },
  Thinking: { eyes: ['•', '•'], mouth: '…', style: 'thinking' },
  Bored: { eyes: ['—', '—'], mouth: '—', style: 'bored' },
  Cool: { eyes: ['▰', '▰'], mouth: '⌣', style: 'cool' },
}

const EYE_SHAPE_GLYPHS: Partial<Record<EyeShape, [string, string]>> = {
  rounded: ['◉', '◉'],
  narrow: ['▬', '▬'],
  wide: ['◯', '◯'],
  star: ['★', '★'],
  pixel: ['■', '■'],
}

const MOUTH_GLYPHS: Record<Exclude<MouthExpression, 'auto'>, string> = {
  smile: 'ᴗ',
  flat: '—',
  open: 'o',
  sad: '﹏',
  smirk: '⌣',
  wave: '〰',
}

export function FacePreview({
  emotion,
  small = false,
  eyeShape = 'classic',
  mouthExpression = 'auto',
  eyeSize = 1,
  eyeSpacing = 1,
  blinkSpeedMs = 850,
  eyeSpeed = 1,
  animationEnabled = true,
  brightness = 100,
  sleepMode = false,
  bannerText = null,
}: FacePreviewProps) {
  const base = EMOTION_FACES[emotion] ?? EMOTION_FACES.Happy
  const eyes: [string, string] = sleepMode
    ? ['—', '—']
    : eyeShape !== 'classic' && EYE_SHAPE_GLYPHS[eyeShape]
      ? EYE_SHAPE_GLYPHS[eyeShape]!
      : base.eyes

  const mouth = sleepMode
    ? 'z'
    : mouthExpression !== 'auto'
      ? MOUTH_GLYPHS[mouthExpression]
      : base.mouth

  const blinkPeriodSec = Math.max(1.8, Math.min(7.5, blinkSpeedMs / 180))
  const driftPeriodSec = Math.max(1.5, 5.5 / Math.max(0.5, eyeSpeed))
  const opacity = sleepMode ? 0.38 : Math.max(0.28, Math.min(1, brightness / 100))

  const eyeStyle: CSSProperties = small
    ? {}
    : {
        gap: `${Math.round(31 * eyeSpacing)}px`,
        transform: `scale(${eyeSize})`,
        animation: animationEnabled && !sleepMode
          ? `blink-soft ${blinkPeriodSec}s infinite, eye-drift ${driftPeriodSec}s ease-in-out infinite`
          : 'none',
      }

  return (
    <div
      className={`face-screen ${small ? 'face-screen-small' : ''} ${sleepMode ? 'face-sleep' : ''}`}
      style={{ opacity }}
      aria-label={`${sleepMode ? 'Sleeping' : emotion} face preview`}
    >
      <div className={`face-eyes ${sleepMode ? 'sleepy' : base.style}`} style={eyeStyle}>
        <span>{eyes[0]}</span>
        <span>{eyes[1]}</span>
      </div>
      <div className={`face-mouth ${sleepMode ? 'sleepy' : base.style}`}>{mouth}</div>
      {bannerText && !small && <div className="face-banner">{bannerText}</div>}
    </div>
  )
}
