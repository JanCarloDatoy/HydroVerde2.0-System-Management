#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>

const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* RELAY_URL = "http://YOUR_PC_LAN_IP:8000/api/readings/relay/";
const char* DEVICE_KEY = "YOUR_DEVICE_API_KEY";
const char* INGEST_URL = "http://YOUR_PC_LAN_IP:8000/api/readings/ingest/";
const char* DEVICE_ID = "hydroverde-main-esp32";

// C1: water pump, C2: unused, C3: reservoir fan, C4: exhaust fan
const int RELAY_PINS[4] = {16, 17, 18, 19};
const bool ACTIVE_LOW = true;
const uint8_t RELAY_ON = ACTIVE_LOW ? LOW : HIGH;
const uint8_t RELAY_OFF = ACTIVE_LOW ? HIGH : LOW;
const unsigned long RELAY_POLL_MS = 500;

#define DHT_PIN 13
#define DHT_TYPE DHT11

const int TRIG_PIN = 27;
const int ECHO_PIN = 26;
const int WATER_TEMP_PIN = 25;
const float TANK_FULL_DISTANCE_CM = 10.0;
const float TANK_EMPTY_DISTANCE_CM = 80.0;
const unsigned long SENSOR_INTERVAL_MS = 10000;

OneWire oneWire(WATER_TEMP_PIN);
DallasTemperature waterTempSensor(&oneWire);
DHT dht(DHT_PIN, DHT_TYPE);
bool relayState[4] = {false, false, false, false};
unsigned long lastRelayPoll = 0;
unsigned long manualCommandUntil = 0;
unsigned long lastSensorSend = 0;

void setChannel(int index, bool turnOn) {
  if (index < 0 || index > 3) return;
  digitalWrite(RELAY_PINS[index], turnOn ? RELAY_ON : RELAY_OFF);
  relayState[index] = turnOn;
  Serial.printf("C%d (GPIO %d) -> %s\n", index + 1, RELAY_PINS[index], turnOn ? "ON" : "OFF");
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (WiFi.status() == WL_IDLE_STATUS) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void pollRelayState() {
  HTTPClient http;
  http.setTimeout(2000); // Set HTTP timeout to 2 seconds
  http.begin(RELAY_URL);
  http.setTimeout(1500);
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int code = http.GET();
  if (code == 200) {
    String response = http.getString();
    for (int i = 0; i < 4; i++) {
      String field = "\"relay_" + String(i + 1) + "\":true";
      bool shouldBeOn = response.indexOf(field) >= 0;
      if (shouldBeOn != relayState[i]) setChannel(i, shouldBeOn);
    }
  }
  http.end();
}

void updateRelayServer(int index, bool turnOn) {
  HTTPClient http;
  http.begin(RELAY_URL);
  http.setTimeout(1500);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);

  String body = "{\"relay_" + String(index + 1) + "\":";
  body += turnOn ? "true}" : "false}";

  int code = http.POST(body);
  Serial.printf("Server relay_%d -> %d\n", index + 1, code);
  http.end();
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
  return duration == 0 ? -1.0 : (duration * 0.0343) / 2.0;
}

float distanceToWaterPercent(float distanceCm) {
  if (distanceCm < 0) return NAN;
  float percent = ((TANK_EMPTY_DISTANCE_CM - distanceCm) /
                   (TANK_EMPTY_DISTANCE_CM - TANK_FULL_DISTANCE_CM)) * 100.0;
  if (percent < 0) percent = 0;
  if (percent > 100) percent = 100;
  return percent;
}

void sendSensorReadings() {
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();
  waterTempSensor.requestTemperatures();
  float waterTemperature = waterTempSensor.getTempCByIndex(0);
  if (waterTemperature == DEVICE_DISCONNECTED_C) waterTemperature = NAN;

  float distanceCm = readDistanceCm();
  float waterLevel = distanceToWaterPercent(distanceCm);

  if (isnan(waterTemperature)) {
    Serial.println("DS18B20 water temperature read failed.");
  }
  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("DHT11 read failed.");
  } else {
    Serial.printf("Air temp: %.1f C | Water temp: %.1f C | Humidity: %.1f %% | Distance: %.1f cm | Water level: %.1f %%\n",
                  temperature, waterTemperature, humidity, distanceCm, waterLevel);
  }

  if (WiFi.status() != WL_CONNECTED || isnan(humidity) || isnan(temperature)) return;

  String body = "{";
  body += "\"temperature\":" + String(temperature, 1) + ",";
  if (!isnan(waterTemperature)) {
    body += "\"water_temperature\":" + String(waterTemperature, 1) + ",";
  }
  body += "\"humidity\":" + String(humidity, 1);
  if (!isnan(waterLevel)) body += ",\"water_level\":" + String(waterLevel, 1);
  body += "}";

  HTTPClient http;
  http.begin(INGEST_URL);
  http.setTimeout(1500);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  http.addHeader("X-Device-ID", DEVICE_ID);

  int code = http.POST(body);
  Serial.printf("POST %s -> %d\n", body.c_str(), code);
  if (code != 201) Serial.println(http.getString());
  http.end();
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 4; i++) {
    pinMode(RELAY_PINS[i], OUTPUT);
    digitalWrite(RELAY_PINS[i], RELAY_OFF);
  }
  WiFi.mode(WIFI_STA); connectWiFi();
  Serial.println("HydroVerde relay controller ready.");
  Serial.println("C1=Water pump C2=Unused C3=Reservoir fan C4=Exhaust fan");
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
  if (WiFi.status() == WL_CONNECTED && now - lastRelayPoll >= RELAY_POLL_MS) {
    lastRelayPoll = now;
    if (millis() >= manualCommandUntil) pollRelayState();
  }
  if (WiFi.status() == WL_CONNECTED && now - lastSensorSend >= SENSOR_INTERVAL_MS) {
    lastSensorSend = now;
    sendSensorReadings();
  }
  if (Serial.available() > 0) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    cmd.toLowerCase();

    if (cmd == "alloff" || cmd == "o") {
      for (int i = 0; i < 4; i++) setChannelAndSync(i, false);
    } else if (cmd == "allon" || cmd == "a") {
      for (int i = 0; i < 4; i++) setChannelAndSync(i, true);
    } else {
      for (int i = 0; i < 4; i++) {
        String channel = String(i + 1);
        if (cmd == channel + "on") setChannelAndSync(i, true);
        else if (cmd == channel + "off") setChannelAndSync(i, false);
        else if (cmd == channel) setChannelAndSync(i, !relayState[i]);
      }
    }
  }
}
