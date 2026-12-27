# Chronos

Chronos is a daily planner with a timer for each task. You can save your usual study schedule as a template, move an afternoon task to the evening when plans change, and see how long you actually spent on it.

[Open the web app](https://dvesiz.github.io/chronos/app/) · [Download the Android APK](https://github.com/Dvesiz/chronos/releases/latest) · [简体中文](README.md)

## Using Chronos

Set up a daily template for tasks you do regularly. Chronos uses it to make the next day's plan. You can add, move, or skip tasks without changing the template.

Start the timer from a task, or open the focus screen for a separate countdown or stopwatch session. The stats page compares planned and actual time. You can leave a short note about the day or open the weekly report.

For Android 8.0 or later, choose the `.apk` file under **Assets** on GitHub Releases. The Android app also supports system reminders, a home screen widget, and a focus overlay. The app interface is in Chinese.

## Screenshots

**Phone**

<p>
  <img src="docs/img/home-mobile.png" width="28%" alt="Daily plan on a phone">
  <img src="docs/img/focus-mobile.png" width="28%" alt="Focus timer on a phone">
  <img src="docs/img/stats-mobile.png" width="28%" alt="Stats on a phone">
</p>

**Landscape**

<p>
  <img src="docs/img/home.png" width="32%" alt="Daily plan in landscape">
  <img src="docs/img/focus.png" width="32%" alt="Focus timer in landscape">
  <img src="docs/img/stats.png" width="32%" alt="Stats in landscape">
</p>

## Sync and backups

You can plan and track time without an account. Your records stay on the device or in the browser you're using. To pick up where you left off on another device, sign in with the same email address. If a change hasn't shown up, tap **Sync now** (立即同步) and check the status.

Export a JSON backup before switching devices, uninstalling, or clearing browser data. Importing a file replaces your current records. If something looks wrong after a sync, export your current data first, then check for a local snapshot from before the sync.

## Run from source

Run this from the repository root, then open `http://127.0.0.1:8899/`.

```bash
python -m http.server 8899 --bind 127.0.0.1 --directory app/src/main/assets/www
```

The browser and Android WebView share the [web app code](app/src/main/assets/www/). Reminders, widgets, and other Android features live in the [Java code](app/src/main/java/com/dvesiz/chronos/). See the [backend guide in Chinese](backend/README.md) to run your own sign-in and sync service.

Use Node.js 22 to run the frontend and backend tests.

```bash
cd backend
npm ci
npm run test:all
```

Building the APK requires Bash, Node.js, JDK 17, and Android SDK Platform 35. From the repository root, run:

```bash
ANDROID_SDK=/path/to/android-sdk bash build.sh
```

The script looks for Build-Tools 35.0.0 by default. Set `ANDROID_BUILD_TOOLS` to use another installed version. The APK goes in `build/`. To install over an older version, use the same signing key.

[Open an issue](https://github.com/Dvesiz/chronos/issues) to report a problem. For sync bugs, include the version and platform on each device, along with the steps that led to the problem.

[MIT License](LICENSE) · [Release history](https://github.com/Dvesiz/chronos/releases)
