# Phase 2 — Frontend Scope and Status

## Implemented in this frontend
- Responsive dashboard shell and navigation.
- Cosmic Companion visual design direction.
- Local OLED-style face preview and 15 emotion selections.
- Emotion tuning controls for eye size, spacing, blink interval and movement.
- Local clock preview with 12/24-hour formatting and timezone selection.
- Display settings controls.
- Personality fields and default emotion selection.
- Open-Meteo city lookup and current weather fetch from the browser.
- Local message drafts, local reminder form and local session activity.
- Device setup placeholder and hardware profile.
- Honest disconnected state and cloud-not-configured labels.
- Reduced-motion CSS support.

## Not yet connected
- Supabase authentication and user accounts.
- Database, RLS, Edge Functions and Realtime.
- Persistent cloud preferences and saved emotion presets.
- Device registration and per-device credentials.
- ESP32 command queue, polling, acknowledgements and heartbeat.
- Actual device clock/display/personality commands.
- Reminder scheduling in the cloud.
- Firmware update delivery.

These items belong to Phase 3 and Phase 4. No device action is claimed to work in Phase 2.

## Run locally
```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

## Production build
```bash
npm run build
npm run preview
```

The production output is generated in `dist/`.

## Next integration phase
Phase 3 will replace local-only state with Supabase-backed user preferences, secure device ownership, command queue APIs and Realtime updates. Never place the Supabase service-role key in this frontend.
