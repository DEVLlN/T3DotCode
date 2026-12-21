# T3DotCode

**An unofficial ChatGPT Dot add-on for the T3 Code desktop app.** Independent of T3 Tools and OpenAI.

**Keep your existing T3 installation.** T3DotCode builds a matching interface that runs inside your installed Stable or Nightly app. The app keeps its own backend, projects, chats, settings, updates and code signature. No second T3 app, Chrome extension or separate server is required.

## Set up

1. In T3 Code, look for **View → Use Custom Frontend…**. On Windows press **Alt** to reveal the menu. Older builds without this feature cannot load the add-on.
2. On **Windows**, download and run [T3DotCode-Setup.cmd](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup.cmd). It verifies and extracts the latest stable ZIP for you. On **macOS**, [download the ZIP](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode.zip), extract it and open **T3DotCode.command**. Review the source before running it.
3. If several compatible apps are installed, choose the one you use. For a portable or unlisted copy, provide its path or the exact version shown in **About T3 Code**.
4. Wait for **Ready for T3 Code**. For one-click add-on updates, say yes to **Enable Update and Restart** when prompted. Save unsent work. In that app, choose **View → Use Custom Frontend…**, paste the folder path printed by setup, then select **Trust and Use** if you trust this code. T3 reloads its interface and remembers your choice.
5. Click **ChatGPT Dot** and sign in on ChatGPT’s own page. The sign-in panel closes when your Dot conversation is available. The sidebar picks up the Dot’s name and artwork when ChatGPT makes them available.

**Trust matters.** A custom frontend runs with your T3 permissions, including access to conversations, connected environments and command execution. Keep the generated folder private. Only select a build you trust. See [T3’s custom frontend guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/custom-frontends.md).

### What the setup does

The launcher stores its runtime and versioned builds under `~/.t3dotcode` (Windows `%USERPROFILE%\.t3dotcode`). Rerunning setup reuses a completed matching build. It never replaces T3 files or changes T3's frontend preference on your behalf.

### T3DotCode updates

