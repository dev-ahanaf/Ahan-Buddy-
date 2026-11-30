#pragma once
#include <Arduino.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <time.h>

enum ScreenPage { PAGE_FACE, PAGE_CLOCK, PAGE_WEATHER, PAGE_FOCUS };

enum Emotion {
  MOOD_NORMAL, MOOD_HAPPY, MOOD_SAD, MOOD_ANGRY,
  MOOD_SURPRISED, MOOD_SLEEPY, MOOD_LOVE, MOOD_CONFUSED,
  MOOD_LAUGHING, MOOD_CRYING, MOOD_SHY, MOOD_EXCITED,
  MOOD_THINKING, MOOD_BORED, MOOD_COOL, MOOD_WINK,
  MOOD_SCARED, MOOD_DIZZY, MOOD_CURIOUS, MOOD_PROUD,
  MOOD_NERVOUS, MOOD_SICK, MOOD_COUNT
};

static const char* PAGE_NAMES[] = {"Face", "Clock", "Weather", "Focus"};
static const char* MOOD_NAMES[] = {
  "Normal", "Happy", "Sad", "Angry", "Surprised", "Sleepy",
  "Love", "Confused", "Laughing", "Crying", "Shy", "Excited",
  "Thinking", "Bored", "Cool", "Wink", "Scared", "Dizzy",
  "Curious", "Proud", "Nervous", "Sick"
};

struct RobotState {
  // Provisioned cloud & Wi-Fi credentials (persisted in NVS)
  String wifiSsid = "";
  String wifiPass = "";
  String cloudFunctionsUrl = "";
  String deviceId = "";
  String deviceSecret = "";

  // Screen & mood state (preserving V4)
  ScreenPage currentPage = PAGE_FACE;
  ScreenPage defaultScreen = PAGE_FACE;
  ScreenPage idleScreen = PAGE_FACE;
  Emotion currentMood = MOOD_NORMAL;
  Emotion defaultEmotion = MOOD_HAPPY;
  String wakeBehavior = "Touch or command";

  // Emotion studio tuning
  String eyeShape = "classic";
  String mouthExpression = "auto";
  float eyeSize = 1.0f;
  float eyeSpacing = 1.0f;
  uint16_t blinkSpeedMs = 850;
  float eyeSpeed = 1.0f;
  uint32_t emotionDurationSec = 0;
  unsigned long emotionSetAtMs = 0;
  bool randomEmotionMode = false;
  bool idleEmotionMode = true;

  // Display settings
  uint8_t brightness = 85;
  bool animationEnabled = true;
  bool startupAnimation = true;
  bool sleepMode = false;
  uint32_t screenTimeoutSec = 0;

  // Clock settings
  bool use24HourClock = true;
  bool clockIsValid = false;
  String timezone = "Asia/Dhaka";
  String posixTz = "BDT-6";
  bool autoNtpSync = true;
  bool syncOnReconnect = true;

  // Personality settings
  String buddyName = "DeskBuddy";
  String greetingMessage = "Hey there! Ready to make today awesome?";
  String startupGreeting = "I am back. Missed me?";
  bool autoMoodEnabled = true;
  bool randomGreetingsEnabled = true;

  // Weather
  String cityLabel = "Dhaka";
  double weatherLatitude = 23.8103;
  double weatherLongitude = 90.4125;
  uint32_t weatherIntervalMin = 15;
  bool showWeatherOnOled = true;
  float weatherTemperature = 0.0f;
  float weatherWind = 0.0f;
  int weatherHumidity = 0;
  bool weatherIsValid = false;
  String weatherCondition = "No weather data";

  // Focus / Countdown timer
  uint32_t focusLengthMs = 25UL * 60UL * 1000UL;
  unsigned long focusRemainingMs = 25UL * 60UL * 1000UL;
  unsigned long focusLastTick = 0;
  bool focusRunning = false;
  bool focusFinished = false;
  String timerTitle = "FOCUS TIMER";

  // Notification overlay
  String notificationTitle = "DESKBUDDY MESSAGE";
  String notificationText = "";
  unsigned long notificationUntil = 0;

  // Eye animation state (preserved from V4)
  bool eyesBlinking = false;
  bool secondBlinkPending = false;
  unsigned long secondBlinkAt = 0;
  unsigned long blinkStartedAt = 0;
  unsigned long blinkDuration = 135;
  unsigned long nextBlinkAt = 0;
  unsigned long nextLookAt = 0;
  unsigned long lastEyeUpdateAt = 0;
  int eyeLookOffset = 0;
  int eyeLookTarget = 0;

