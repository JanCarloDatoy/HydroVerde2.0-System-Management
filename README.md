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

## Deploy the HydroVerde app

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
