# ![T3DotCode](docs/media/banner.png)

Open your ChatGPT Dot from the [T3 Code](https://github.com/pingdotgg/t3code) sidebar and chat as usual. Share files, make voice calls where available, or bring your Dot into an existing thread. Your existing Stable or Nightly app keeps its projects, settings and backend.

**[Download for macOS](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup.dmg)** · **[Windows x64](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup-amd64.exe)** · **[Windows ARM64](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup-arm64.exe)** · [All releases](https://github.com/DEVLlN/T3DotCode/releases)

## Install

You need a ChatGPT account with Dot access and a T3 desktop build with **View → Use Custom Frontend…**. On Windows, press **Alt** to reveal the menu.

1. Run setup and select your T3 installation. On macOS 13 or later, open the disk image and run **T3DotCode Setup**.
2. In T3, choose **View → Use Custom Frontend…** and select the folder shown by setup. Review the trust prompt.
3. Open **ChatGPT Dot** in the sidebar and sign in to ChatGPT.

**Before you trust a frontend**, remember that it can access your T3 conversations, connected environments and commands. The installers are unsigned, and the Mac app is unnotarized. Your operating system may block setup.

[Manual installation](docs/setup.md) · [Sign-in and privacy](docs/setup.md#chatgpt-sign-in-and-privacy) · [Uninstall](docs/setup.md#uninstall)

## Use your Dot

- **Customize your Dot** by selecting its name under the portrait and choosing **Customize Dot**.
- **Find your Dot** with **⌘ Shift J** on Mac or **Ctrl Shift J** on Windows.
- **Let your Dot manage T3** under **⋯ → T3 environments**. [Approve each computer separately](docs/using-dots.md#connect-a-t3-environment). Read-only access lets your Dot review threads. Starting threads and changing preferences require additional permissions.
- **Check for updates** under **Dot → … → Check for T3DotCode updates**. [See how updates work](docs/setup.md#update-t3dotcode).

## Link your Dot to a T3 thread

[Watch the 33-second launch video (MP4)](https://github.com/DEVLlN/T3DotCode/raw/refs/heads/main/docs/media/T3DotCode-X.mp4) · [How the handoff works](docs/model-picker.md)

Starting in v1.9.0, choose your Dot from the model selector in a new or existing thread. Your next message goes to your Dot’s existing ChatGPT conversation. When you switch from another model, T3 attaches earlier messages as `Context.md`. Check the thread for sensitive information first.

**Upgrading from v1.8.0 or earlier?** Save drafts, quit T3 and run the latest installer once with in-app updates enabled. Reopen T3 and choose **Dot → … → Add Dots to model selector**. [Setup and limitations](docs/model-picker.md)

---

[User guide](docs/using-dots.md) · [Development and releases](docs/development.md) · [Logo and media](docs/media) · [MIT license](LICENSE)

T3DotCode is an independent project unaffiliated with T3 Tools or OpenAI.
