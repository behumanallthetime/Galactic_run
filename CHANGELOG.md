# Changelog

## Unreleased - 2026-05-20

- Added requestAnimationFrame main loop for smoother rendering and efficiency.
- Added on-screen `Pulse` button for touch controls.
- Added local top-5 leaderboard stored in `localStorage`.
- Added export/import save JSON functionality.
- Added simple WebAudio SFX for pickups, pulse, and hits; added mute toggle.
- Added pause toggle and pause overlay UI.
- Added difficulty setting (easy/normal/hard) affecting spawn timing.
- Small UI/UX polish and new styles for controls and leaderboard.

Files changed:
- `src/game.js` - core logic, audio, leaderboard, pause, difficulty, RAF loop.
- `index.html` - added pulse button, pause/mute controls, difficulty select, pause overlay, leaderboard container.
- `src/styles.css` - styles for pulse button, controls, leaderboard, pause overlay.

