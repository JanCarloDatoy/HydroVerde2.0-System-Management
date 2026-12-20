# HydroVerde backend (Django + DRF)

For an offline Raspberry Pi deployment, leave `DATABASE_URL` unset to use the
local SQLite database. The Raspberry Pi hotspot, web/API proxy, startup service,
and ESP32 setup are documented in the repository's root `README.md`. The local
API and WebSocket endpoints are served from `http://192.168.4.1`.

## Run
    python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
    pip install -r requirements.txt
    python manage.py migrate
    python manage.py createsuperuser
    python manage.py runserver 0.0.0.0:8000

## Endpoints (prefix /api/auth/)
| Method | Path        | Body                    | Returns            |
|--------|-------------|-------------------------|--------------------|
| POST   | register/   | name, email, password   | token, user        |
| POST   | login/      | email, password         | token, user        |
| GET    | me/         | — (Authorization: Token <t>) | user          |
| POST   | logout/     | — (auth)                | 204                |

## Supabase (cloud DB)
Set DATABASE_URL to the Supabase Postgres connection string, then `python manage.py migrate`.
Unset it to fall back to local SQLite.

## Frontend
Copy frontend-changes/api.js and AuthContext.jsx into the app's lib/ folder (delete db.js),
and set `EXPO_PUBLIC_API_URL` in the Expo app's `.env` when not using the default local Pi URL.

## Real-time monitoring
The app's `SensorDashboard` updates live (with a Live / Offline / No new data badge) from either path:

1. **ESP32 -> Django** (default): `POST /api/readings/ingest/` with header `X-Device-Key: <DEVICE_API_KEY>`
   and JSON `{"ph": 6.5, "temperature": 24.1, "water_temperature": 23.8, "humidity": 60, "water_level": 80, "shade_net_active": false}`.
   Django saves it and pushes it to every signed-in app over the WebSocket (`/ws/`).
   Only `temperature` and `humidity` are required for DHT-only devices; `water_temperature`, `ph`, `water_level` and `shade_net_active` are optional
   (shown as "--"), so a DHT22-only board works. Sketch: `project/firmware/esp32_dht22/esp32_dht22.ino`.
   After pulling this change run `python manage.py migrate` (and `python manage.py migrate --database supabase`
   if you use Supabase).
2. **ESP32 -> Supabase directly**: set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   in the Expo app's `.env` (see `.env.example`). The app subscribes to INSERTs on `sensors_reading`
   (override with `EXPO_PUBLIC_SUPABASE_READINGS_TABLE`). Run once in the Supabase SQL Editor:

       alter publication supabase_realtime add table public.sensors_reading;
       alter table public.sensors_reading enable row level security;
       create policy "App can read readings" on public.sensors_reading for select to anon, authenticated using (true);
       grant select on public.sensors_reading to anon, authenticated;

   If the ESP32 inserts with the publishable key it also needs an insert policy, which lets anyone with
   that key insert rows; prefer path 1 if that matters. Rows written straight to Supabase are not copied
   back to local SQLite by `sync_supabase`.

## Telegram alerts and exhaust fan
Configure `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in the backend environment to receive alerts.
The backend sends one Telegram message when water level reaches 50% or less, water temperature
reaches 36°C, or humidity reaches 90% RH. The low-water alert clears at 80%; other alerts clear
below their trigger and can notify again on the next threshold crossing.

In Automatic mode, the backend controls relay channel 2 (C2/D2) as the reservoir fan when water
temperature reaches 28°C, and relay channel 4 (C4) as the exhaust fan. The exhaust fan turns on at
35°C air temperature or 90% RH, and stays on until air temperature is at or below 30°C and
humidity is below 90% RH. Manual and Schedule modes are not overridden by automatic fan control.
Sensor alerts trigger at 35°C air temperature, 29°C water temperature, or a water level at or below
30%. The single-ESP32 controller sketch at
`firmware/PHPump_WtrPump_RsrvrFan/PHPump_WtrPump_RsrvrFan.ino`
reads a DS18B20 water probe on GPIO 25 and sends its value as `water_temperature`, separately
from DHT air `temperature`. Use a 4.7 kΩ pull-up from the
DS18B20 data line to 3.3 V. The legacy `water-sensor-1` device ID is still supported. Thresholds can be overridden with
`ALERT_LOW_WATER_THRESHOLD`, `ALERT_LOW_WATER_RECOVERY`, `ALERT_HIGH_AIR_TEMP_C`,
`ALERT_HIGH_WATER_TEMP_C`, `ALERT_HIGH_HUMIDITY_PERCENT`, `RESERVOIR_FAN_WATER_TEMP_C`,
`EXHAUST_FAN_AIR_TEMP_C`, and `EXHAUST_FAN_AIR_TEMP_OFF_C`. Run `python manage.py migrate` after
updating the backend.
Before compiling, copy the sketch's `secrets.example.h` to `secrets.h` and fill in the
local Wi-Fi credentials and device API key. Keep `secrets.h` out of version control.
