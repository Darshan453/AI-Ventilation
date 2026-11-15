/*
 * VentTwin testbed node — ESP32 sketch.
 *
 * Publishes one JSON reading per SENSING_INTERVAL_S to
 *   venttwin/pilot/<node_id>/reading
 * with exactly the payload the Node ingestion service expects:
 *   { node_id, node_label, zone, role, height_m, temp_c, rh, sim_day, sim_min }
 *
 * `sim_day` / `sim_min` are produced by NTP time on a real board. On the
 * testbed the simulator (sensing/src/sim.js) publishes the same shape with
 * compressed clock values, so the rest of the pipeline is identical.
 *
 * Fan node (role = "fan") also subscribes to venttwin/pilot/fan/cmd and drives
 * a relay — with a local interlock so a stop command cannot cut a mandatory
 * extract while the relay reports the shift as occupied.
 *
 * Libraries: PubSubClient, ArduinoJson (v6), OneWire, DallasTemperature, DHT.
 */
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>
#include <time.h>

// ---- site configuration ----------------------------------------------------
const char *WIFI_SSID = "CHANGE_ME";
const char *WIFI_PASS = "CHANGE_ME";
const char *MQTT_HOST = "192.168.1.20";
const uint16_t MQTT_PORT = 1883;
const char *ZONE_ID = "pilot";
const char *ZONE_NAME = "MILLING SIFTING";

const char *NODE_ID = "n-w1";
const char *NODE_LABEL = "Mill station 1";
const char *NODE_ROLE = "worker"; // worker | ceiling | heat | supply | exhaust | outdoor
const float NODE_HEIGHT_M = 1.2f;

const uint32_t SENSING_INTERVAL_S = 60;
const uint32_t MQTT_RETRY_MS = 5000;

// ---- wiring -----------------------------------------------------------------
const int PIN_ONEWIRE = 4; // DS18B20 (waterproof probe)
const int PIN_DHT = 15;    // DHT22 (relative humidity)
const int PIN_RELAY = 26;  // fan relay, active low
const int PIN_OCCUPIED = 27; // site "shift occupied" contact, optional

OneWire oneWire(PIN_ONEWIRE);
DallasTemperature probes(&oneWire);
DHT dht(PIN_DHT, DHT22);
WiFiClient net;
PubSubClient mqtt(net);

String topicRead;
String topicCmd;

uint32_t lastSample = 0;
bool relayOn = false;
bool mandatoryExtract = true;

void configureClock() {
  // NTP; the testbed does not need this (compressed clock is sent by the sim).
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
}

bool mqttConnect() {
  if (mqtt.connected()) return true;
  String clientId = String("esp32-") + NODE_ID;
  if (!mqtt.connect(clientId.c_str())) return false;
  if (strcmp(NODE_ROLE, "fan") == 0) {
    mqtt.subscribe(topicCmd.c_str());
  }
  return true;
}

void onCommand(char *topic, byte *payload, unsigned int length) {
  if (strcmp(topic, topicCmd.c_str()) != 0) return;
  StaticJsonDocument<128> doc;
  if (deserializeJson(doc, payload, length) != DeserializationError::Ok) return;
  bool want = doc["on"] | false;
  bool occupied = digitalRead(PIN_OCCUPIED) == HIGH;
  // Local interlock: mandatory extract cannot be stopped during a shift even
  // if the broker, the UI or the controller is wrong.
  if (!want && occupied && mandatoryExtract) {
    Serial.println("[interlock] stop refused during occupied shift");
    return;
  }
  relayOn = want;
  digitalWrite(PIN_RELAY, relayOn ? LOW : HIGH);
  StaticJsonDocument<96> state;
  state["on"] = relayOn;
  state["kw"] = relayOn ? 0.75 : 0.0;
  state["ts"] = (uint32_t)time(nullptr);
  char out[96];
  size_t n = serializeJson(state, out, sizeof(out));
  mqtt.publish("venttwin/pilot/fan/state", (const uint8_t *)out, n, false);
}

void publishReading() {
  probes.requestTemperatures();
  float tempC = probes.getTempCByIndex(0);
  float rh = dht.readHumidity();
  if (tempC < -50 || tempC > 120) {
    Serial.println("[sensor] probe fault, reading skipped");
    return;
  }

  time_t now = time(nullptr);
  struct tm tmNow;
  localtime_r(&now, &tmNow);

  StaticJsonDocument<256> doc;
  doc["node_id"] = NODE_ID;
  doc["node_label"] = NODE_LABEL;
  doc["zone"] = ZONE_NAME;
  doc["role"] = NODE_ROLE;
  doc["height_m"] = NODE_HEIGHT_M;
  doc["temp_c"] = roundf(tempC * 10) / 10.0;
  doc["rh"] = isnan(rh) ? 0 : roundf(rh);
  doc["sim_day"] = tmNow.tm_yday - 1; // day index relative to the run start
  doc["sim_min"] = tmNow.tm_hour * 60 + tmNow.tm_min;

  char out[256];
  size_t n = serializeJson(doc, out, sizeof(out));
  if (mqtt.publish(topicRead.c_str(), (const uint8_t *)out, n, false)) {
    Serial.printf("[mqtt] %s %s\n", topicRead.c_str(), out);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_RELAY, OUTPUT);
  digitalWrite(PIN_RELAY, HIGH);
  pinMode(PIN_OCCUPIED, INPUT_PULLDOWN);

  probes.begin();
  dht.begin();
  configureClock();

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(500);

  topicRead = String("venttwin/") + ZONE_ID + "/" + NODE_ID + "/reading";
  topicCmd = String("venttwin/") + ZONE_ID + "/fan/cmd";
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onCommand);
  mqtt.setBufferSize(384);
}

void loop() {
  if (WiFi.status() == WL_CONNECTED && !mqttConnect()) {
    delay(MQTT_RETRY_MS);
    return;
  }
  mqtt.loop();

  uint32_t now = millis();
  if (now - lastSample >= SENSING_INTERVAL_S * 1000UL) {
    lastSample = now;
    publishReading();
  }
}