  // Sync & diagnostics
  int settingsVersion = 0;
  unsigned long lastInteractionMs = 0;
  String lastError = "";
};

inline Emotion moodFromString(const String& name) {
  for (int i = 0; i < MOOD_COUNT; i++) {
    if (name.equalsIgnoreCase(MOOD_NAMES[i])) return (Emotion)i;
  }
  return MOOD_NORMAL;
}

inline ScreenPage screenFromString(const String& name) {
  if (name.equalsIgnoreCase("Clock")) return PAGE_CLOCK;
  if (name.equalsIgnoreCase("Weather")) return PAGE_WEATHER;
  if (name.equalsIgnoreCase("Focus") || name.equalsIgnoreCase("Notifications")) return PAGE_FOCUS;
  return PAGE_FACE;
}

inline void setOledBrightness(Adafruit_SSD1306& display, uint8_t pct, bool asleep) {
  uint8_t contrast = asleep ? 2 : (uint8_t)map(constrain(pct, 10, 100), 10, 100, 18, 255);
  display.ssd1306_command(SSD1306_SETCONTRAST);
  display.ssd1306_command(contrast);
}

inline bool validEpoch() {
  return time(nullptr) > 1700000000;
}

inline String getClockString(const RobotState& s) {
  if (!validEpoch()) return "--:--";
  time_t now = time(nullptr);
  struct tm t;
  localtime_r(&now, &t);
  char buffer[16];
  strftime(buffer, sizeof(buffer), s.use24HourClock ? "%H:%M" : "%I:%M %p", &t);
  return String(buffer);
}

inline String getDateString() {
  if (!validEpoch()) return "Date unavailable";
  time_t now = time(nullptr);
  struct tm t;
  localtime_r(&now, &t);
  char buffer[24];
  strftime(buffer, sizeof(buffer), "%a, %d %b %Y", &t);
  return String(buffer);
}

inline String formatDuration(unsigned long ms) {
  unsigned long seconds = ms / 1000UL;
  char buffer[8];
  snprintf(buffer, sizeof(buffer), "%02lu:%02lu", seconds / 60UL, seconds % 60UL);
  return String(buffer);
}

inline void showBootMessage(Adafruit_SSD1306& display, const char* first, const char* second) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 20);
  display.println(first);
  display.setCursor(0, 36);
  display.println(second);
  display.display();
}

