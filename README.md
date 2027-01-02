# SpeakOn Mobile

Open-source **100% standalone on-device** Expo Prebuild (CNG) mobile application (`com.aldeon.speakon`) for **SpeakOn** — Voice AI Language Tutor & Mandarin Studio running locally with zero external servers, zero accounts, and zero fees.

## On-Device Stack (Apache-2.0 / MIT Clean)

- **Framework:** Expo SDK 58 (`^58.1.1`), React Native `0.88.1`, TypeScript strict (`~6.0.3`)
- **State, Analytics & FSRS:** `expo-sqlite` (WAL) + `ts-fsrs` + local JSON backup export/import
- **LLM Tutor & Mandarin Lab:** `llama.rn` (`llama.cpp` + JSI) with JSON Schema grammar (`Qwen2.5-0.5B/1.5B-Instruct` & `Qwen3-1.7B` Apache-2.0 GGUF) + `speechGuards.ts`
- **STT & Hands-Free VAD:** `whisper.rn` (`whisper.cpp` tiny/base/small Q5_1 + adaptive Silero VAD patience presets `quick`/`natural`/`patient`)
- **Neural & Fallback TTS:** `react-native-sherpa-onnx` (**8 SHA-256 voice packs**: Kokoro-82M Studio + 7 Piper VITS) + `expo-speech` zero-MB OS speech fallback across EN, ES, ZH, PT, DE, IT, FR

## Local Development (Android-First on Linux)

```bash
bun install

# Type-check & unit tests
bun run typecheck
bun test

# Compile native Android dev build (includes x86_64 emulator & arm64-v8a device ABIs)
npx expo run:android
```

### Emulator Model Fast Path (`adb push`)

Push verified Hugging Face GGUF / Whisper / Silero files directly into the emulator's `speakon-models` directory and tap **Scan Preloaded Folder** in **On-Device AI Models**:

```bash
adb shell run-as com.aldeon.speakon mkdir -p files/speakon-models
adb push qwen2.5-0.5b-instruct-q4_k_m.gguf /data/local/tmp/
adb shell run-as com.aldeon.speakon cp /data/local/tmp/qwen2.5-0.5b-instruct-q4_k_m.gguf files/speakon-models/
```

## Release Build & Store Compliance

- Base Android App Bundle (`./gradlew bundleRelease` or `eas build -p android --profile production`) stays under Google Play's 200 MB limit (models download post-install with 4 MiB streaming SHA-256 verification).
- Compiled with NDK r27 (`27.1.12297006`) using Expo SDK 58 default `compileSdkVersion: 36` with 16 KB ELF page alignment verified across `.so` libraries.
- iOS native project generation is validated in CI via `npx expo prebuild --platform ios --no-install --clean` and compiled via EAS Build.

See [SECURITY.md](SECURITY.md), [NOTICE](NOTICE), and [CONTRIBUTING.md](CONTRIBUTING.md).
