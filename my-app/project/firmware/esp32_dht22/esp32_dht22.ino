// HydroVerde ESP32: DHT11 + Relay 2/3/4 + Django integration
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <time.h>
#include "secrets.h"

#define DHT_PIN 32
#define DHT_TYPE DHT11

#define RELAY_2_PIN 17  // Connected to In2 (DS2 channel)
#define RELAY_3_PIN 19  // Connected to In3 (DS3 channel)
#define RELAY_4_PIN 4   // Connected to In4 (DS4 channel / fans)

const char* INGEST_URL = "https://hydroverde-api.onrender.com/api/readings/ingest/";
const char* RELAY_URL = "https://hydroverde-api.onrender.com/api/readings/relay/";
const char* DEVICE_ID = "esp32-dht22";

static const char ONRENDER_ROOT_CA[] = R"EOF(-----BEGIN CERTIFICATE-----
MIIB4TCCAYegAwIBAgIRKjikHJYKBN5CsiilC+g0mAIwCgYIKoZIzj0EAwIwUDEkMCIGA1UECxMb
R2xvYmFsU2lnbiBFQ0MgUm9vdCBDQSAtIFI0MRMwEQYDVQQKEwpHbG9iYWxTaWduMRMwEQYDVQQD
EwpHbG9iYWxTaWduMB4XDTEyMTExMzAwMDAwMFoXDTM4MDExOTAzMTQwN1owUDEkMCIGA1UECxMb
R2xvYmFsU2lnbiBFQ0MgUm9vdCBDQSAtIFI0MRMwEQYDVQQKEwpHbG9iYWxTaWduMRMwEQYDVQQD
EwpHbG9iYWxTaWduMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEuMZ5049sJQ6fLjkZHAOkrprl
OQcJFspjsbmG+IpXwVfOQvpzofdlQv8ewQCybnMO/8ch5RikqtlxP6jUuc6MHaNCMEAwDgYDVR0P
AQH/BAQDAgEGMA8GA1UdEwEB/wQFMAMBAf8wHQYDVR0OBBYEFFSwe61FuOJAf/sKbvu+M8k8o4TV
MAoGCCqGSM49BAMCA0gAMEUCIQDckqGgE6bPA7DmxCGXkPoUVy0D7O48027KqGx2vKLeuwIgJ6iF
JzWbVsaj8kfSt24bAgAXqmemFZHe+pTsewv4n4Q=
-----END CERTIFICATE-----)EOF";

// Most HL-54S relay modules are active-low (LOW = ON, HIGH = OFF).
const bool ACTIVE_LOW = true;

// Adjust these thresholds to match your target conditions.
const float EXHAUST_AIR_TEMP_THRESHOLD_C = 30.0;
const float EXHAUST_HUMIDITY_THRESHOLD_PERCENT = 90.0;

DHT dht(DHT_PIN, DHT_TYPE);

unsigned long lastReadTime = 0;
const unsigned long READ_INTERVAL_MS = 2000;
unsigned long lastSendTime = 0;
const unsigned long SEND_INTERVAL_MS = 10000;
unsigned long lastRelayPollTime = 0;
const unsigned long RELAY_POLL_MS = 2000;

bool relay2State = false;
bool relay3State = false;
bool relay4State = false;
bool clockSynchronized = false;

bool synchronizeClock() {
  if (clockSynchronized || time(nullptr) > 1700000000) {
    clockSynchronized = true;
    return true;
  }

  configTime(0, 0, "pool.ntp.org", "time.cloudflare.com");
  for (int attempt = 0; attempt < 20; attempt++) {
    if (time(nullptr) > 1700000000) {
      clockSynchronized = true;
      return true;
    }
    delay(500);
  }

  Serial.println("Unable to set system time; HTTPS certificate validation cannot continue.");
  return false;
}

bool beginSecureRequest(HTTPClient& http, WiFiClientSecure& client, const char* url) {
  if (WiFi.status() != WL_CONNECTED || !synchronizeClock()) return false;

  client.setCACert(ONRENDER_ROOT_CA);
  http.setConnectTimeout(30000);
  http.setTimeout(30000);
  if (!http.begin(client, url)) {
    Serial.println("Unable to start HTTPS request.");
    return false;
  }
  return true;
}

void setRelay(int pin, const char* label, bool turnOn) {
  int level = ACTIVE_LOW ? (turnOn ? LOW : HIGH) : (turnOn ? HIGH : LOW);
  digitalWrite(pin, level);
  Serial.print(label);
  Serial.print(": ");
  Serial.println(turnOn ? "ON" : "OFF");
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("Connecting to %s", WIFI_SSID);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) {
    delay(500);
    Serial.print(".");
  }
  Serial.println(WiFi.status() == WL_CONNECTED
    ? " connected, IP " + WiFi.localIP().toString()
    : " failed");
}

