# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Run locally on a Raspberry Pi 4

The Pi can host the dashboard, Django API, local SQLite database, and a private
Wi-Fi hotspot. The ESP32 and phones connect to the Pi's `HydroVerde` network.
The hotspot DNS and HTTP server are configured as a captive portal, so phones
that support captive-portal detection should offer to open the dashboard.
Phones may not launch a browser automatically; the address is always
`http://192.168.4.1/`. This local-only setup does not provide internet access to
hotspot clients. The local API uses HTTP, so only connect trusted devices to
this password-protected Wi-Fi network.

These deployment files target Raspberry Pi OS Bookworm with the built-in
`wlan0` interface. Use a keyboard/monitor or wired Ethernet while setting up:
marking `wlan0` unmanaged disconnects Wi-Fi administration sessions.
Have a checkout of this repository on the Pi and run the Linux commands below
from its root directory.

1. Install the local AP and web-server packages:

   ```sh
   sudo apt update
   sudo apt install -y hostapd dnsmasq nginx chrony python3-venv rsync
   ```

2. Configure the hotspot and local DNS/web services:

   ```sh
   sudo cp my-app/deploy/raspberry-pi/hostapd.conf.example /etc/hostapd/hostapd.conf
   sudo nano /etc/hostapd/hostapd.conf
   sudo nano /etc/default/hostapd
   sudo install -d /etc/systemd/network /etc/NetworkManager/conf.d
   sudo cp my-app/deploy/raspberry-pi/dnsmasq.conf /etc/dnsmasq.d/hydroverde.conf
   sudo cp my-app/deploy/raspberry-pi/wlan0.network /etc/systemd/network/20-wlan0.network
   sudo cp my-app/deploy/raspberry-pi/unmanaged-wlan0.conf /etc/NetworkManager/conf.d/10-unmanaged-wlan0.conf
   sudo cp my-app/deploy/raspberry-pi/nginx.conf /etc/nginx/sites-available/hydroverde
   sudo ln -s /etc/nginx/sites-available/hydroverde /etc/nginx/sites-enabled/hydroverde
   sudo rm -f /etc/nginx/sites-enabled/default
   sudo systemctl restart NetworkManager
   ```

   Change `country_code` and `wpa_passphrase` in the hostapd file. Set
   `DAEMON_CONF="/etc/hostapd/hostapd.conf"` in `/etc/default/hostapd`.
   Add these two lines to `/etc/chrony/chrony.conf` so the ESP32 can use the Pi
   for time synchronization and scheduled relay control:

   ```text
   allow 192.168.4.0/24
   local stratum 10
   ```

   Make sure the Pi has the correct date/time before relying on scheduled relay
   operation (for example, synchronize it while connected to the internet or
   use a hardware RTC). Chrony serves that Pi clock to the ESP32 on the local
   network.

3. Configure the local backend and device key. Replace both placeholders with
   private random values; use the same `DEVICE_API_KEY` value in the backend
   environment and the ESP32's `secrets.h`. Do not commit these secrets.

   ```sh
   sudo useradd --system --home-dir /opt/hydroverde --create-home --shell /usr/sbin/nologin hydroverde
   sudo install -d -o hydroverde -g hydroverde /opt/hydroverde/backend /opt/hydroverde/web
   sudo rsync -a --exclude=db.sqlite3 my-app/project/backend/ /opt/hydroverde/backend/
   sudo python3 -m venv /opt/hydroverde/venv
   sudo /opt/hydroverde/venv/bin/pip install -r /opt/hydroverde/backend/requirements.txt
   sudo chown -R hydroverde:hydroverde /opt/hydroverde
   sudo nano /etc/hydroverde.env
   ```

   Put the following in `/etc/hydroverde.env`:

   ```text
   DJANGO_SECRET_KEY=replace-with-a-private-random-value
   DJANGO_DEBUG=0
   DJANGO_ALLOWED_HOSTS=192.168.4.1,localhost,127.0.0.1
   DEVICE_API_KEY=replace-with-the-device-key
   ```

   Restrict the environment file to root:

   ```sh
   sudo chmod 600 /etc/hydroverde.env
   ```

   Copy `my-app/deploy/raspberry-pi/hydroverde.service` to
   `/etc/systemd/system/hydroverde.service`, then enable the services:

   ```sh
   sudo cp my-app/deploy/raspberry-pi/hydroverde.service /etc/systemd/system/hydroverde.service
   sudo systemctl unmask hostapd
   sudo systemctl enable --now systemd-networkd dnsmasq hostapd chrony hydroverde nginx
   sudo nginx -t
   sudo systemctl restart nginx
   ```

