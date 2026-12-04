# Contributing to SpeakOn Mobile

1. **Branching:** Branch from `develop`. Never push directly to `main`.
2. **Conventional Commits:** Prefix commits with `feat(speakon-mobile):`, `fix(speakon-mobile):`, etc.
3. **Type Safety:** Strict TypeScript (`"strict": true`, zero unjustified `any`).
4. **Security Gate:** Never commit `.env`, keystores, `.p8`, `google-services.json`, or `GoogleService-Info.plist`. Run `gitleaks detect --redact` before pushing.
5. **Verification:** Ensure `bun run typecheck`, `bun test`, and `npx expo prebuild --clean` pass before opening a PR.
