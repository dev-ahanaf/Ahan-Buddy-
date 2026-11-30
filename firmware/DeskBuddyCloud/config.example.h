#pragma once

// Optional compile-time defaults.
// You can leave these as placeholders and provision Wi-Fi + Device Credentials over USB
// directly from the DeskBuddy Cloud portal (stored in ESP32 NVS flash).
// NEVER place the Supabase service-role key in firmware.

#define DESKBUDDY_FIRMWARE_VERSION "1.1.0"

// Existing hardware GPIO configuration (ESP32-S3 Mini N4R2)
#define OLED_SDA_PIN 8
#define OLED_SCL_PIN 9
#define OLED_I2C_ADDR 0x3C
#define OLED_WIDTH 128
#define OLED_HEIGHT 64
#define TOUCH_SENSOR_PIN 1

// Default Wi-Fi (overridden by USB NVS provisioning if set)
#define DEFAULT_WIFI_SSID ""
#define DEFAULT_WIFI_PASSWORD ""

// Default Supabase Edge Functions base URL
#define DEFAULT_CLOUD_FUNCTIONS_URL "https://pzfipmctpwzsvtrbkwdn.supabase.co/functions/v1"

// Default per-device credentials (overridden by USB NVS provisioning)
#define DEFAULT_DEVICE_ID ""
#define DEFAULT_DEVICE_SECRET ""

// Default timezone (Bangladesh Standard Time UTC+6, POSIX format)
#define DEFAULT_POSIX_TZ "BDT-6"
#define DEFAULT_TIMEZONE_NAME "Asia/Dhaka"

// Non-blocking intervals (ms)
#define CLOUD_POLL_INTERVAL_MS 8000
#define WIFI_RECONNECT_INTERVAL_MS 15000

// Optional PEM root CA certificate for strict TLS pinning (leave nullptr for default TLS)
static const char* ROOT_CA_PEM = nullptr;

