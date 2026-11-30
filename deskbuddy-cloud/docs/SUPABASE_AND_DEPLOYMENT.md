# DeskBuddy Cloud — Setup, Provisioning & Deployment Guide

This guide covers Phases 3, 4, and 6: configuring Supabase, flashing the ESP32-S3 Mini firmware, registering devices, and deploying the portal to Vercel.

---

## 1. Supabase Setup (Cloud Backend)

1. Create a free project at [supabase.com](https://supabase.com).
2. Run the database migration located at `deskbuddy-cloud/supabase/migrations/202612010001_initial_schema.sql`:
   - Either via the **Supabase Dashboard → SQL Editor** (paste and run the file), or
   - Using the Supabase CLI:
     ```bash
     cd deskbuddy-cloud
     supabase link --project-ref YOUR_PROJECT_REF
     supabase db push
     ```
3. Deploy the 4 Edge Functions:
   ```bash
   supabase functions deploy register-device
   supabase functions deploy send-command
   supabase functions deploy device-poll
   supabase functions deploy device-ack
   ```
   > **Note:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are automatically injected into Supabase Edge Functions. Never copy `SUPABASE_SERVICE_ROLE_KEY` into frontend `.env` files or ESP32 firmware.

4. In **Supabase Dashboard → Authentication → URL Configuration**, add your local URL (`http://localhost:5173`) and your Vercel production URL to **Site URL** and **Redirect URLs**.

---

## 2. Frontend Environment & Local Run

Copy `.env.example` to `.env.local` in `deskbuddy-cloud/`:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLIC_ANON_KEY
```

Start locally:
```bash
cd deskbuddy-cloud
npm install
npm run dev
```

---

## 3. Registering a New DeskBuddy Device

1. Open the DeskBuddy Cloud portal and click **Sign in** (or create an account).
2. Go to **Devices** → **Register DeskBuddy**.
3. Enter a friendly name (e.g., `DeskBuddy Living Room`) and optionally a custom Device ID.
4. Copy the generated `DESKBUDDY_DEVICE_ID` and `DESKBUDDY_DEVICE_SECRET` immediately — the secret is hashed with SHA-256 on the server and **only displayed once**.
   - If you lose the secret, use **Devices → Rotate secret** to generate a new one.
   - Repeat steps 2–4 to add multiple DeskBuddy devices to the same account and switch between them from the sidebar.

---

## 4. ESP32-S3 Mini N4R2 Firmware Provisioning (Arduino IDE)

1. Install **Arduino IDE 2.x** and add the **ESP32 by Espressif Systems** board package (`Tools → Board → ESP32S3 Dev Module` or `ESP32-S3 Mini`).
2. Install required libraries from **Library Manager**:
   - `Adafruit GFX Library`
   - `Adafruit SSD1306`
   - `ArduinoJson` (v7 or newer)
3. Open `firmware/DeskBuddyCloud/DeskBuddyCloud.ino`.
4. Copy `firmware/DeskBuddyCloud/config.example.h` to `firmware/DeskBuddyCloud/config.h` and fill in:
   - `WIFI_SSID` and `WIFI_PASSWORD`
   - `CLOUD_FUNCTIONS_BASE_URL` (`https://YOUR_PROJECT_REF.supabase.co/functions/v1`)
   - `DESKBUDDY_DEVICE_ID` and `DESKBUDDY_DEVICE_SECRET`
5. Verify hardware pins in `config.h`:
   - `OLED_SDA_PIN` = `8`
   - `OLED_SCL_PIN` = `9`
   - `TOUCH_SENSOR_PIN` = `1`
6. Upload to your ESP32-S3 Mini N4R2.
   - **Short tap** on TTP223 (`GPIO 1`): dismisses notifications, wakes OLED, or cycles `Face → Clock → Weather`.
   - **Long press (~0.9s)**: cycles through all 15 built-in emotions locally, even when Wi-Fi is offline.

---

## 5. Deploying the Web Portal to Vercel

1. Push your repository to GitHub/GitLab/Bitbucket.
2. Import the repository in [vercel.com](https://vercel.com) and set **Root Directory** to `deskbuddy-cloud`.
3. Add Environment Variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy. `deskbuddy-cloud/vercel.json` handles SPA client routing automatically.
