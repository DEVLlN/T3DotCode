# Installation and updates

**Keep your existing T3 installation.** T3DotCode installs a matching interface that runs inside your installed Stable or Nightly app. The app keeps its own backend, projects, chats, settings, updates and code signature. No second T3 app, Chrome extension or separate server is required.

## Set up

1. In T3 Code, look for **View → Use Custom Frontend…**. On Windows press **Alt** to reveal the menu. Older builds without this feature cannot load the add-on.
2. Download [Windows x64](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup-amd64.exe), [Windows ARM64](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup-arm64.exe) or [Mac, Intel and Apple silicon](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup.dmg). On macOS 13 or later, open the disk image and run **T3DotCode Setup**. These installers are unsigned and the Mac app is not notarized. Your OS may block them.
3. Select the T3 installation you use. Choose whether to enable in-app updates. To update an existing installation through setup, save drafts and quit that T3 app first.
4. In T3 Code, choose **View → Use Custom Frontend…**, select the folder shown by setup and review the trust prompt.
5. Click **ChatGPT Dot** and sign in on ChatGPT’s own page. The sign-in panel closes when your Dot conversation is available. The sidebar picks up the Dot’s name and artwork when ChatGPT makes them available.

For a portable installation or manual setup, review and run [T3DotCode-Setup.cmd](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup.cmd) on Windows or extract the [source ZIP](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode.zip) and run T3DotCode.command on Mac. On Windows, if the title says “Select”, press Esc once to resume console output.

**Trust matters.** A custom frontend runs with your T3 permissions, including access to conversations, connected environments and command execution. Keep the generated folder private. Only select a build you trust. See [T3’s custom frontend guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/custom-frontends.md).

## What setup installs

The launcher stores its runtime and versioned builds under `~/.t3dotcode` (Windows `%USERPROFILE%\.t3dotcode`). Setup downloads the prebuilt web interface for your exact T3 version and verifies its SHA-256 digest against GitHub. If there is no matching package it builds from source locally. A failed verification stops installation. It never replaces T3 files or changes T3's frontend preference on your behalf.

## Update T3DotCode

