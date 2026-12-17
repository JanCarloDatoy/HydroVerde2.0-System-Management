#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <time.h>
#include "secrets.h"

const char* RELAY_URL = "https://hydroverde-api.onrender.com/api/readings/relay/";
const char* CONTROL_URL = "https://hydroverde-api.onrender.com/api/readings/control/";
const char* INGEST_URL = "https://hydroverde-api.onrender.com/api/readings/ingest/";
const char* DEVICE_ID = "hydroverde-main-esp32";
const char* TIME_ZONE = "Asia/Manila";
const time_t MINIMUM_VALID_TIME = 1795132800;

// C1: water pump, C2/D2: reservoir fan, C3/D3: light, C4: exhaust fan
const int RELAY_PINS[4] = {16, 17, 18, 19};
const bool ACTIVE_LOW = true;
const uint8_t RELAY_ON = ACTIVE_LOW ? LOW : HIGH;
const uint8_t RELAY_OFF = ACTIVE_LOW ? HIGH : LOW;
const unsigned long RELAY_POLL_MS = 2000;
const unsigned long CONTROL_POLL_MS = 2000;
const unsigned long WIFI_RETRY_MS = 10000;

#define DHT_PIN 13
#define DHT_TYPE DHT11

const int TRIG_PIN = 27;
const int ECHO_PIN = 26;
const int WATER_TEMP_PIN = 25;
const float TANK_FULL_DISTANCE_CM = 10.0;
const float TANK_EMPTY_DISTANCE_CM = 80.0;
const float RESERVOIR_FAN_WATER_TEMP_C = 28.0;
const float EXHAUST_FAN_AIR_TEMP_ON_C = 35.0;
const float EXHAUST_FAN_AIR_TEMP_OFF_C = 30.0;
const float EXHAUST_FAN_HUMIDITY_PERCENT = 90.0;
const unsigned long SENSOR_INTERVAL_MS = 1000;
const unsigned long CLOCK_DISPLAY_INTERVAL_MS = 1000;

OneWire oneWire(WATER_TEMP_PIN);
DallasTemperature waterTempSensor(&oneWire);
bool relayState[4] = {false, false, false, false};
unsigned long lastRelayPoll = 0;
unsigned long lastControlPoll = 0;
unsigned long manualCommandUntil = 0;
DHT dht(DHT_PIN, DHT_TYPE);
unsigned long lastSensorSend = 0;
unsigned long lastClockDisplay = 0;
unsigned long lastWiFiAttempt = 0;
bool wifiStatusReported = false;
bool clockSynchronized = false;
String controlMode = "Manual";
String lightOnTime = "18:00";
String lightOffTime = "05:00";
String waterPumpOnTime = "06:30";
String waterPumpOffTime = "07:00";
String reservoirPumpOnTime = "08:00";
String reservoirPumpOffTime = "08:15";

void setChannel(int index, bool turnOn) {
  if (index < 0 || index > 3) return;
  digitalWrite(RELAY_PINS[index], turnOn ? RELAY_ON : RELAY_OFF);
  relayState[index] = turnOn;
  Serial.printf("C%d (GPIO %d) -> %s\n", index + 1, RELAY_PINS[index], turnOn ? "ON" : "OFF");
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiStatusReported) {
      wifiStatusReported = true;
      Serial.printf("ESP32 WiFi connected, IP: %s\n", WiFi.localIP().toString().c_str());
    }
    return;
  }

  wifiStatusReported = false;
  if (millis() - lastWiFiAttempt < WIFI_RETRY_MS) return;
  lastWiFiAttempt = millis();
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.println("Attempting WiFi connection.");
}

bool synchronizeClock() {
  if (clockSynchronized || time(nullptr) >= MINIMUM_VALID_TIME) {
    clockSynchronized = true;
    return true;
  }

  configTzTime(TIME_ZONE, "pool.ntp.org", "time.cloudflare.com");
  for (int attempt = 0; attempt < 20; attempt++) {
    const time_t currentTime = time(nullptr);
    if (currentTime >= MINIMUM_VALID_TIME) {
      clockSynchronized = true;
      Serial.printf("System time synchronized (UTC epoch): %lld\n", (long long)currentTime);
      return true;
    }
    delay(500);
  }

  Serial.println("Unable to set system time; HTTPS certificate validation cannot continue.");
  return false;
}

