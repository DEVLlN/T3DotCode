# Using Dots in T3 Code

## Switch, pin and customize Dots

When ChatGPT lists multiple Dots, open the arrow to the left of your Dot in the sidebar. Select a name to switch, use the pin beside each name to keep it visible, or choose **Pin all**. With no pins the sidebar follows the active Dot. Pins are saved on this device.

To edit the active Dot, select its name under the portrait and choose **Customize Dot**. Save changes in ChatGPT’s editor inside T3, then close the view. If ChatGPT opens the profile instead, use its customization controls when available. Switch Dots first to edit a different one. The portrait follows your pointer when T3 can separate both eyes from the artwork. It supports light and dark faces, including some designs with glasses. With reduced motion enabled, the eyes follow the pointer without a transition.

You can also select your Dot’s name in the chat header to switch Dots. If yours isn’t listed, select **Choose in ChatGPT**, switch there and close the ChatGPT view. Text drafts stay separate when switching between identified Dots in the same session. Finish replies, remove files and stop recordings before switching. For a manual switch in ChatGPT, finish any draft first.

Press **Ctrl+Shift+J** on Windows or **Cmd+Shift+J** on Mac to search Dots from T3’s chat workspace. Choose a Dot with Enter. ChatGPT’s navigation supplies unread counts when available. Previously visited Dots can show their artwork. With Dot alerts enabled, use the bell beside each Dot to mute it. Inactive Dot alerts require the signed-in page to expose unread changes.

## Connect a T3 environment

Select **⋯ → T3 environments** and choose a machine. Devices with an unexpired ChatGPT grant show it in the list. Use **Connect another account** for a different login. If you see **Copy URL and open ChatGPT**, start at step 2. If you already connected the server, skip to step 6.

1. Select **Set up ChatGPT**. T3 opens its own sharing wizard with ChatGPT selected. Sign in to T3 Connect and enable the selected machine’s tunnel if prompted. This makes the server reachable through T3 Connect. Review any linked machines shown in the wizard.
2. In T3, select **Copy URL and open ChatGPT**. This copies the server address and opens [ChatGPT Plugins](https://chatgpt.com/plugins) in your browser.
3. Sign in with your Dot’s account. On the **Plugins** page, select **+**, then **Add custom MCP server**. If that option is missing, check whether your account or workspace allows custom plugins.
4. Paste the URL from T3, choose **OAuth**, then create and install the plugin. Allow it for your Dot if prompted.
5. Approve access on T3’s approval page. Start with **Read-only** to inspect projects, threads and preferences. Some servers ask you to choose a level before opening ChatGPT and give you a one-time code. Enter it only on T3’s approval page.
6. Back in T3, close the setup wizard if open. Select **Check access** for one machine or **Check all online devices** for a single request covering all connected devices. Review the draft and press **Send**. Confirm that Dot reports each expected machine. Repeat setup for any additional server that needs access. A ChatGPT session listed by name alone cannot verify which Dot has access.

Expand **Ask your Dot** to add an editable request to the composer. Try **Review threads**, **Start a thread** or **Change a preference**. With text already in the composer, **Use my draft** adds the selected environment ID above your own request. These instructions guide Dot. T3 enforces permissions. Thread actions require more than read-only access, and some settings require full access, which can allow commands and file edits without further approval.

Use **Manage access** to review or revoke a connection on the selected machine. Use **Manage environments** to add or reconnect machines. Signing in to Dot alone grants no T3 permissions. The add-on never sends a setup request automatically.

## Messages, files and calls

The chat UI supports replies, reactions, read receipts, activity, formatted text, call cards, attachment previews and sending up to ten files totaling 25 MB, subject to ChatGPT limits. Dictation uses T3’s speech controls. Calls and the floating computer preview depend on ChatGPT exposing those controls and T3 granting the relevant permissions. The mini player can request control when a remote session is available. If delivery is uncertain, check the thread before retrying. The add-on does not automatically resend.

Hold the waveform button to record a voice message with microphone permission. Release to attach it and press Send after review. Escape cancels and recording stops after two minutes. ChatGPT must support audio file uploads. The phone button starts a live call where available. The bar above the conversation shows call status and elapsed time. Use the speaker button to mute playback, the sliders to open ChatGPT’s call controls, or the red phone to hang up.

Replies update as ChatGPT renders them. **Latest messages** returns to the bottom without moving you while you read older messages. Reactions appear immediately and revert if unconfirmed. A submission indicator shows that the composer accepted a message. Read receipts come from ChatGPT.

## Dot workspace

Click your Dot’s avatar to see its profile, current status, contact shortcuts, browser, devices, activity and outputs. The panel reads the signed-in Dot page. Device status, availability, actions and schedules come from ChatGPT. English labels work best. Missing controls, site changes and account restrictions can limit the integration.

- **Activity** opens task details, progress and available actions in T3. A request with a recognizable question and decision buttons shows each choice in the conversation. T3 checks the room, incoming message, question and all options again before submitting your exact choice. It never retries a decision. An unsupported request can still require review in ChatGPT.
- **Scheduled** shows exposed schedules and controls. Open a schedule to edit its fields, pause, resume or delete it where offered. Apply field changes, then use Save if the form offers it. Create a schedule in chat starts an editable draft.
- **Search** and **Files** start with the latest 150 rendered messages. Search all history walks earlier pages until ChatGPT stops returning rows. You can stop and continue. A missing anchor pauses the search. The index lives in the open panel and can only cover history the site makes available.
- **Files** can preview images, text, PDFs, audio and video. Direct previews use supported file types up to 12 MiB and show the first 500 KiB of text. A file must still be accessible from the signed-in page. Download uses the host’s file handling. When direct bytes aren't available for a message attachment, T3 tries its original download control.
- **Dot settings** includes appearance, behavior, memory, contact details and pause controls. Sensitive setup such as password management or linking a service stays in the provider’s own UI.
- **Background alerts** are optional. With T3 running, a closed Dot panel checks every 30 seconds for replies, requests and completed activity. Alerts omit conversation text.
- **Show call controls** opens an active call. The composer supports replies, reactions, attachments and dictation. Responses can display tables and math.

## Run Codex CLI

**Run with Codex CLI** starts a separate scratch thread using T3’s enabled Codex provider on the displayed primary environment. Review the target and instructions. Start background task uses approval-required mode. The thread runs under T3 and does not require a ChatGPT desktop window. The CLI must remain installed. Review any T3 permissions in the new thread. A Dot computer request can also open this form. Launching a task leaves that request unchanged and keeps the result in T3.

For Dot-managed work, choose **⋯ → T3 environments → Ask your Dot → Use Codex CLI** to prepare a request for a specific machine. **Prefer Codex CLI** drafts a routing preference for future tasks. Review and send the draft. These options depend on the connected T3 plugin reaching the selected environment with permission to launch threads. If the server is unlinked, use the local task button or connect the right server. Codex's available tools and OS permissions determine whether it can control desktop apps. A ChatGPT computer-use permission only applies to its own connection.

A text draft without attachments can survive a window reload in session storage when the same conversation and reply target are still identifiable. If a reply cannot be prepared, the draft stays editable. **Use quoted text** converts it to a plain quote for review. Sending still requires your action.