Open **Dot → … → Check for T3DotCode updates** to see your installed version. The sidebar also checks [GitHub Releases](https://github.com/DEVLlN/T3DotCode/releases) at startup and daily. It requests public release metadata without sending chats, credentials or the installed version. An **Update** badge beside Dot indicates a newer stable version.

The update bar shows the download percentage when the local updater reports it. Older updaters show an animated bar. Verification and installation are separate steps.

**Update and reload** downloads the matching interface and replaces the trusted folder after verification. Save your drafts first. T3 reloads its window while the app, servers and agents keep running. Choose **Install on quit** to stage the update and apply it on a normal quit, or **Later** to postpone the download for a day.

The installer includes a per-user updater by default. It listens on localhost for the selected app and runs at sign-in through a macOS LaunchAgent or a limited interactive Windows scheduled task. It checks the requesting process and downloads only the selected stable release. If no exact package exists, the fallback runs verified release build scripts with your user permissions. Only enable updates if you trust the publisher. Choose **n** during setup for manual downloads instead.

If a Node window interrupts you on Windows, run `T3DotCode-Setup.cmd` once and select your existing installation. Setup changes the existing scheduled task to launch Node without a console through Windows Script Host. An already open console may stay visible until you sign out. Updating the interface alone cannot change a Windows scheduled task.

**Coming from v1.2 or earlier?** Run the installer once for your existing app and accept the updater option to get live reload. Older helpers can still install releases using their original restart flow. If you enabled the separate compatibility checks, run `--unfollow` first. A failed file check restores the previous folder. For recovery choose **View → Restore Bundled Frontend**.

To disable it, run `./T3DotCode.command --disable-restart "/Applications/T3 Code.app"` or `T3DotCode.cmd --disable-restart "C:\Apps\T3 Code"` with your actual installation path. Use `--enable-restart` to turn it back on. Choose either this helper or the compatibility checks below for each installation.

## Keep Dot through T3 updates

Choose the installed **app** during setup to get a permanent frontend folder for that installation. Stable and Nightly use separate paths. Trust that folder once. If you used an older version-numbered folder, run setup again and select the new permanent folder once. A version entered by hand creates a standalone build without tracking an app.

With the **v1.6.3 or newer updater**, T3DotCode checks for a matching interface when T3 downloads an update. It verifies an exact package for your installed Dot release, waits until the new T3 version is installed, then switches at startup or while T3 is closed. If you start working during the download, the switch can wait until you quit. No matching package means the current frontend stays in place. Automatic matching never runs a source build or upgrades Dot on its own.

The helper keeps the previous frontend and watches for the new interface to report a successful launch. After about 90 seconds of running without confirmation, it restores the verified backup and stops retrying that failed combination. If T3 cannot load either version, choose **View → Restore Bundled Frontend**.

If your updater predates v1.6.3, run the latest setup once for the same app and choose the updater upgrade. Updating the frontend alone does not replace the local helper.

### Legacy compatibility checks

Source compatibility checks are an alternative for installations without the in-app updater. With your approval, setup copies this add-on’s build scripts and interface source under `~/.t3dotcode/helpers`. It registers a per-user LaunchAgent on macOS or a limited, interactive Task Scheduler task on Windows. Every ten minutes while you’re signed in it inspects the selected T3 installation. It leaves T3’s own updater, projects, profile and settings alone. It never restarts the app.

When T3 changes, the helper downloads and builds the corresponding official release source. This runs build code from future T3 releases with your user permissions. The versions listed below have pinned archive checksums. Other versions must resolve to their exact official release tag. Enable the helper only if you trust those updates. The helper does not pull new T3DotCode code from GitHub.

The helper compares the staged assets with the completed build and rechecks the installed version and running processes before switching. Quit T3 fully and allow up to ten minutes after the build completes. A previous interface stays in a sibling `Previous-…` folder for recovery. A missing tag, incompatible patch or build failure leaves the active folder in place. Failed automatic builds back off for an hour. If a T3 change prevents loading the previous build, use **View → Restore Bundled Frontend**.

**Manual refresh** works without the helper. Quit T3 and rerun the launcher for the same app. Keep the same trusted path. If T3 moved or reset the frontend preference, select the new folder again.

**Manage checks** using the launcher from the extracted directory. Supply the installation path used during setup. For example, on macOS run `./T3DotCode.command --follow "/Applications/T3 Code.app"` or `./T3DotCode.command --unfollow "/Applications/T3 Code.app"`. On Windows use `T3DotCode.cmd --follow "C:\Apps\T3 Code"` or replace `--follow` with `--unfollow`. To update the add-on itself, disable the old helper, download the new ZIP, then rerun setup.

## Uninstall

Disable any checks before deleting the runtime. Restore the bundled frontend in each app. You can then delete the extracted ZIP folder and generated `.t3dotcode` folder. T3 keeps its projects and browser data.

## ChatGPT sign-in and privacy

After your first connection, T3DotCode starts loading Dot in the background when T3 opens. Recent messages stay in memory in the T3 window for a read-only preview while reconnecting. The add-on does not save that message cache to disk. Closing the Dot panel keeps its browser session ready for up to ten minutes while idle.

You need a ChatGPT account with access to Dot. T3's model-provider sign-in and the ChatGPT website use separate sessions. T3DotCode uses a persistent, sandboxed T3 browser profile. ChatGPT determines when its session expires. The add-on does not import Chrome cookies, read login form fields or store passwords.

- If Google declines embedded sign-in, try email and your ChatGPT password if your account supports it. **Back** and **Return to Dot** let you recover without repeatedly opening new windows.
- If you already use ChatGPT in T3’s default Browser profile, choose **Use T3 browser profile** in the sign-in panel to share that session. This is optional. It does not use your system browser.
- If a verification screen stalls, use **Check sign-in** or **Reconnect**. Verification stays with the provider. Some accounts or network policies may prevent embedded sign-in.
- The sidebar, chat header and profile share your Dot’s name and a 96 × 96 PNG cached locally. The add-on looks for images, SVGs, emoji, canvas frames and CSS artwork in the Dot header. If no artwork appears, it checks the Dot profile once in a temporary view. Opening the profile checks again. Protected or unsupported artwork can leave a neutral face in place. The add-on reads the loaded Dot conversation and interacts with its composer inside T3. Messages and attachments go to ChatGPT when submitted. There is no T3DotCode cloud service. T3 and ChatGPT retain their own local data and privacy settings.