void printSystemClock() {
  const time_t currentTime = time(nullptr);
  if (!clockSynchronized || currentTime < MINIMUM_VALID_TIME) return;

  struct tm localTime;
  if (localtime_r(&currentTime, &localTime) == nullptr) return;

  char clockText[24];
  if (strftime(clockText, sizeof(clockText), "%Y-%m-%d %H:%M:%S", &localTime) > 0) {
    Serial.printf("System clock (%s): %s\n", TIME_ZONE, clockText);
  }
}

bool beginSecureRequest(HTTPClient& http, WiFiClientSecure& client, const char* url) {
  if (WiFi.status() != WL_CONNECTED || !synchronizeClock()) return false;

  client.useBuiltinCACertBundle();
  http.setConnectTimeout(30000);
  http.setTimeout(30000);
  if (!http.begin(client, url)) {
    Serial.println("Unable to start HTTPS request.");
    return false;
  }
  return true;
}

void printRequestError(WiFiClientSecure& client, int code) {
  if (code >= 0) return;

  Serial.println(HTTPClient::errorToString(code));
  char tlsError[128];
  int tlsErrorCode = client.lastError(tlsError, sizeof(tlsError));
  Serial.printf("TLS/socket error %d: %s\n", tlsErrorCode, tlsError);
}

bool parseRelayState(const String& response, int index, bool& state) {
  const String field = "\"relay_" + String(index + 1) + "\"";
  const int fieldPosition = response.indexOf(field);
  if (fieldPosition < 0) return false;

  int valuePosition = response.indexOf(':', fieldPosition + field.length());
  if (valuePosition < 0) return false;
  valuePosition++;

  while (valuePosition < response.length() &&
         (response[valuePosition] == ' ' || response[valuePosition] == '\t' ||
          response[valuePosition] == '\r' || response[valuePosition] == '\n')) {
    valuePosition++;
  }

  const String value = response.substring(valuePosition, valuePosition + 5);
  if (value.startsWith("true")) {
    state = true;
    return true;
  }
  if (value.startsWith("false")) {
    state = false;
    return true;
  }
  return false;
}

String parseJsonString(const String& response, const String& field, const String& fallback) {
  const String needle = "\"" + field + "\":";
  int position = response.indexOf(needle);
  if (position < 0) return fallback;
  position += needle.length();
  while (position < response.length() &&
         (response[position] == ' ' || response[position] == '\"')) {
    position++;
  }
  int end = response.indexOf('"', position);
  if (end < 0) return fallback;
  return response.substring(position, end);
}

void pollControlConfig() {
  HTTPClient http;
  WiFiClientSecure client;
  if (!beginSecureRequest(http, client, CONTROL_URL)) return;
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int code = http.GET();
  if (code == 200) {
    String response = http.getString();
    String mode = parseJsonString(response, "mode", "Manual");
    if (mode == "Automatic" || mode == "Schedule" || mode == "Manual") {
      controlMode = mode;
    }

    lightOnTime = parseJsonString(response, "onTime", "18:00");
    lightOffTime = parseJsonString(response, "offTime", "05:00");
    waterPumpOnTime = parseJsonString(response, "onTime", "06:30");
    waterPumpOffTime = parseJsonString(response, "offTime", "07:00");
    reservoirPumpOnTime = parseJsonString(response, "onTime", "08:00");
    reservoirPumpOffTime = parseJsonString(response, "offTime", "08:15");

    int lightPosition = response.indexOf("\"light\"");
    int waterPosition = response.indexOf("\"waterPump\"");
    int reservoirPosition = response.indexOf("\"reservoirPump\"");
    if (lightPosition >= 0) {
      String lightSection = response.substring(lightPosition);
      lightOnTime = parseJsonString(lightSection, "onTime", lightOnTime);
      lightOffTime = parseJsonString(lightSection, "offTime", lightOffTime);
    }
    if (waterPosition >= 0) {
      String waterSection = response.substring(waterPosition);
      waterPumpOnTime = parseJsonString(waterSection, "onTime", waterPumpOnTime);
      waterPumpOffTime = parseJsonString(waterSection, "offTime", waterPumpOffTime);
    }
    if (reservoirPosition >= 0) {
      String reservoirSection = response.substring(reservoirPosition);
      reservoirPumpOnTime = parseJsonString(reservoirSection, "onTime", reservoirPumpOnTime);
      reservoirPumpOffTime = parseJsonString(reservoirSection, "offTime", reservoirPumpOffTime);
    }
  } else {
    Serial.printf("GET control config -> %d\n", code);
    printRequestError(client, code);
  }
  http.end();
}

