# Android audio on Windows

`withAudioWindowsTools.cjs` installs the scoped Gradle configuration from
`audio-windows-tools.gradle` during Expo prebuild. The same block is present in
the current Android project. It supplies Git utilities only to the audio
library downloader, preserving the remaining task environment and arguments.
It does not modify the system PATH or dependency source files.

Requires Git for Windows. Nonstandard installations can set `GIT_BASH_PATH`
to the full path of `Git/usr/bin/bash.exe` before launching Expo. Other
platforms retain the dependency's original build behavior.

Validation:

```powershell
node scripts/validate-audio-windows-plugin.cjs
pnpm exec expo run:android
```

Do not remove this plugin when updating the emotion catalog or UI. A direct
edit under node_modules would be lost on reinstall; the plugin is the source
of the permanent fix.

On Windows the generated block also caps Gradle at two workers and uses CMake
Ninja pools (two compile jobs and one link job per native project). This avoids
unbounded parallel clang processes exhausting the paging file during the first
Android build. These settings are scoped to the project and Windows only.
