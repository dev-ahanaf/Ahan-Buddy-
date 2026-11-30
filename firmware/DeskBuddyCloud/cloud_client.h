#pragma once
#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <WiFi.h>
#include "config.h"
#include "oled_faces.h"

#if defined(ARDUINOJSON_VERSION_MAJOR) && ARDUINOJSON_VERSION_MAJOR >= 7
  #define DB_JSON_DOC(name, sz) JsonDocument name
#else
  #define DB_JSON_DOC(name, sz) DynamicJsonDocument name(sz)
#endif

inline String posixTzForName(const String& tzName) {
  if (tzName == "Asia/Dhaka") return "BDT-6";
  if (tzName == "Asia/Kolkata") return "IST-5:30";
  if (tzName == "Asia/Singapore") return "SGT-8";
  if (tzName == "Asia/Tokyo") return "JST-9";
  if (tzName == "Europe/London") return "GMT0BST,M3.5.0/1,M10.5.0";
  if (tzName == "America/New_York") return "EST5EDT,M3.2.0,M11.1.0";
  return "UTC0";
}

inline void startNtpSync(RobotState& s) {
  if (WiFi.status() != WL_CONNECTED) return;
  configTzTime(s.posixTz.c_str(), "pool.ntp.org", "time.google.com");
  setenv("TZ", s.posixTz.c_str(), 1);
  tzset();
  if (validEpoch()) {
    s.clockIsValid = true;
  }
}