void sendReading(float temperature, float humidity) {
  HTTPClient http;
  WiFiClientSecure client;
  if (!beginSecureRequest(http, client, INGEST_URL)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  http.addHeader("X-Device-ID", DEVICE_ID);
  String body = "{\"temperature\":" + String(temperature, 1)
              + ",\"humidity\":" + String(humidity, 1) + "}";
  int code = http.POST(body);
  Serial.printf("POST reading -> %d\n", code);
  if (code != 201) Serial.println(http.getString());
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
    bool nextRelay2 = response.indexOf("\"relay_2\":true") >= 0;
    bool nextRelay3 = response.indexOf("\"relay_3\":true") >= 0;
    bool nextRelay4 = response.indexOf("\"relay_4\":true") >= 0;
    if (nextRelay2 != relay2State) {
      relay2State = nextRelay2;
      setRelay(RELAY_2_PIN, "Relay 2 (DS2)", relay2State);
    }
    if (nextRelay3 != relay3State) {
      relay3State = nextRelay3;
      setRelay(RELAY_3_PIN, "Relay 3 (DS3)", relay3State);
    }
    if (nextRelay4 != relay4State) {
      relay4State = nextRelay4;
      setRelay(RELAY_4_PIN, "Relay 4 (DS4)", relay4State);
    }
  }
  http.end();
}

void updateRelayServer(bool fanOn) {
  HTTPClient http;
  WiFiClientSecure client;
  if (!beginSecureRequest(http, client, RELAY_URL)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  String body = fanOn ? "{\"relay_4\":true}" : "{\"relay_4\":false}";
  int code = http.POST(body);
  if (code != 200) Serial.printf("Relay state POST -> %d\n", code);
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(RELAY_2_PIN, OUTPUT);
  pinMode(RELAY_3_PIN, OUTPUT);
  pinMode(RELAY_4_PIN, OUTPUT);

  setRelay(RELAY_2_PIN, "Relay 2 (DS2)", false);
  setRelay(RELAY_3_PIN, "Relay 3 (DS3)", false);
  setRelay(RELAY_4_PIN, "Relay 4 (DS4)", false);

  dht.begin();
  WiFi.mode(WIFI_STA);
  connectWiFi();

  Serial.println("DHT11 + Relay 2/3/4 control ready.");
  Serial.println("Serial commands: '2on'/'2off', '3on'/'3off', '4on'/'4off', 'alloff'");
}

void loop() {
  unsigned long now = millis();
  connectWiFi();

  if (WiFi.status() == WL_CONNECTED && now - lastRelayPollTime >= RELAY_POLL_MS) {
    lastRelayPollTime = now;
    pollRelayState();
  }

  if (now - lastReadTime >= READ_INTERVAL_MS) {
    lastReadTime = now;

    float humidity = dht.readHumidity();
    float tempC = dht.readTemperature();

    if (isnan(humidity) || isnan(tempC)) {
      Serial.println("Failed to read from DHT11 sensor. Check wiring on GPIO 5.");
    } else {
      Serial.print("Temp: ");
      Serial.print(tempC, 1);
      Serial.print(" C | Humidity: ");
      Serial.print(humidity, 1);
      Serial.println(" %");

      bool fanShouldBeOn = tempC >= EXHAUST_AIR_TEMP_THRESHOLD_C ||
                           humidity >= EXHAUST_HUMIDITY_THRESHOLD_PERCENT;
      if (fanShouldBeOn != relay4State) {
        relay4State = fanShouldBeOn;
        setRelay(RELAY_4_PIN, "Relay 4 (DS4)", relay4State);
        updateRelayServer(relay4State);
      }
    }
  }

  if (WiFi.status() == WL_CONNECTED && now - lastSendTime >= SEND_INTERVAL_MS) {
    lastSendTime = now;
    float humidity = dht.readHumidity();
    float tempC = dht.readTemperature();
    sendReading(tempC, humidity);
  }

  if (Serial.available() > 0) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    cmd.toLowerCase();

    if (cmd == "2on") {
      setRelay(RELAY_2_PIN, "Relay 2 (DS2)", true);
    } else if (cmd == "2off") {
      setRelay(RELAY_2_PIN, "Relay 2 (DS2)", false);
    } else if (cmd == "3on") {
      setRelay(RELAY_3_PIN, "Relay 3 (DS3)", true);
    } else if (cmd == "3off") {
      setRelay(RELAY_3_PIN, "Relay 3 (DS3)", false);
    } else if (cmd == "4on") {
      setRelay(RELAY_4_PIN, "Relay 4 (DS4)", true);
    } else if (cmd == "4off") {
      setRelay(RELAY_4_PIN, "Relay 4 (DS4)", false);
    } else if (cmd == "alloff") {
      setRelay(RELAY_2_PIN, "Relay 2 (DS2)", false);
      setRelay(RELAY_3_PIN, "Relay 3 (DS3)", false);
      setRelay(RELAY_4_PIN, "Relay 4 (DS4)", false);
    }
  }
}