// Preserved V4 expressive eye renderer with eyeSize/eyeSpacing/eyeShape scaling support
inline void drawEye(Adafruit_SSD1306& display, int x, int y, const RobotState& s, bool blink, int look, bool rightEye) {
  Emotion mood = s.currentMood;
  if (s.sleepMode) {
    display.drawLine(x + 2, y + 15, x + 28, y + 15, SSD1306_WHITE);
    return;
  }

  if (mood == MOOD_WINK && !rightEye) {
    display.drawLine(x + 2, y + 16, x + 28, y + 16, SSD1306_WHITE);
    display.drawLine(x + 6, y + 17, x + 24, y + 17, SSD1306_WHITE);
    return;
  }

  if (blink) {
    display.drawLine(x + 2, y + 15, x + 28, y + 15, SSD1306_WHITE);
    display.drawLine(x + 5, y + 16, x + 25, y + 16, SSD1306_WHITE);
    return;
  }

  if (mood == MOOD_HAPPY || mood == MOOD_LOVE || mood == MOOD_LAUGHING || mood == MOOD_PROUD) {
    display.drawLine(x + 2, y + 18, x + 14, y + 7, SSD1306_WHITE);
    display.drawLine(x + 14, y + 7, x + 27, y + 18, SSD1306_WHITE);
    display.drawLine(x + 3, y + 19, x + 14, y + 9, SSD1306_WHITE);
    display.drawLine(x + 14, y + 9, x + 26, y + 19, SSD1306_WHITE);
    if (mood == MOOD_LOVE) {
      display.fillCircle(x + 9, y + 12, 3, SSD1306_WHITE);
      display.fillCircle(x + 20, y + 12, 3, SSD1306_WHITE);
    }
    return;
  }

  if (mood == MOOD_CURIOUS) {
    display.fillRoundRect(x, y, 30, 28, 9, SSD1306_WHITE);
    display.fillCircle(x + 15 + look, y + 9, 5, SSD1306_BLACK);
    display.fillCircle(x + 17 + look, y + 7, 2, SSD1306_WHITE);
    return;
  }

  if (mood == MOOD_SICK) {
    display.fillRoundRect(x, y + 2, 30, 26, 8, SSD1306_WHITE);
    display.fillRect(x, y + 2, 30, 12, SSD1306_BLACK);
    display.fillCircle(x + 15 + look, y + 20, 4, SSD1306_BLACK);
    return;
  }

  if (mood == MOOD_SURPRISED || mood == MOOD_SCARED || mood == MOOD_EXCITED) {
    int radius = (mood == MOOD_EXCITED) ? 13 : 12;
    display.fillCircle(x + 15, y + 14, radius, SSD1306_WHITE);
    if (mood == MOOD_EXCITED) {
      display.drawLine(x + 15, y + 3, x + 15, y + 9, SSD1306_BLACK);
      display.drawLine(x + 4, y + 14, x + 10, y + 14, SSD1306_BLACK);
      display.drawLine(x + 20, y + 14, x + 26, y + 14, SSD1306_BLACK);
    }
    display.fillCircle(x + 15 + look, y + 14, mood == MOOD_SCARED ? 4 : 5, SSD1306_BLACK);
    display.fillCircle(x + 17 + look, y + 12, 2, SSD1306_WHITE);
    return;
  }

  if (mood == MOOD_SLEEPY || mood == MOOD_BORED) {
    display.fillRoundRect(x, y + 5, 30, 23, 8, SSD1306_WHITE);
    display.fillRect(x, y + 5, 30, mood == MOOD_SLEEPY ? 12 : 8, SSD1306_BLACK);
    display.fillCircle(x + 15 + look, y + 21, 4, SSD1306_BLACK);
    return;
  }

  if (mood == MOOD_COOL) {
    display.fillRoundRect(x - 1, y + 5, 32, 18, 5, SSD1306_WHITE);
    display.fillRoundRect(x + 2, y + 8, 11, 12, 3, SSD1306_BLACK);
    display.fillRoundRect(x + 17, y + 8, 11, 12, 3, SSD1306_BLACK);
    display.drawPixel(x + 5, y + 10, SSD1306_WHITE);
    display.drawPixel(x + 20, y + 10, SSD1306_WHITE);
    display.drawLine(x + 13, y + 13, x + 17, y + 13, SSD1306_WHITE);
    return;
  }

  int w = constrain((int)(30.0f * s.eyeSize), 18, 36);
  int h = constrain((int)(28.0f * s.eyeSize), 16, 32);
  if (s.eyeShape == "narrow") h = max(12, h / 2);
  int radius = s.eyeShape == "pixel" ? 0 : (s.eyeShape == "rounded" ? min(w, h) / 2 : 9);
  int ox = x + (30 - w) / 2;
  int oy = y + (28 - h) / 2;

  display.fillRoundRect(ox, oy, w, h, radius, SSD1306_WHITE);
  int pupilY = (mood == MOOD_THINKING) ? (oy + 8) : (oy + h / 2);
  int pupilX = ox + w / 2 + look;

  if (mood == MOOD_DIZZY) {
    display.drawCircle(pupilX, pupilY, 5, SSD1306_BLACK);
    display.drawLine(pupilX - 3, pupilY - 3, pupilX + 3, pupilY + 3, SSD1306_BLACK);
    display.drawLine(pupilX + 3, pupilY - 3, pupilX - 3, pupilY + 3, SSD1306_BLACK);
  } else {
    int pupilRadius = (mood == MOOD_NERVOUS) ? 4 : 6;
    display.fillCircle(pupilX, pupilY, pupilRadius, SSD1306_BLACK);
    display.fillCircle(pupilX + 2, pupilY - 3, 2, SSD1306_WHITE);
  }

  if (mood == MOOD_ANGRY) {
    display.drawLine(ox + 1, oy - 2, ox + w - 2, oy + 5, SSD1306_WHITE);
    display.drawLine(ox + 2, oy - 1, ox + w - 2, oy + 6, SSD1306_WHITE);
  } else if (mood == MOOD_SAD || mood == MOOD_CRYING) {
    display.drawLine(ox + 2, oy + 2, ox + w / 2, oy - 2, SSD1306_WHITE);
  } else if (mood == MOOD_CONFUSED || mood == MOOD_THINKING) {
    display.drawLine(ox + 2, oy - 2, ox + 12, oy + 1, SSD1306_WHITE);
  } else if (mood == MOOD_SHY || mood == MOOD_NERVOUS) {
    display.drawLine(ox + 3, oy + 1, ox + 13, oy - 1, SSD1306_WHITE);
  } else if (mood == MOOD_PROUD) {
    display.drawLine(ox + 3, oy + 1, ox + 13, oy - 2, SSD1306_WHITE);
  }
}

