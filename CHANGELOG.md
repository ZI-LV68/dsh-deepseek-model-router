# Changelog

## [0.1.0] — 2026-03-xx

Initial release.

- Auto-switch DeepSeek models per model request via the `agent/request` waterfall:
  - conversation contains images → `deepseek-v4-flash-vision-exp` (vision)
  - task complexity score ≥ threshold → `deepseek-v4-pro`
  - otherwise → `deepseek-v4-flash`
- `system-prompt/assemble` listener keeps prompt variables (`provider`/`model`) in sync with the routed model.
- `switch_model` tool for manual per-session overrides (`auto` / `fast` / `pro` / `vision`).
- Configurable via the bundle patch row (`provider`, `fastModel`, `proModel`, `visionModel`, `complexityThreshold`, `toolName`, `enabled`).
- Only routes sessions on the configured provider (`deepseek-official` by default); other providers pass through untouched.
- Bundled as a standard `dsh.bundle` patch so it activates profile-wide after install.
