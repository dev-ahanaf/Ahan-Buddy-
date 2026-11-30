# DeskBuddy Cloud

Responsive React + TypeScript control portal, Supabase cloud backend, and ESP32-S3 Mini N4R2 firmware for the **DeskBuddy Cloud** smart desktop companion.

## Project structure
- `deskbuddy-cloud/src/` — React + TypeScript control portal (Dashboard, Emotion Studio, Clock & Time, Display, Personality, Weather, Notifications & Timers, Devices, Settings)
- `deskbuddy-cloud/supabase/migrations/` — PostgreSQL schema, Row Level Security policies, rate-limiting RPC, and Realtime publications
- `deskbuddy-cloud/supabase/functions/` — Edge Functions (`register-device`, `send-command`, `device-poll`, `device-ack`)
- `firmware/DeskBuddyCloud/` — Non-blocking Arduino IDE firmware for ESP32-S3 Mini N4R2 (`SSD1306` on GPIO 8/9, `TTP223` on GPIO 1)
- `deskbuddy-cloud/docs/SUPABASE_AND_DEPLOYMENT.md` — Full Supabase, ESP32 provisioning, and Vercel deployment instructions

## Stack
- **Frontend:** React 18, TypeScript, Vite, Lucide icons, Supabase JS client
- **Cloud:** Supabase Auth, PostgreSQL + RLS, Edge Functions, Realtime
- **Weather:** Open-Meteo public API (no API key required)
- **Firmware:** Arduino C++ (`Adafruit_SSD1306`, `Adafruit_GFX`, `ArduinoJson`, `WiFiClientSecure`)

## Requirements
- Node.js 20 or newer
- npm

## Start locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
npm run preview
```

## Hardware profile
- ESP32-S3 Mini N4R2 (4 MB Flash + 2 MB PSRAM)
- SSD1306 0.96-inch 128×64 OLED (`SDA GPIO 8`, `SCL GPIO 9`)
- TTP223 touch sensor (`GPIO 1`)
- Existing LiPo charging and 5V regulated power circuit (no battery percentage monitoring, no external RTC, no speaker)

## Security notes
- Copy `.env.example` to `.env.local` and supply only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Never place `SUPABASE_SERVICE_ROLE_KEY` in frontend code or ESP32 firmware.
- Each ESP32 authenticates using a unique `x-device-id` and `x-device-secret` verified against a SHA-256 hash in `device_credentials`.
