/*
 * DeskBuddy Cloud V1.1 - ESP32-S3 Mini N4R2
 * Preserves V4 OLED expressions, double-blink/pupil animations, TTP223 touch controls,
 * Focus timer, Bangladesh timezone (BDT-6), and NVS Preferences, while adding:
 *   - Supabase Edge Function HTTPS polling & acknowledgements
 *   - USB Serial JSON provisioning (Wi-Fi + Device ID/Secret saved to NVS)
 *
 * Hardware:
 *   - SSD1306 128x64 OLED: SDA = GPIO 8, SCL = GPIO 9
 *   - TTP223 Touch Sensor: OUT = GPIO 1 (INPUT_PULLDOWN)
 */

#include <Wire.h>
#include <WiFi.h>
#include <Preferences.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>

#if __has_include("config.h")
  #include "config.h"
#else
  #include "config.example.h"
#endif

#include "oled_faces.h"
#include "cloud_client.h"

Adafruit_SSD1306 display(OLED_WIDTH, OLED_HEIGHT, &Wire, -1);
Preferences preferences;
RobotState robot;

// Touch debounce (V4 logic preserved)
bool touchIsDown = false;
bool longPressHandled = false;
unsigned long touchStartedAt = 0;
unsigned long lastTouchEdge = 0;

// Timing trackers
unsigned long lastRenderAt = 0;
unsigned long lastPollAt = 0;
unsigned long nextWeatherFetch = 0;
unsigned long lastWifiAttempt = 0;
unsigned long nextMoodChangeAt = 0;
unsigned long nextGreetingAt = 0;
bool wasWifiConnected = false;
bool restartRequested = false;
String serialBuffer = "";

void loadNvsConfig() {
  preferences.begin("deskbuddy", false);
  robot.use24HourClock = preferences.getBool("24hour", true);
  robot.autoMoodEnabled = preferences.getBool("autoMood", true);
  robot.buddyName = preferences.getString("buddyName", "DeskBuddy");

  robot.wifiSsid = preferences.getString("wifiSsid", DEFAULT_WIFI_SSID);
  robot.wifiPass = preferences.getString("wifiPass", DEFAULT_WIFI_PASSWORD);
  robot.cloudFunctionsUrl = preferences.getString("cloudUrl", DEFAULT_CLOUD_FUNCTIONS_URL);
  robot.deviceId = preferences.getString("deviceId", DEFAULT_DEVICE_ID);
  robot.deviceSecret = preferences.getString("deviceSecret", DEFAULT_DEVICE_SECRET);
}

void handleSerialProvisioning() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c != '\n') {
      if (serialBuffer.length() < 1024) serialBuffer += c;
      continue;
    }

    serialBuffer.trim();
    if (serialBuffer.length() == 0) continue;

    DB_JSON_DOC(doc, 1024);
    DeserializationError err = deserializeJson(doc, serialBuffer);
    serialBuffer = "";
    if (err) {
      Serial.println("{\"ok\":false,\"error\":\"invalid_json\"}");
      continue;
    }

    String cmd = doc["cmd"] | "";
    if (cmd == "provision") {
      if (doc["wifiSsid"].is<const char*>()) {
        robot.wifiSsid = doc["wifiSsid"].as<String>();
        preferences.putString("wifiSsid", robot.wifiSsid);
      }
      if (doc["wifiPass"].is<const char*>()) {
        robot.wifiPass = doc["wifiPass"].as<String>();
        preferences.putString("wifiPass", robot.wifiPass);
      }
      if (doc["cloudUrl"].is<const char*>()) {
        robot.cloudFunctionsUrl = doc["cloudUrl"].as<String>();
        preferences.putString("cloudUrl", robot.cloudFunctionsUrl);
      }
      if (doc["deviceId"].is<const char*>()) {
        robot.deviceId = doc["deviceId"].as<String>();
        preferences.putString("deviceId", robot.deviceId);
      }
      if (doc["deviceSecret"].is<const char*>()) {
        robot.deviceSecret = doc["deviceSecret"].as<String>();
        preferences.putString("deviceSecret", robot.deviceSecret);
      }

      Serial.println("{\"ok\":true,\"event\":\"provisioned\",\"rebooting\":true}");
      robot.notificationTitle = "PROVISIONED";
      robot.notificationText = "Cloud config saved!";
      robot.notificationUntil = millis() + 1800UL;
      showNotification(display, robot);
      delay(400);
      ESP.restart();
    } else if (cmd == "status") {
      DB_JSON_DOC(out, 512);
      out["ok"] = true;
      out["firmware"] = DESKBUDDY_FIRMWARE_VERSION;
      out["wifiConnected"] = WiFi.status() == WL_CONNECTED;
      out["ssid"] = robot.wifiSsid;
      out["ip"] = WiFi.localIP().toString();
      out["deviceId"] = robot.deviceId;
      out["hasSecret"] = robot.deviceSecret.length() > 0;
      out["emotion"] = MOOD_NAMES[(int)robot.currentMood];
      out["screen"] = PAGE_NAMES[(int)robot.currentPage];
      serializeJson(out, Serial);
      Serial.println();
    } else if (cmd == "reboot") {
      Serial.println("{\"ok\":true,\"rebooting\":true}");
      delay(150);
      ESP.restart();
    }
  }
}

