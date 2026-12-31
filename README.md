# ![T3DotCode](docs/media/banner.png)

Chat with your ChatGPT Dots inside [T3 Code](https://github.com/pingdotgg/t3code). Pin multiple Dots in the sidebar, share files and take voice calls where available. Your existing Stable or Nightly app keeps its projects, settings and backend.

**[Download for macOS](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup.dmg)** · **[Windows x64](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup-amd64.exe)** · **[Windows ARM64](https://github.com/DEVLlN/T3DotCode/releases/latest/download/T3DotCode-Setup-arm64.exe)** · [All releases](https://github.com/DEVLlN/T3DotCode/releases)

## Install

You need a ChatGPT account with Dot access and a T3 desktop build with **View → Use Custom Frontend…**. On Windows, press **Alt** to reveal the menu.

1. Run setup and select your T3 installation. On macOS 13 or later, open the disk image and run **T3DotCode Setup**.
2. In T3, choose **View → Use Custom Frontend…** and select the folder shown by setup. Review the trust prompt.
3. Open **ChatGPT Dot** in the sidebar and sign in to ChatGPT.

**Before you trust a frontend**, remember that it can access your T3 conversations, connected environments and commands. The installers are unsigned, and the Mac app is unnotarized. Your operating system may block setup.

[Manual installation](docs/setup.md) · [Sign-in and privacy](docs/setup.md#chatgpt-sign-in-and-privacy) · [Uninstall](docs/setup.md#uninstall)

## Use your Dots

- **Switch Dots** with the arrow beside your Dot. Pin the ones you want to keep in the sidebar.
- **Find a Dot** with **⌘ Shift J** on Mac or **Ctrl Shift J** on Windows.
- **Give a Dot access to a computer** under **⋯ → T3 environments**. Each machine requires [separate approval](docs/using-dots.md#connect-a-t3-environment). Start with read-only access.
- **Check for updates** under **Dot → … → Check for T3DotCode updates**. [See how updates work](docs/setup.md#update-t3dotcode).

## Preview the model selector

[Watch the 19-second demo (MP4)](https://github.com/DEVLlN/T3DotCode/raw/refs/heads/main/docs/media/T3DotCode-X.mp4) · [How the handoff works](docs/model-picker.md)

Tell Astra the boat’s name, switch to Ghost and ask for it in the same thread. Ghost receives the previous messages as a Markdown attachment in its existing ChatGPT conversation. This feature is in development and isn’t included in v1.8.0.

---

[User guide](docs/using-dots.md) · [Development and releases](docs/development.md) · [Logo and media](docs/media) · [MIT license](LICENSE)

T3DotCode is an independent project unaffiliated with T3 Tools or OpenAI.