inline void drawMouth(Adafruit_SSD1306& display, const RobotState& s) {
  Emotion mood = s.currentMood;
  if (s.mouthExpression == "smile" ||
      (s.mouthExpression == "auto" && (mood == MOOD_HAPPY || mood == MOOD_LOVE || mood == MOOD_EXCITED || mood == MOOD_PROUD))) {
    display.drawLine(53, 51, 59, 58, SSD1306_WHITE);
    display.drawLine(59, 58, 69, 58, SSD1306_WHITE);
    display.drawLine(69, 58, 75, 51, SSD1306_WHITE);
  } else if (s.mouthExpression == "auto" && mood == MOOD_LAUGHING) {
    display.fillRoundRect(54, 51, 20, 11, 5, SSD1306_WHITE);
    display.drawLine(57, 54, 71, 54, SSD1306_BLACK);
  } else if (s.mouthExpression == "sad" ||
             (s.mouthExpression == "auto" && (mood == MOOD_SAD || mood == MOOD_CRYING))) {
    display.drawLine(53, 59, 59, 54, SSD1306_WHITE);
    display.drawLine(59, 54, 69, 54, SSD1306_WHITE);
    display.drawLine(69, 54, 75, 59, SSD1306_WHITE);
  } else if (s.mouthExpression == "open" ||
             (s.mouthExpression == "auto" && (mood == MOOD_SURPRISED || mood == MOOD_SCARED || mood == MOOD_CURIOUS || mood == MOOD_DIZZY))) {
    display.drawCircle(64, 55, mood == MOOD_SCARED ? 5 : 4, SSD1306_WHITE);
  } else if (s.mouthExpression == "smirk" ||
             (s.mouthExpression == "auto" && (mood == MOOD_CONFUSED || mood == MOOD_THINKING))) {
    display.drawLine(58, 55, 65, 57, SSD1306_WHITE);
    display.drawLine(65, 57, 73, 53, SSD1306_WHITE);
  } else if (s.mouthExpression == "wave" ||
             (s.mouthExpression == "auto" && (mood == MOOD_NERVOUS || mood == MOOD_SICK))) {
    display.drawLine(55, 55, 60, 57, SSD1306_WHITE);
    display.drawLine(60, 57, 65, 54, SSD1306_WHITE);
    display.drawLine(65, 54, 70, 57, SSD1306_WHITE);
    display.drawLine(70, 57, 75, 55, SSD1306_WHITE);
  } else {
    display.drawLine(58, 56, 70, 56, SSD1306_WHITE);
  }
}

inline void drawMoodDecorations(Adafruit_SSD1306& display, Emotion currentMood) {
  if (currentMood == MOOD_LOVE) {
    display.fillCircle(13, 31, 2, SSD1306_WHITE);
    display.fillCircle(17, 31, 2, SSD1306_WHITE);
    display.drawPixel(15, 35, SSD1306_WHITE);
    display.fillCircle(111, 31, 2, SSD1306_WHITE);
    display.fillCircle(115, 31, 2, SSD1306_WHITE);
    display.drawPixel(113, 35, SSD1306_WHITE);
  } else if (currentMood == MOOD_CRYING) {
    display.drawLine(43, 43, 41, 51, SSD1306_WHITE);
    display.drawPixel(40, 53, SSD1306_WHITE);
    display.drawLine(99, 43, 101, 51, SSD1306_WHITE);
    display.drawPixel(102, 53, SSD1306_WHITE);
  } else if (currentMood == MOOD_SLEEPY) {
    display.setCursor(105, 18); display.print("z");
    display.setCursor(113, 12); display.print("Z");
  } else if (currentMood == MOOD_EXCITED) {
    display.drawPixel(10, 23, SSD1306_WHITE);
    display.drawPixel(116, 23, SSD1306_WHITE);
    display.drawLine(13, 19, 16, 22, SSD1306_WHITE);
    display.drawLine(112, 19, 115, 22, SSD1306_WHITE);
  } else if (currentMood == MOOD_SHY) {
    display.drawLine(12, 48, 19, 50, SSD1306_WHITE);
    display.drawLine(109, 48, 116, 50, SSD1306_WHITE);
  } else if (currentMood == MOOD_THINKING) {
    display.drawCircle(111, 21, 2, SSD1306_WHITE);
    display.drawCircle(117, 15, 1, SSD1306_WHITE);
  } else if (currentMood == MOOD_CURIOUS) {
    display.setCursor(112, 15); display.print("?");
  }
}