4. Build the dashboard for the Pi's local API and install the generated static
   site. Run these commands from `my-app` on a machine with Node.js/npm:

   ```powershell
   $env:EXPO_PUBLIC_API_URL = 'http://192.168.4.1/api'
   npm ci
   npm run build:web
   ```

   This avoids embedding any hosted API/Supabase URL in the local web build.
   Copy the generated `my-app/dist` contents into `/opt/hydroverde/web` on the
   Pi (for example, copy them to a temporary directory with `scp` and then use
   `sudo cp -a` on the Pi), then ensure Nginx can read them:

   ```sh
   sudo chown -R root:root /opt/hydroverde/web
   sudo chmod -R a+rX /opt/hydroverde/web
   ```

5. Copy `my-app/project/firmware/PHPump_WtrPump_RsrvrFan/secrets.example.h` to
   `secrets.h`, set `WIFI_SSID` to `HydroVerde`, `WIFI_PASSWORD` to the hotspot
   password, and set `DEVICE_KEY` to the backend's `DEVICE_API_KEY`. Flash the
   local firmware at
   `my-app/project/firmware/PHPump_WtrPump_RsrvrFan/PHPump_WtrPump_RsrvrFan.ino`.
   The ESP32 sends HTTP to the Pi at `192.168.4.1` and gets its clock from the
   Pi's Chrony service.

6. Connect a phone to the `HydroVerde` Wi-Fi network. If its captive-portal
   prompt does not appear, open `http://192.168.4.1/` manually. Check the API
   with `http://192.168.4.1/health/`.

The app and readings database then run locally without Render or Supabase.
Password-reset email and Telegram notifications remain optional integrations
and need internet connectivity and their respective service credentials.

## Deploy the HydroVerde app to hosted services

The web app is in `my-app` and is configured for Vercel. Set the Vercel project root directory to `my-app`; `vercel.json` builds the Expo web export into `dist`.

The Django API and readings database are configured in `render.yaml` at the repository root. Create a Render Blueprint from this repository, then:

1. Copy the API's public URL into the Vercel environment variable `EXPO_PUBLIC_API_URL`, ending in `/api`, and redeploy the web app.
2. Set the Render API environment variable `CORS_ALLOWED_ORIGINS` to the exact Vercel site origin (for example, `https://your-app.vercel.app`) and redeploy the API.
3. Copy the generated `DEVICE_API_KEY` from Render into the device firmware configuration, update its API URLs to the deployed HTTPS API, and reflash the devices. Never commit the generated key.
4. If devices write readings directly to Supabase, also configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel. The report page reads from both configured sources.
5. For per-user Telegram alerts, set `TELEGRAM_BOT_USERNAME` in Render to the bot username without `@`. Keep `TELEGRAM_BOT_TOKEN` configured and set `TELEGRAM_WEBHOOK_SECRET` to a private 64-character hex value (generate one with `python -c "import secrets; print(secrets.token_hex(32))"`). The Render API start command registers the Telegram webhook automatically after migrations.
6. Each account holder can connect Telegram from the HydroVerde home screen. They must open the bot link and press **Start**; future sensor alerts will be sent to every linked account. The existing `TELEGRAM_CHAT_ID` remains an optional fixed recipient.
7. To enable forgot-password emails on Render Free, configure Brevo's HTTPS email API in Render: `BREVO_API_KEY` and `BREVO_SENDER_EMAIL`. Create and verify a sender address in Brevo, then add it and your Brevo API key to the API service's Environment settings. `BREVO_SENDER_NAME` defaults to `HydroVerde`. Render Free blocks outbound SMTP ports, so Gmail SMTP/app passwords will not work there. The app sends a six-digit code that expires after 10 minutes.

The Render Blueprint uses free resources for a demo. Free web services can sleep after inactivity, and free Postgres databases expire after 30 days. The hosted database starts empty; readings on the local development database are not copied automatically. Upgrade to persistent paid resources before relying on long-term reports.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