inline String weatherNameFromCode(int code) {
  if (code == 0) return "Clear sky";
  if (code == 1) return "Mainly clear";
  if (code == 2) return "Partly cloudy";
  if (code == 3) return "Overcast";
  if (code == 45 || code == 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code == 85 || code == 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Unknown";
}

inline bool fetchWeather(RobotState& s) {
  if (WiFi.status() != WL_CONNECTED) return false;

  char url[240];
  snprintf(
    url,
    sizeof(url),
    "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
    s.weatherLatitude,
    s.weatherLongitude
  );

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient https;
  https.setTimeout(6000);
  if (!https.begin(client, url)) return false;

  int status = https.GET();
  if (status != HTTP_CODE_OK) {
    https.end();
    return false;
  }

  String payload = https.getString();
  https.end();

  DB_JSON_DOC(doc, 2048);
  if (deserializeJson(doc, payload)) return false;
  JsonVariant current = doc["current"];
  if (current.isNull()) return false;

  s.weatherTemperature = current["temperature_2m"] | 0.0f;
  s.weatherHumidity = current["relative_humidity_2m"] | 0;
  s.weatherWind = current["wind_speed_10m"] | 0.0f;
  s.weatherCondition = weatherNameFromCode(current["weather_code"] | -1);
  s.weatherIsValid = true;
  return true;
}

inline void applySettingsJson(JsonObject settings, RobotState& s, Preferences& prefs) {
  if (settings.isNull()) return;
  bool isInitialSync = (s.settingsVersion == 0);
  if (settings["version"].is<int>()) s.settingsVersion = settings["version"].as<int>();

  JsonObject em = settings["emotion_config"];
  if (!em.isNull()) {
    if (em["emotion"].is<const char*>()) s.currentMood = moodFromString(em["emotion"].as<String>());
    if (em["eyeShape"].is<const char*>()) s.eyeShape = em["eyeShape"].as<String>();
    if (em["mouthExpression"].is<const char*>()) s.mouthExpression = em["mouthExpression"].as<String>();
    if (em["eyeSize"].is<float>()) s.eyeSize = em["eyeSize"].as<float>();
    if (em["eyeSpacing"].is<float>()) s.eyeSpacing = em["eyeSpacing"].as<float>();
    if (em["blinkSpeedMs"].is<int>()) s.blinkSpeedMs = em["blinkSpeedMs"].as<uint16_t>();
    if (em["eyeSpeed"].is<float>()) s.eyeSpeed = em["eyeSpeed"].as<float>();
    if (em["durationSeconds"].is<uint32_t>()) s.emotionDurationSec = em["durationSeconds"].as<uint32_t>();
    if (em["randomEmotionMode"].is<bool>()) s.randomEmotionMode = em["randomEmotionMode"].as<bool>();
    if (em["idleEmotionMode"].is<bool>()) s.idleEmotionMode = em["idleEmotionMode"].as<bool>();
    s.emotionSetAtMs = millis();
  }

  JsonObject clk = settings["clock_config"];
  if (!clk.isNull()) {
    if (clk["format"].is<const char*>()) {
      s.use24HourClock = String(clk["format"].as<const char*>()) == "24-hour";
      prefs.putBool("24hour", s.use24HourClock);
    }
    if (clk["timezone"].is<const char*>()) {
      s.timezone = clk["timezone"].as<String>();
      s.posixTz = posixTzForName(s.timezone);
    }
    if (clk["autoNtpSync"].is<bool>()) s.autoNtpSync = clk["autoNtpSync"].as<bool>();
    if (clk["syncOnReconnect"].is<bool>()) s.syncOnReconnect = clk["syncOnReconnect"].as<bool>();
    if (s.autoNtpSync) startNtpSync(s);
  }

  JsonObject disp = settings["display_config"];
  if (!disp.isNull()) {
    if (disp["brightness"].is<int>()) s.brightness = disp["brightness"].as<uint8_t>();
    if (disp["animationEnabled"].is<bool>()) s.animationEnabled = disp["animationEnabled"].as<bool>();
    if (disp["startupAnimation"].is<bool>()) s.startupAnimation = disp["startupAnimation"].as<bool>();
    if (disp["sleepMode"].is<bool>()) s.sleepMode = disp["sleepMode"].as<bool>();
    if (disp["screenTimeoutSeconds"].is<uint32_t>()) s.screenTimeoutSec = disp["screenTimeoutSeconds"].as<uint32_t>();
    if (disp["wakeBehavior"].is<const char*>()) s.wakeBehavior = disp["wakeBehavior"].as<String>();
    if (disp["defaultScreen"].is<const char*>()) {
      s.defaultScreen = screenFromString(disp["defaultScreen"].as<String>());
      if (isInitialSync) s.currentPage = s.defaultScreen;
    }
    if (disp["idleScreen"].is<const char*>()) {
      s.idleScreen = screenFromString(disp["idleScreen"].as<String>());
    }
  }

  JsonObject pers = settings["personality_config"];
  if (!pers.isNull()) {
    if (pers["robotName"].is<const char*>()) {
      s.buddyName = pers["robotName"].as<String>();
      prefs.putString("buddyName", s.buddyName);
    }
    if (pers["greetingMessage"].is<const char*>()) s.greetingMessage = pers["greetingMessage"].as<String>();
    if (pers["startupGreeting"].is<const char*>()) s.startupGreeting = pers["startupGreeting"].as<String>();
    if (pers["randomGreetings"].is<bool>()) s.randomGreetingsEnabled = pers["randomGreetings"].as<bool>();
    if (pers["defaultEmotion"].is<const char*>()) s.defaultEmotion = moodFromString(pers["defaultEmotion"].as<String>());
    if (pers["autoMoodChanges"].is<bool>()) {
      s.autoMoodEnabled = pers["autoMoodChanges"].as<bool>();
      prefs.putBool("autoMood", s.autoMoodEnabled);
    }
  }

  JsonObject wx = settings["weather_config"];
  if (!wx.isNull()) {
    if (wx["city"].is<const char*>()) s.cityLabel = wx["city"].as<String>();
    if (wx["latitude"].is<double>()) s.weatherLatitude = wx["latitude"].as<double>();
    if (wx["longitude"].is<double>()) s.weatherLongitude = wx["longitude"].as<double>();
    if (wx["refreshIntervalMinutes"].is<uint32_t>()) s.weatherIntervalMin = wx["refreshIntervalMinutes"].as<uint32_t>();
    if (wx["showOnOled"].is<bool>()) s.showWeatherOnOled = wx["showOnOled"].as<bool>();
  }
}

inline bool sendCommandAck(const RobotState& s, const String& commandId, bool success, const String& errMsg) {
  if (!s.cloudFunctionsUrl.length() || !s.deviceId.length() || !s.deviceSecret.length()) return false;

  WiFiClientSecure client;
  if (ROOT_CA_PEM != nullptr) client.setCACert(ROOT_CA_PEM);
  else client.setInsecure();

  HTTPClient http;
  if (!http.begin(client, s.cloudFunctionsUrl + "/device-ack")) return false;
  http.setTimeout(5000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-id", s.deviceId);
  http.addHeader("x-device-secret", s.deviceSecret);

  DB_JSON_DOC(doc, 512);
  doc["commandId"] = commandId;
  doc["success"] = success;
  if (!success && errMsg.length()) doc["errorMessage"] = errMsg;
  doc["currentEmotion"] = MOOD_NAMES[(int)s.currentMood];
  doc["currentScreen"] = PAGE_NAMES[(int)s.currentPage];

  String body;
  serializeJson(doc, body);
  int code = http.POST(body);
  http.end();
  return code >= 200 && code < 300;
}

inline void pollCloudAndDispatch(RobotState& s, Preferences& prefs, bool& restartRequested) {
  if (WiFi.status() != WL_CONNECTED) return;
  if (!s.cloudFunctionsUrl.length() || !s.deviceId.length() || !s.deviceSecret.length()) return;

  WiFiClientSecure client;
  if (ROOT_CA_PEM != nullptr) client.setCACert(ROOT_CA_PEM);
  else client.setInsecure();

  HTTPClient http;
  if (!http.begin(client, s.cloudFunctionsUrl + "/device-poll")) {
    s.lastError = "HTTP begin failed";
    return;
  }

  http.setTimeout(6000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-id", s.deviceId);
  http.addHeader("x-device-secret", s.deviceSecret);

  DB_JSON_DOC(reqDoc, 768);
  reqDoc["wifiConnected"] = true;
  reqDoc["wifiSsid"] = WiFi.SSID();
  reqDoc["wifiRssi"] = WiFi.RSSI();
  reqDoc["ipAddress"] = WiFi.localIP().toString();
  reqDoc["currentEmotion"] = MOOD_NAMES[(int)s.currentMood];
  reqDoc["currentScreen"] = PAGE_NAMES[(int)s.currentPage];
  reqDoc["uptimeSeconds"] = millis() / 1000UL;
  reqDoc["firmwareVersion"] = DESKBUDDY_FIRMWARE_VERSION;
  reqDoc["freeHeap"] = ESP.getFreeHeap();
  reqDoc["settingsVersion"] = s.settingsVersion;
  if (s.lastError.length()) reqDoc["lastError"] = s.lastError;

  String reqBody;
  serializeJson(reqDoc, reqBody);
  int httpCode = http.POST(reqBody);
  if (httpCode != 200) {
    s.lastError = "Poll HTTP " + String(httpCode);
    Serial.printf("[DeskBuddy] Cloud poll failed: HTTP %d\n", httpCode);
    http.end();
    return;
  }

  DB_JSON_DOC(resDoc, 4096);
  DeserializationError err = deserializeJson(resDoc, http.getString());
  http.end();
  if (err) {
    s.lastError = "JSON parse error";
    Serial.println("[DeskBuddy] Poll JSON parse failed");
    return;
  }
  s.lastError = "";
  static bool loggedCloudConnect = false;
  if (!loggedCloudConnect) {
    loggedCloudConnect = true;
    Serial.println("[DeskBuddy] Connected to DeskBuddy Cloud!");
  }

  if (!resDoc["settings"].isNull()) {
    applySettingsJson(resDoc["settings"].as<JsonObject>(), s, prefs);
  }

  JsonArray commands = resDoc["commands"].as<JsonArray>();
  for (JsonObject cmd : commands) {
    String cmdId = cmd["id"] | "";
    String cmdType = cmd["command_type"] | "";
    JsonObject payload = cmd["payload"].as<JsonObject>();
    bool ok = true;
    String cmdErr = "";

    if (cmdType == "set_emotion") {
      if (payload["emotion"].is<const char*>()) s.currentMood = moodFromString(payload["emotion"].as<String>());
      if (payload["eyeShape"].is<const char*>()) s.eyeShape = payload["eyeShape"].as<String>();
      if (payload["mouthExpression"].is<const char*>()) s.mouthExpression = payload["mouthExpression"].as<String>();
      if (payload["eyeSize"].is<float>()) s.eyeSize = payload["eyeSize"].as<float>();
      if (payload["eyeSpacing"].is<float>()) s.eyeSpacing = payload["eyeSpacing"].as<float>();
      if (payload["blinkSpeedMs"].is<int>()) s.blinkSpeedMs = payload["blinkSpeedMs"].as<uint16_t>();
      if (payload["eyeSpeed"].is<float>()) s.eyeSpeed = payload["eyeSpeed"].as<float>();
      if (payload["durationSeconds"].is<uint32_t>()) s.emotionDurationSec = payload["durationSeconds"].as<uint32_t>();
      s.emotionSetAtMs = millis();
      s.currentPage = PAGE_FACE;
      s.sleepMode = false;
    } else if (cmdType == "sync_clock") {
      if (!payload["clockConfig"].isNull()) {
        JsonObject clk = payload["clockConfig"];
        if (clk["format"].is<const char*>()) {
          s.use24HourClock = String(clk["format"].as<const char*>()) == "24-hour";
          prefs.putBool("24hour", s.use24HourClock);
        }
        if (clk["timezone"].is<const char*>()) {
          s.timezone = clk["timezone"].as<String>();
          s.posixTz = posixTzForName(s.timezone);
        }
      }
      startNtpSync(s);
    } else if (cmdType == "update_display") {
      if (payload["brightness"].is<int>()) s.brightness = payload["brightness"].as<uint8_t>();
      if (payload["animationEnabled"].is<bool>()) s.animationEnabled = payload["animationEnabled"].as<bool>();
      if (payload["sleepMode"].is<bool>()) s.sleepMode = payload["sleepMode"].as<bool>();
      if (payload["defaultScreen"].is<const char*>()) {
        s.defaultScreen = screenFromString(payload["defaultScreen"].as<String>());
        s.currentPage = s.defaultScreen;
      }
    } else if (cmdType == "update_personality") {
      if (payload["robotName"].is<const char*>()) {
        s.buddyName = payload["robotName"].as<String>();
        prefs.putString("buddyName", s.buddyName);
      }
      if (payload["defaultEmotion"].is<const char*>()) s.defaultEmotion = moodFromString(payload["defaultEmotion"].as<String>());
      if (payload["autoMoodChanges"].is<bool>()) {
        s.autoMoodEnabled = payload["autoMoodChanges"].as<bool>();
        prefs.putBool("autoMood", s.autoMoodEnabled);
      }
    } else if (cmdType == "update_weather") {
      if (payload["city"].is<const char*>()) s.cityLabel = payload["city"].as<String>();
      if (payload["latitude"].is<double>()) s.weatherLatitude = payload["latitude"].as<double>();
      if (payload["longitude"].is<double>()) s.weatherLongitude = payload["longitude"].as<double>();
      if (payload["showOnOled"].is<bool>()) s.showWeatherOnOled = payload["showOnOled"].as<bool>();
      fetchWeather(s);
    } else if (cmdType == "send_notification") {
      s.notificationTitle = payload["title"] | "DESKBUDDY MESSAGE";
      s.notificationText = payload["message"] | "";
      uint32_t dur = payload["durationSeconds"] | 10;
      s.notificationUntil = millis() + (unsigned long)dur * 1000UL;
      s.sleepMode = false;
    } else if (cmdType == "start_timer") {
      s.timerTitle = payload["title"] | "FOCUS TIMER";
      uint32_t dur = payload["durationSeconds"] | 1500;
      s.focusLengthMs = (unsigned long)dur * 1000UL;
      s.focusRemainingMs = s.focusLengthMs;
      s.focusLastTick = millis();
      s.focusRunning = true;
      s.focusFinished = false;
      s.currentPage = PAGE_FOCUS;
      s.sleepMode = false;
    } else if (cmdType == "stop_timer") {
      s.focusRunning = false;
    } else if (cmdType == "restart_device") {
      restartRequested = true;
    } else if (cmdType == "restore_backup" || cmdType == "sync_settings" || cmdType == "check_firmware") {
      // Handled by settings sync above
    } else {
      ok = false;
      cmdErr = "Unsupported command";
    }

    sendCommandAck(s, cmdId, ok, cmdErr);
  }
}