void connectWiFiNonBlocking(unsigned long now) {
  if (WiFi.status() == WL_CONNECTED) return;
  if (!robot.wifiSsid.length()) return;
  if (lastWifiAttempt != 0 && now - lastWifiAttempt < WIFI_RECONNECT_INTERVAL_MS) return;
  lastWifiAttempt = now;
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  WiFi.begin(robot.wifiSsid.c_str(), robot.wifiPass.c_str());
}

void nextScreen() {
  int next = ((int)robot.currentPage + 1) % 4;
  if (next == PAGE_WEATHER && !robot.showWeatherOnOled) next = PAGE_FOCUS;
  robot.currentPage = (ScreenPage)next;
}

void longPressAction() {
  switch (robot.currentPage) {
    case PAGE_FACE:
      robot.currentMood = (Emotion)(((int)robot.currentMood + 1) % MOOD_COUNT);
      nextMoodChangeAt = millis() + random(45000L, 90001L);
      break;
    case PAGE_CLOCK:
      robot.use24HourClock = !robot.use24HourClock;
      preferences.putBool("24hour", robot.use24HourClock);
      break;
    case PAGE_WEATHER:
      robot.notificationTitle = "WEATHER";
      robot.notificationText = "Updating weather...";
      robot.notificationUntil = millis() + 1600UL;
      fetchWeather(robot);
      break;
    case PAGE_FOCUS:
      if (robot.focusRunning) {
        robot.focusRunning = false;
      } else {
        if (robot.focusRemainingMs == 0) {
          robot.focusRemainingMs = robot.focusLengthMs;
          robot.focusFinished = false;
        }
        robot.focusRunning = true;
        robot.focusLastTick = millis();
      }
      break;
  }
}

void handleTouch(unsigned long now) {
  bool pressed = digitalRead(TOUCH_SENSOR_PIN) == HIGH;

  if (pressed != touchIsDown && now - lastTouchEdge > 45UL) {
    lastTouchEdge = now;
    touchIsDown = pressed;
    if (touchIsDown) {
      touchStartedAt = now;
      longPressHandled = false;
    } else if (!longPressHandled) {
      robot.lastInteractionMs = now;
      if (robot.sleepMode && robot.wakeBehavior != "Command only") {
        robot.sleepMode = false;
      } else {
        nextScreen();
      }
    }
  }

  if (touchIsDown && !longPressHandled && now - touchStartedAt >= 850UL) {
    longPressHandled = true;
    robot.lastInteractionMs = now;
    longPressAction();
  }
}

void updateEyeAnimation(unsigned long now) {
  if (!robot.animationEnabled) {
    robot.eyesBlinking = false;
    robot.eyeLookOffset = 0;
    return;
  }

  unsigned long easeMs = (unsigned long)max(8.0f, 16.0f / max(0.5f, robot.eyeSpeed));
  if (now - robot.lastEyeUpdateAt >= easeMs) {
    robot.lastEyeUpdateAt = now;
    if (robot.eyeLookOffset < robot.eyeLookTarget) robot.eyeLookOffset++;
    else if (robot.eyeLookOffset > robot.eyeLookTarget) robot.eyeLookOffset--;

    if (now >= robot.nextLookAt) {
      robot.eyeLookTarget = random(-3, 4);
      robot.nextLookAt = now + random(1800, 3800);
    }
  }

  if (!robot.eyesBlinking && now >= robot.nextBlinkAt) {
    robot.eyesBlinking = true;
    robot.blinkStartedAt = now;
    robot.blinkDuration = random(105, 175);
    robot.secondBlinkPending = (random(0, 6) == 0);
    robot.secondBlinkAt = now + robot.blinkDuration + 105UL;
    unsigned long baseWait = max((unsigned long)1200, (unsigned long)robot.blinkSpeedMs * 3UL);
    robot.nextBlinkAt = now + random((long)baseWait, (long)(baseWait * 2UL));
  }

  if (robot.eyesBlinking && now - robot.blinkStartedAt >= robot.blinkDuration) {
    robot.eyesBlinking = false;
  }

  if (!robot.eyesBlinking && robot.secondBlinkPending && now >= robot.secondBlinkAt) {
    robot.eyesBlinking = true;
    robot.blinkStartedAt = now;
    robot.blinkDuration = 95;
    robot.secondBlinkPending = false;
  }
}

