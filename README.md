# SpeakOn Mobile

Open-source Expo Prebuild (CNG) Native Development Build client (`com.aldeon.speakon`) for **SpeakOn** — local-first Voice AI Language Tutor & offline Mandarin Studio.

## Local Development (Android-First on Linux)

```bash
cp .env.example .env
bun install

# Type-check & unit tests
bun run typecheck
bun test

# USB adb reverse to desktop orchestrator (http://127.0.0.1:8000)
adb reverse tcp:8000 tcp:8000

# Compile native Android dev build
npx expo run:android
```

iOS native project generation is validated in CI via `npx expo prebuild --platform ios --no-install --clean` and compiled via EAS Build when triggered manually.

See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).
