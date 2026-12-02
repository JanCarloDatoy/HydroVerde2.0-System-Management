#include <WiFi.h>
#include <HTTPClient.h>
#include <OneWire.h>
#include <DallasTemperature.h>

const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* INGEST_URL = "http://YOUR_PC_LAN_IP:8000/api/readings/ingest/";
const char* DEVICE_KEY = "YOUR_DEVICE_API_KEY";
const char* DEVICE_ID = "water-sensor-1";

const int PH_PIN = 34;
const int ONE_WIRE_BUS = 26;
const int TRIG_PIN = 5;
const int ECHO_PIN = 18;
float phNeutralVoltage = 2.50;
float phSlope = -5.70;
const float TANK_FULL_DISTANCE_CM = 10.0;
const float TANK_EMPTY_DISTANCE_CM = 80.0;
const unsigned long SEND_INTERVAL_MS = 10000;

OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature waterTempSensor(&oneWire);
unsigned long lastSend = 0;

float readPHVoltage() {
  long sum = 0;
  for (int i = 0; i < 20; i++) { sum += analogRead(PH_PIN); delay(10); }
  return ((sum / 20.0) / 4095.0) * 3.3;
}

float readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW); delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  return duration == 0 ? -1.0 : (duration * 0.0343) / 2.0;
}

float distanceToWaterPercent(float distanceCm) {
  if (distanceCm < 0) return NAN;
  float percent = ((TANK_EMPTY_DISTANCE_CM - distanceCm) /
                   (TANK_EMPTY_DISTANCE_CM - TANK_FULL_DISTANCE_CM)) * 100.0;
  return constrain(percent, 0.0, 100.0);
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA); WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(500); }
}

void sendReading(float phValue, float waterTempC, float waterLevel) {
  HTTPClient http;
  http.begin(INGEST_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  http.addHeader("X-Device-ID", DEVICE_ID);
  String body = "{";
  if (!isnan(phValue)) body += "\"ph\":" + String(phValue, 2) + ",";
  if (!isnan(waterTempC)) body += "\"temperature\":" + String(waterTempC, 1) + ",";
  if (!isnan(waterLevel)) body += "\"water_level\":" + String(waterLevel, 1) + ",";
  if (body.endsWith(",")) body.remove(body.length() - 1);
  body += "}";
  int code = http.POST(body);
  Serial.printf("POST %s -> %d\n", body.c_str(), code);
  if (code != 201) Serial.println(http.getString());
  http.end();
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12); analogSetAttenuation(ADC_11db);
  pinMode(TRIG_PIN, OUTPUT); pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);
  waterTempSensor.begin();
  connectWiFi();
}

void loop() {
  connectWiFi();
  unsigned long now = millis();
  if (now - lastSend < SEND_INTERVAL_MS) return;
  lastSend = now;

  float phVoltage = readPHVoltage();
  float phValue = 7.0 + ((phVoltage - phNeutralVoltage) * phSlope);
  waterTempSensor.requestTemperatures();
  float waterTempC = waterTempSensor.getTempCByIndex(0);
  float distanceCm = readDistanceCm();
  float waterLevel = distanceToWaterPercent(distanceCm);

  if (waterTempC == DEVICE_DISCONNECTED_C) waterTempC = NAN;
  if (phValue < 0 || phValue > 14) phValue = NAN;
  Serial.printf("pH: %.2f | Water temp: %.1f C | Distance: %.1f cm | Water level: %.1f %%\n", phValue, waterTempC, distanceCm, waterLevel);
  if (WiFi.status() == WL_CONNECTED) sendReading(phValue, waterTempC, waterLevel);
}