inline void drawFacePage(Adafruit_SSD1306& display, const RobotState& s) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);

  String label = s.buddyName;
  if (label.length() > 10) label = label.substring(0, 10);
  display.setCursor(0, 0);
  display.print(label);

  display.setCursor(75, 0);
  display.print(getClockString(s));
  display.drawFastHLine(0, 10, 128, SSD1306_WHITE);

  int shift = (int)((s.eyeSpacing - 1.0f) * 10.0f);
  int leftX = constrain(21 - shift, 6, 30);
  int rightX = constrain(77 + shift, 68, 92);

  drawEye(display, leftX, 19, s, s.eyesBlinking, s.eyeLookOffset, false);
  drawEye(display, rightX, 19, s, s.eyesBlinking, s.eyeLookOffset, true);
  if (!s.sleepMode) {
    drawMoodDecorations(display, s.currentMood);
    drawMouth(display, s);
  }
  display.display();
}

inline void drawClockPage(Adafruit_SSD1306& display, const RobotState& s) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print("DESKBUDDY CLOCK");
  display.drawFastHLine(0, 11, 128, SSD1306_WHITE);

  if (!validEpoch()) {
    display.setCursor(8, 25);
    display.println("Waiting for time sync");
    display.setCursor(8, 42);
    display.println(s.timezone);
    display.display();
    return;
  }

  display.setTextSize(2);
  String clockText = getClockString(s);
  int16_t x1, y1;
  uint16_t w, h;
  display.getTextBounds(clockText, 0, 0, &x1, &y1, &w, &h);
  display.setCursor((128 - w) / 2, 20);
  display.print(clockText);

  display.setTextSize(1);
  display.setCursor(14, 46);
  display.print(getDateString());
  display.setCursor(0, 57);
  display.print(s.timezone);
  display.display();
}

inline void drawWeatherPage(Adafruit_SSD1306& display, const RobotState& s, bool wifiConnected) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print("WEATHER: ");
  display.print(s.cityLabel);
  display.drawFastHLine(0, 11, 128, SSD1306_WHITE);

  if (!s.weatherIsValid) {
    display.setCursor(8, 25);
    display.println("Weather unavailable");
    display.setCursor(8, 42);
    display.println(wifiConnected ? "Hold touch to retry" : "Offline - no update");
    display.display();
    return;
  }

  display.setTextSize(2);
  display.setCursor(0, 17);
  display.print(s.weatherTemperature, 1);
  display.print(" C");
  display.setTextSize(1);
  display.setCursor(0, 39);
  display.print(s.weatherCondition);
  display.setCursor(0, 51);
  display.print("H:");
  display.print(s.weatherHumidity);
  display.print("% Wind:");
  display.print(s.weatherWind, 1);
  display.print("k");
  display.display();
}

inline void drawFocusPage(Adafruit_SSD1306& display, const RobotState& s) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print(s.timerTitle);
  display.drawFastHLine(0, 11, 128, SSD1306_WHITE);

  display.setTextSize(3);
  String duration = formatDuration(s.focusRemainingMs);
  int16_t x1, y1;
  uint16_t w, h;
  display.getTextBounds(duration, 0, 0, &x1, &y1, &w, &h);
  display.setCursor((128 - w) / 2, 22);
  display.print(duration);

  display.setTextSize(1);
  display.setCursor(0, 53);
  if (s.focusFinished) display.print("Done! Hold to restart");
  else if (s.focusRunning) display.print("Running - hold to pause");
  else display.print("Paused - hold to start");
  display.display();
}

inline void showNotification(Adafruit_SSD1306& display, const RobotState& s) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.drawRoundRect(3, 8, 122, 48, 6, SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(10, 16);
  display.println(s.notificationTitle.substring(0, 18));
  display.drawFastHLine(10, 27, 108, SSD1306_WHITE);
  display.setCursor(10, 33);
  display.println(s.notificationText.substring(0, 18));
  if (s.notificationText.length() > 18) {
    display.setCursor(10, 43);
    display.println(s.notificationText.substring(18, 36));
  }
  display.display();
}
