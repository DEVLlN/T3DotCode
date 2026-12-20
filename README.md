# T3DotCode

**An unofficial ChatGPT Dot add-on for the T3 Code desktop app.** Independent of T3 Tools and OpenAI. Neither company maintains or endorses this project.

Open your Dot above Projects. Write in a full-size T3 conversation, then switch to another thread to dock Dot on the right. Drag the divider to resize it. Your draft stays with you.

**Keep your existing T3 installation.** T3DotCode builds a matching interface that runs inside your installed Stable or Nightly app. The app keeps its own backend, projects, chats, settings, updates and code signature. No second T3 app, Chrome extension or separate server is required.

## Set up

1. In T3 Code, look for **View → Use Custom Frontend…**. On Windows press **Alt** to reveal the menu. Older builds without this feature cannot load the add-on.
2. [Download T3DotCode](https://github.com/DEVLlN/T3DotCode/archive/refs/heads/main.zip) and extract the ZIP. Review the source before running it.
3. On **macOS**, open **T3DotCode.command**. On **Windows**, open **T3DotCode.cmd**. If several compatible apps are installed, choose the one you use. For a portable or unlisted copy, provide its path or the exact version shown in **About T3 Code**.
4. Wait for **Ready for T3 Code** and press Enter to copy the folder path. Save unsent work. In that app, choose **View → Use Custom Frontend…**, paste the path, then select **Trust and Use** if you trust this code. T3 reloads its interface and remembers your choice.
5. Click **ChatGPT Dot** and sign in on ChatGPT’s own page. The sign-in panel closes when your Dot conversation is available. The sidebar picks up the Dot’s name and artwork when ChatGPT makes them available.

**Trust matters.** A custom frontend runs with your T3 permissions, including access to conversations, connected environments and command execution. Keep the generated folder private. Only select a build you trust. See [T3’s custom frontend guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/custom-frontends.md).

### What setup does

The launchers download a checksum-verified Node runtime for Intel or Apple silicon Macs and x64 or ARM64 Windows PCs. Setup reads the installed app version, obtains the corresponding T3 source, applies the Dot changes to a temporary copy and builds the web interface. The first run needs internet access, several GB of free space and a few minutes. Web dependencies use the upstream lockfile with install scripts disabled. The upstream build tools themselves run locally.

The launcher stores its runtime and versioned builds under `~/.t3dotcode` (Windows `%USERPROFILE%\.t3dotcode`). Rerunning setup reuses a completed matching build. It never replaces T3 files or changes T3's frontend preference on your behalf.

**Updates** — After a T3 update, rerun setup and select the matching folder. For an add-on update, download the new ZIP and repeat setup. If an upstream change breaks compatibility, use **View → Restore Bundled Frontend**.

**Removal** — Restore the bundled frontend in each app first. You can then delete the extracted ZIP folder and the generated `.t3dotcode` folder. This leaves T3's projects and browser data intact.

## ChatGPT sign-in and privacy

You need a ChatGPT account with access to Dot. T3's model-provider sign-in and the ChatGPT website use separate sessions. T3DotCode uses a persistent, sandboxed T3 browser profile. ChatGPT determines when its session expires. The add-on does not import Chrome cookies, read login form fields or store passwords.

- If Google declines embedded sign-in, try email and your ChatGPT password if your account supports it. **Back** and **Return to Dot** let you recover without repeatedly opening new windows.
- If you already use ChatGPT in T3’s default Browser profile, choose **Use T3 browser profile** in the sign-in panel to share that session. This is optional. It does not use your system browser.
- If a verification screen stalls, use **Check sign-in** or **Reconnect**. Verification stays with the provider. Some accounts or network policies may prevent embedded sign-in.
- The sidebar caches the Dot name and a small PNG locally. Unavailable artwork falls back to a generic icon. The add-on reads the loaded Dot conversation and interacts with its composer inside T3. Messages and attachments go to ChatGPT when submitted. There is no T3DotCode cloud service. T3 and ChatGPT retain their own local data and privacy settings.

## What works and what to expect

The chat UI supports replies, reactions, read receipts, activity, formatted text, call cards, attachment previews and sending up to five files totaling 10 MB. Dictation uses T3’s speech controls. Calls and the floating computer preview depend on ChatGPT exposing those controls and T3 granting the relevant permissions. The mini player can request control when a remote session is available. If delivery is uncertain, check the thread before retrying. The add-on does not automatically resend.

This is a **preview**. It reads ChatGPT's rendered Dot page, so site changes, localization, account features and browser restrictions can affect behavior. English control labels work best. Only messages loaded by ChatGPT are available, up to the latest 150 rows.

### Compatibility and testing

| Target | Checks |
| --- | --- |
| Stable 0.1.17 | macOS and Windows launchers passed. All 18 browser tests passed on macOS. |
| Nightly 0.1.18-nightly.20261220.6533 | macOS and Windows launchers passed. All 18 browser tests passed on macOS. |
| Nightly 0.1.17-nightly.20261216.6329 | Installed version detection and source patch check |

[All four setup checks passed](https://github.com/DEVLlN/T3DotCode/actions/runs/50671263983). First setup took about 2–3 minutes on the macOS runners and 6–8 minutes on Windows. Your connection and hardware will affect those times. These checks built the exact frontend versions, verified the bundled Dot bridge and tested discovery against simulated app layouts. The macOS desktop integration test used a simulated Dot. Live sign-in, calls and computer control still depend on your account and have not been verified in this public build.

These three versions have pinned source checksums. Other released versions use their exact official GitHub tag and require compatible frontend code and build tools. Setup stops if the tag is missing or the changes cannot be applied cleanly. Custom forks may differ from their release tag. There is no automatic switch to a different T3 version.

For manual selection, pass a quoted path to the launcher, or use `--version 0.1.17` with your installed version. Use `--list` to inspect detected apps.

### Development

Run `node --test tests/installed.test.mjs` for installer tests. With Electron installed, run `electron tests/session.cjs` to exercise a simulated login, avatar, send and reconnect in a temporary profile. No live account is needed. The browser test file in `web/` runs inside the matching T3 web workspace after applying `scripts/overlay.mjs` with its exported `overlay(root, version)` function. Run `vp test run --project browser --maxWorkers=1 src/components/DotConversation.browser.test.tsx` in `apps/web` with Playwright Chromium installed.

Based on [T3 Code](https://github.com/pingdotgg/t3code). See [LICENSE](LICENSE) for the MIT terms.