void pollRelayState() {
  HTTPClient http;
  WiFiClientSecure client;
  if (!beginSecureRequest(http, client, RELAY_URL)) return;
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int code = http.GET();
  if (code == 200) {
    String response = http.getString();
    for (int i = 0; i < 4; i++) {
      bool shouldBeOn = false;
      if (parseRelayState(response, i, shouldBeOn) && shouldBeOn != relayState[i]) {
        setChannel(i, shouldBeOn);
      }
    }
  } else {
    Serial.printf("GET relay state -> %d\n", code);
    printRequestError(client, code);
  }
  http.end();
}

void updateRelayServer(int index, bool turnOn) {
  HTTPClient http;
  WiFiClientSecure client;
  if (!beginSecureRequest(http, client, RELAY_URL)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);

  String body = "{\"relay_" + String(index + 1) + "\":";
  body += turnOn ? "true}" : "false}";

  int code = http.POST(body);
  Serial.printf("Server relay_%d -> %d\n", index + 1, code);
  printRequestError(client, code);
  if (code >= 0 && code != 200) Serial.println(http.getString());
  http.end();
}

void setAutomaticChannel(int index, bool turnOn) {
  if (relayState[index] == turnOn) return;
  setChannel(index, turnOn);
  if (WiFi.status() == WL_CONNECTED) updateRelayServer(index, turnOn);
}

String currentLocalTime() {
  time_t now = time(nullptr);
  struct tm localTime;
  if (localtime_r(&now, &localTime) == nullptr) return "";
  char text[6];
  if (strftime(text, sizeof(text), "%H:%M", &localTime) == 0) return "";
  return String(text);
}

bool timeWithin(String current, String onTime, String offTime) {
  if (current.length() != 5 || onTime.length() != 5 || offTime.length() != 5) return false;
  if (onTime < offTime) return current >= onTime && current < offTime;
  if (onTime > offTime) return current >= onTime || current < offTime;
  return false;
}

void applyScheduleMode() {
  String now = currentLocalTime();
  if (now.length() == 0) return;
  setAutomaticChannel(2, timeWithin(now, lightOnTime, lightOffTime));
  setAutomaticChannel(0, timeWithin(now, waterPumpOnTime, waterPumpOffTime));
  setAutomaticChannel(1, timeWithin(now, reservoirPumpOnTime, reservoirPumpOffTime));
}

void applyAutomaticMode(float airTemperature, float waterTemperature, float humidity, float waterLevel) {
  String now = currentLocalTime();
  setAutomaticChannel(2, timeWithin(now, "18:00", "05:00"));
  setAutomaticChannel(0, !isnan(waterLevel) && waterLevel < 30.0);
  setAutomaticChannel(1, !isnan(waterTemperature) && waterTemperature >= RESERVOIR_FAN_WATER_TEMP_C);

  bool exhaustFanShouldBeOn = relayState[3];
  if (!isnan(airTemperature)) {
    if (airTemperature >= EXHAUST_FAN_AIR_TEMP_ON_C) {
      exhaustFanShouldBeOn = true;
    } else if (
        airTemperature <= EXHAUST_FAN_AIR_TEMP_OFF_C &&
        (isnan(humidity) || humidity < EXHAUST_FAN_HUMIDITY_PERCENT)) {
      exhaustFanShouldBeOn = false;
    }
  }
  if (!isnan(humidity) && humidity >= EXHAUST_FAN_HUMIDITY_PERCENT) {
    exhaustFanShouldBeOn = true;
  }
  setAutomaticChannel(3, exhaustFanShouldBeOn);
}

void setChannelAndSync(int index, bool turnOn) {
  manualCommandUntil = millis() + 2500;
  setChannel(index, turnOn);
  if (WiFi.status() == WL_CONNECTED) updateRelayServer(index, turnOn);
}

float readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  if (duration == 0) return -1.0;
  return (duration * 0.0343) / 2.0;
}

float distanceToWaterPercent(float distanceCm) {
  if (distanceCm < 0) return NAN;
  float percent = ((TANK_EMPTY_DISTANCE_CM - distanceCm) /
                   (TANK_EMPTY_DISTANCE_CM - TANK_FULL_DISTANCE_CM)) * 100.0;
  if (percent < 0) percent = 0;
  if (percent > 100) percent = 100;
  return percent;
}

void appendJsonNumber(String& body, const char* field, float value, unsigned int decimals, bool& first) {
  if (isnan(value)) return;
  if (!first) body += ",";
  body += "\"" + String(field) + "\":" + String(value, decimals);
  first = false;
}