Open **Dot → … → Check for T3DotCode updates** to see your installed version. The sidebar also checks [GitHub Releases](https://github.com/DEVLlN/T3DotCode/releases) at startup and daily. It requests public release metadata without sending chats, credentials or the installed version. An **Update** badge beside Dot indicates a newer stable version.

**One-time setup for older installations** — Run the installer above for your existing app. If you previously enabled compatibility checks, run `--unfollow` first. Save your work, accept the restart and answer yes to enable or upgrade the update helper. The v1.1 helper still supports **Update and Restart** but needs this upgrade to offer **Restart later**.

**For future releases**, open the badge and select **Update**. Choose **Keep working** to dismiss the progress dialog. Once the update is ready, the badge changes to **Restart**.

- **Restart now** asks T3 to quit, installs the verified build and reopens T3.
- **Restart later** leaves your session alone. Click the **Restart** badge when ready, or quit T3 normally. The running helper installs the update after T3 exits and leaves it closed. If the helper stops before then, select **Update** again.
- To skip the second prompt, save your work and check **Restart automatically when ready** before clicking **Update and Restart**.

A failed file check restores the previous folder. If the interface loads incorrectly, choose **View → Restore Bundled Frontend**.

The optional helper runs under your account on localhost for the selected app. It uses a macOS LaunchAgent or a limited interactive Windows scheduled task. A click authorizes it to download the latest stable T3DotCode package, verify its SHA-256 digest against GitHub and run its build scripts with your permissions. Enable it only if you trust the release publisher. Without it, choose **Download update** and use the launcher. If T3 itself changes version, rerun setup for that version.

To disable it, run `./T3DotCode.command --disable-restart "/Applications/T3 Code.app"` or `T3DotCode.cmd --disable-restart "C:\Apps\T3 Code"` with your actual installation path. Use `--enable-restart` to turn it back on. Choose either this helper or the compatibility checks below for each installation.

### Keeping Dot through T3 updates

Choose the installed **app** during setup to get a permanent frontend folder for that installation. Stable and Nightly use separate paths. Trust that folder once. If you used an older version-numbered folder, run setup again and select the new permanent folder once. A version entered by hand creates a standalone build without tracking an app.

**Automatic checks are optional.** With your approval, setup copies this add-on’s build scripts and interface source under `~/.t3dotcode/helpers`. It registers a per-user LaunchAgent on macOS or a limited, interactive Task Scheduler task on Windows. Every ten minutes while you’re signed in it inspects the selected T3 installation. It leaves T3’s own updater, projects, profile and settings alone. It never restarts the app.

When T3 changes, the helper downloads and builds the corresponding official release source. This runs build code from future T3 releases with your user permissions. Only the three listed releases have pinned archive checksums. Other versions must resolve to their exact official release tag. Enable the helper only if you trust those updates. The helper does not pull new T3DotCode code from GitHub.

The helper compares the staged assets with the completed build and rechecks the installed version and running processes before switching. Quit T3 fully and allow up to ten minutes after the build completes. A previous interface stays in a sibling `Previous-…` folder for recovery. A missing tag, incompatible patch or build failure leaves the active folder in place. Failed automatic builds back off for an hour. If a T3 change prevents loading the previous build, use **View → Restore Bundled Frontend**.

**Manual refresh** works without the helper. Quit T3 and rerun the launcher for the same app. Keep the same trusted path. If T3 moved or reset the frontend preference, select the new folder again.

**Manage checks** using the launcher from the extracted directory. Supply the installation path used during setup. For example, on macOS run `./T3DotCode.command --follow "/Applications/T3 Code.app"` or `./T3DotCode.command --unfollow "/Applications/T3 Code.app"`. On Windows use `T3DotCode.cmd --follow "C:\Apps\T3 Code"` or replace `--follow` with `--unfollow`. To update the add-on itself, disable the old helper, download the new ZIP, then rerun setup.

**Removal** — Disable any checks before deleting the runtime. Restore the bundled frontend in each app. You can then delete the extracted ZIP folder and generated `.t3dotcode` folder. T3 keeps its projects and browser data.

## ChatGPT sign-in and privacy

You need a ChatGPT account with access to Dot. T3's model-provider sign-in and the ChatGPT website use separate sessions. T3DotCode uses a persistent, sandboxed T3 browser profile. ChatGPT determines when its session expires. The add-on does not import Chrome cookies, read login form fields or store passwords.

- If Google declines embedded sign-in, try email and your ChatGPT password if your account supports it. **Back** and **Return to Dot** let you recover without repeatedly opening new windows.
- If you already use ChatGPT in T3’s default Browser profile, choose **Use T3 browser profile** in the sign-in panel to share that session. This is optional. It does not use your system browser.
- If a verification screen stalls, use **Check sign-in** or **Reconnect**. Verification stays with the provider. Some accounts or network policies may prevent embedded sign-in.
- The sidebar, chat header and profile share your Dot’s name and a 96 × 96 PNG cached locally. The add-on looks for images, SVGs, emoji, canvas frames and CSS artwork in the Dot header. If no artwork appears, it checks the Dot profile once in a temporary view. Opening the profile checks again. Protected or unsupported artwork can leave a neutral face in place. The add-on reads the loaded Dot conversation and interacts with its composer inside T3. Messages and attachments go to ChatGPT when submitted. There is no T3DotCode cloud service. T3 and ChatGPT retain their own local data and privacy settings.

## Let Dot manage a T3 environment

Open Dot, select **Connect T3** in the chat header and choose a machine. If you already connected T3 to ChatGPT, skip straight to **Check access**.

1. Select **Set up ChatGPT**. T3 opens its own sharing wizard with ChatGPT selected. Sign in to T3 Connect and enable the selected machine’s tunnel if prompted. This makes the server reachable through T3 Connect. Review any linked machines shown in the wizard.
2. In T3, select **Copy URL and open ChatGPT**. This copies the server address and opens [ChatGPT Plugins](https://chatgpt.com/plugins) in your browser.
3. Sign in with your Dot’s account. On the **Plugins** page, select **+**, then **Add custom MCP server**. If that option is missing, check whether your account or workspace allows custom plugins.
4. Paste the URL from T3, choose **OAuth**, then create and install the plugin. Allow it for your Dot if prompted.
5. Approve access on T3’s approval page. Start with **Read-only** to inspect projects, threads and preferences. Some servers ask you to choose a level before opening ChatGPT and give you a one-time code. Enter it only on T3’s approval page.
6. Back in T3, select **Done**, then **Check access**. Review the draft and press **Send**. Confirm that Dot reports the expected machine. A ChatGPT session listed by name alone cannot verify which Dot has access.

Expand **Ask your Dot** to add an editable request to the composer. Try **Review threads**, **Start a thread** or **Change a preference**. With text already in the composer, **Use my draft** adds the selected environment ID above your own request. These instructions guide Dot. T3 enforces permissions. Thread actions require more than read-only access, and some settings require full access, which can allow commands and file edits without further approval.

Use **Manage access** to review or revoke a connection on the selected machine. Use **Manage environments** to add or reconnect machines. Signing in to Dot alone grants no T3 permissions. The add-on never sends a setup request automatically.

## What works and what to expect

The chat UI supports replies, reactions, read receipts, activity, formatted text, call cards, attachment previews and sending up to ten files totaling 25 MB, subject to ChatGPT limits. Dictation uses T3’s speech controls. Calls and the floating computer preview depend on ChatGPT exposing those controls and T3 granting the relevant permissions. The mini player can request control when a remote session is available. If delivery is uncertain, check the thread before retrying. The add-on does not automatically resend.

### Dot workspace

Click your Dot’s avatar to see its profile, current status, contact shortcuts, browser, devices, activity and outputs. The panel reads the signed-in Dot page. Device status, availability, actions and schedules come from ChatGPT. English labels work best. Missing controls, site changes and account restrictions can limit the integration.

- **Activity** opens task details, progress and available actions in T3. A request with a recognizable question and decision buttons shows each choice in the conversation. T3 checks the room, incoming message, question and all options again before submitting your exact choice. It never retries a decision. An unsupported request can still require review in ChatGPT.
- **Scheduled** shows exposed schedules and controls. Open a schedule to edit its fields, pause, resume or delete it where offered. Apply field changes, then use Save if the form offers it. Create a schedule in chat starts an editable draft.
- **Search** and **Files** start with the latest 150 rendered messages. Search all history walks earlier pages until ChatGPT stops returning rows. You can stop and continue. A missing anchor pauses the search. The index lives in the open panel and can only cover history the site makes available.
- **Files** can preview images, text, PDFs, audio and video. Direct previews use supported file types up to 12 MiB and show the first 500 KiB of text. A file must still be accessible from the signed-in page. Download uses the host’s file handling. When direct bytes aren't available for a message attachment, T3 tries its original download control.
- **Dot settings** includes appearance, behavior, memory, contact details and pause controls. Sensitive setup such as password management or linking a service stays in the provider’s own UI.
- **Background alerts** are optional. With T3 running, a closed Dot panel checks every 30 seconds for replies, requests and completed activity. Alerts omit conversation text.
- **Show call controls** opens an active call. The composer supports replies, reactions, attachments and dictation. Responses can display tables and math.

### Use Codex CLI with the ChatGPT desktop window closed

**Run with Codex CLI** starts a separate scratch thread using T3’s enabled Codex provider on the displayed primary environment. Review the target and instructions. Start background task uses approval-required mode. The thread runs under T3 and does not require a ChatGPT desktop window. The CLI must remain installed. Review any T3 permissions in the new thread. A Dot computer request can also open this form. Launching a task leaves that request unchanged and keeps the result in T3.

For Dot-managed work, choose **Connect T3 → Ask your Dot → Use Codex CLI** to prepare a request for a specific machine. **Prefer Codex CLI** drafts a routing preference for future tasks. Review and send the draft. These options depend on the connected T3 plugin reaching the selected environment with permission to launch threads. If the server is unlinked, use the local task button or connect the right server. Codex's available tools and OS permissions determine whether it can control desktop apps. A ChatGPT computer-use permission only applies to its own connection.

A text draft without attachments can survive a window reload in session storage when the same conversation and reply target are still identifiable. If a reply cannot be prepared, the draft stays editable. **Use quoted text** converts it to a plain quote for review. Sending still requires your action.

### Compatibility and testing

| Target | Checks |
| --- | --- |
| Stable 0.1.17 | Clean macOS frontend build and browser tests |
| Nightly 0.1.18-nightly.20261220.6533 | macOS frontend build and browser tests |
| Nightly 0.1.17-nightly.20261216.6329 | Installed version detection and source patch check |
| Windows | Launcher and discovery logic included. Simulated install layouts tested. Native Windows setup awaits verification. |

These three versions have pinned source checksums. Other released versions use their exact official GitHub tag and require compatible frontend code and build tools. Setup stops if the tag is missing or the changes cannot be applied cleanly. Custom forks may differ from their release tag. There is no automatic switch to a different T3 version.

For manual selection, pass a quoted path to the launcher, or use `--version 0.1.17` with your installed version. Use `--list` to inspect detected apps.

### Development

Run `node --test tests/installed.test.mjs` for installer tests. With Electron installed, run `electron tests/session.cjs` to exercise a simulated login, avatar, send and reconnect in a temporary profile. No live account is needed. The browser tests in `web/` run inside the matching T3 web workspace after applying `scripts/overlay.mjs` with its exported `overlay(root, version)` function. Run `vp test run --project browser --maxWorkers=1 src/components/Dot*.browser.test.tsx` in `apps/web` with Playwright Chromium installed.

Based on [T3 Code](https://github.com/pingdotgg/t3code). See [LICENSE](LICENSE) for the MIT terms.


### Publishing a release

Set `dotVersion` in `web/DotUpdates.tsx` to the release number without the leading v. After desktop checks pass, attach both archives and `T3DotCode-Setup.cmd` from the same release commit to the matching GitHub tag before publishing it as stable.

```sh
git archive --format=zip --prefix=T3DotCode/ -o T3DotCode.zip HEAD
git archive --format=tar.gz --prefix=T3DotCode/ -o T3DotCode.tar.gz HEAD
```