void updateFocusTimer(unsigned long now) {
  if (!robot.focusRunning) return;
  unsigned long elapsed = now - robot.focusLastTick;
  robot.focusLastTick = now;

  if (elapsed >= robot.focusRemainingMs) {
    robot.focusRemainingMs = 0;
    robot.focusRunning = false;
    robot.focusFinished = true;
    robot.notificationTitle = robot.timerTitle;
    robot.notificationText = "Session complete!";
    robot.notificationUntil = now + 5000UL;
  } else {
    robot.focusRemainingMs -= elapsed;
  }
}

void updatePersonality(unsigned long now) {
  if ((robot.autoMoodEnabled || robot.randomEmotionMode) && now >= nextMoodChangeAt) {
    const Emotion idleMoods[] = {
      MOOD_NORMAL, MOOD_HAPPY, MOOD_THINKING, MOOD_SHY,
      MOOD_COOL, MOOD_SLEEPY, MOOD_CONFUSED, MOOD_BORED,
      MOOD_LOVE, MOOD_WINK, MOOD_EXCITED
    };
    Emotion nextMood = robot.currentMood;
    for (int tries = 0; tries < 8 && nextMood == robot.currentMood; tries++) {
      nextMood = idleMoods[random(0, sizeof(idleMoods) / sizeof(idleMoods[0]))];
    }
    robot.currentMood = nextMood;
    nextMoodChangeAt = now + (robot.randomEmotionMode ? 15000UL : (unsigned long)random(45000L, 90001L));
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  pinMode(TOUCH_SENSOR_PIN, INPUT_PULLDOWN);
  Wire.begin(OLED_SDA_PIN, OLED_SCL_PIN);

  if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_I2C_ADDR)) {
    Serial.println("SSD1306 not found. Check GPIO 8/9 wiring.");
    while (true) delay(1000);
  }

  loadNvsConfig();
  setOledBrightness(display, robot.brightness, false);
  setenv("TZ", robot.posixTz.c_str(), 1);
  tzset();
  randomSeed(esp_random());

  showBootMessage(display, "DESKBUDDY CLOUD", robot.deviceId.length() ? robot.deviceId.c_str() : "USB Provision Ready");
  delay(700);

  connectWiFiNonBlocking(millis());
  robot.nextBlinkAt = millis() + random(1800, 4500);
  robot.nextLookAt = millis() + random(1000, 2500);
  nextMoodChangeAt = millis() + random(45000L, 90001L);
  nextGreetingAt = millis() + 120000UL;
  robot.focusLastTick = millis();
  robot.lastInteractionMs = millis();
}

void loop() {
  unsigned long now = millis();

  handleSerialProvisioning();
  handleTouch(now);
  updateFocusTimer(now);
  updatePersonality(now);

  bool connectedNow = (WiFi.status() == WL_CONNECTED);
  if (!connectedNow) {
    connectWiFiNonBlocking(now);
  } else if (!wasWifiConnected) {
    Serial.printf("[DeskBuddy] Wi-Fi connected! IP: %s\n", WiFi.localIP().toString().c_str());
    if (!robot.deviceId.length() || !robot.deviceSecret.length()) {
      Serial.println("[DeskBuddy] Device credentials missing. Use Dashboard -> Devices -> USB Provision.");
    }
    if (robot.syncOnReconnect || !robot.clockIsValid) startNtpSync(robot);
    nextWeatherFetch = 0;
    lastPollAt = 0;
  }
  wasWifiConnected = connectedNow;

  if (robot.emotionDurationSec > 0 && (now - robot.emotionSetAtMs >= robot.emotionDurationSec * 1000UL)) {
    robot.currentMood = robot.defaultEmotion;
    robot.emotionDurationSec = 0;
  }

  if (robot.currentPage == PAGE_FACE) updateEyeAnimation(now);

  unsigned long renderInterval = (robot.currentPage == PAGE_FACE) ? 55UL : 250UL;
  if (now - lastRenderAt >= renderInterval) {
    lastRenderAt = now;
    setOledBrightness(display, robot.brightness, robot.sleepMode);

    if (robot.notificationText.length() > 0 && (long)(robot.notificationUntil - now) > 0) {
      showNotification(display, robot);
    } else {
      switch (robot.currentPage) {
        case PAGE_FACE: drawFacePage(display, robot); break;
        case PAGE_CLOCK: drawClockPage(display, robot); break;
        case PAGE_WEATHER: drawWeatherPage(display, robot, connectedNow); break;
        case PAGE_FOCUS: drawFocusPage(display, robot); break;
      }
    }
  }

  if (connectedNow && (lastPollAt == 0 || now - lastPollAt >= CLOUD_POLL_INTERVAL_MS)) {
    lastPollAt = now;
    pollCloudAndDispatch(robot, preferences, restartRequested);
    if (restartRequested) {
      delay(200);
      ESP.restart();
    }
  }

  if (connectedNow && now >= nextWeatherFetch) {
    fetchWeather(robot);
    nextWeatherFetch = now + (unsigned long)robot.weatherIntervalMin * 60000UL;
  }

  delay(3);
}