void sendSensorReadings() {
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();
  waterTempSensor.requestTemperatures();
  float waterTemperature = waterTempSensor.getTempCByIndex(0);
  if (waterTemperature == DEVICE_DISCONNECTED_C) waterTemperature = NAN;

  float distanceCm = readDistanceCm();
  float waterLevel = distanceToWaterPercent(distanceCm);

  if (controlMode == "Schedule") {
    applyScheduleMode();
  } else if (controlMode == "Automatic") {
    applyAutomaticMode(temperature, waterTemperature, humidity, waterLevel);
  }

  if (isnan(waterTemperature)) {
    Serial.println("Water temp: FAILED");
  } else {
    Serial.printf("Water temp: %.1f C\n", waterTemperature);
  }

  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("DHT11 read failed.");
  } else {
    Serial.printf("Air temp: %.1f C | Humidity: %.1f %% | Distance: %.1f cm | Water level: %.1f %%\n",
                  temperature, humidity, distanceCm, waterLevel);
  }

  if (WiFi.status() != WL_CONNECTED) return;
  if (isnan(waterLevel) && isnan(humidity) && isnan(temperature) && isnan(waterTemperature)) return;

  String body = "{";
  bool first = true;
  appendJsonNumber(body, "temperature", temperature, 1, first);
  appendJsonNumber(body, "water_temperature", waterTemperature, 1, first);
  appendJsonNumber(body, "humidity", humidity, 1, first);
  appendJsonNumber(body, "water_level", waterLevel, 1, first);
  body += "}";

  HTTPClient http;
  WiFiClientSecure client;
  if (!beginSecureRequest(http, client, INGEST_URL)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  http.addHeader("X-Device-ID", DEVICE_ID);

  int code = http.POST(body);
  Serial.printf("POST reading -> %d\n", code);
  printRequestError(client, code);
  if (code >= 0 && code != 201) Serial.println(http.getString());
  http.end();
}

void setup() {
  Serial.begin(115200);
  setenv("TZ", TIME_ZONE, 1);
  tzset();
  for (int i = 0; i < 4; i++) {
    pinMode(RELAY_PINS[i], OUTPUT);
    digitalWrite(RELAY_PINS[i], RELAY_OFF);
  }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWiFiAttempt = millis();
  Serial.println("HydroVerde relay controller ready.");
  Serial.printf("C1=Water pump C2/D2=Reservoir fan C3/D3=Light C4=Exhaust fan; clock timezone=%s\n", TIME_ZONE);
  Serial.println("Commands: 1on/1off, 2on/2off, 3on/3off, 4on/4off");
  Serial.println("Short commands: 1/2/3/4 toggle each relay; alloff");

  dht.begin();
  waterTempSensor.begin();
  Serial.printf("DS18B20 sensors found: %d\n", waterTempSensor.getDeviceCount());
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);
}

void loop() {
  unsigned long now = millis();
  connectWiFi();
  if (now - lastClockDisplay >= CLOCK_DISPLAY_INTERVAL_MS) {
    lastClockDisplay = now;
    printSystemClock();
  }
  if (WiFi.status() == WL_CONNECTED && now - lastRelayPoll >= RELAY_POLL_MS) {
    lastRelayPoll = now;
    if ((int32_t)(millis() - manualCommandUntil) >= 0) pollRelayState();
  }
  if (WiFi.status() == WL_CONNECTED && now - lastControlPoll >= CONTROL_POLL_MS) {
    lastControlPoll = now;
    pollControlConfig();
  }

  if (Serial.available() > 0) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    cmd.toLowerCase();

    manualCommandUntil = millis() + 2000;

    if (cmd == "alloff" || cmd == "o") {
      for (int i = 0; i < 4; i++) setChannelAndSync(i, false);
    } else if (cmd == "allon" || cmd == "a") {
      for (int i = 0; i < 4; i++) setChannelAndSync(i, true);
    } else {
      for (int i = 0; i < 4; i++) {
        String channel = String(i + 1);
        if (cmd == channel + "on") {
          setChannelAndSync(i, true);
        } else if (cmd == channel + "off") {
          setChannelAndSync(i, false);
        } else if (cmd == channel) {
          setChannelAndSync(i, !relayState[i]);
        }
      }
    }
  }

  if (now < manualCommandUntil) {
    delay(100);
  }

  if (WiFi.status() == WL_CONNECTED && now - lastSensorSend >= SENSOR_INTERVAL_MS) {
    lastSensorSend = now;
    sendSensorReadings();
  }
}