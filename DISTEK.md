# DISTEK

1. Create a LiveKit Cloud project.
2. Configure server-only environment variables LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET and DISTEK_ACCESS_CODE (a strong shared access code). Never use VITE_ for secrets.
3. Refresh dependencies and regenerate the existing lockfile using the repository package manager; run the build.
4. Publish over HTTPS and test with two devices: enter the same channel, allow microphone, verify voice in both directions, start screen sharing on desktop, verify playback on mobile, send chat messages and leave.

MVP uses shared-code admission and session-only chat. Mobile browser screen sharing and background calls are not guaranteed; native apps are not implemented. Individual accounts, persistence and rate limiting are future work. Rotate access code if leaked.
