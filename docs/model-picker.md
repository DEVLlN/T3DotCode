# Use a Dot as the thread model

Available in T3DotCode v1.9.0 and later on desktop. [Watch the 33-second launch video](https://github.com/DEVLlN/T3DotCode/raw/refs/heads/main/docs/media/T3DotCode-X.mp4).

## Before switching

When you send your next question, T3 sends prior messages as a `Context.md` attachment to the selected Dot’s **existing ChatGPT conversation**. Other T3 threads using the same Dot share that chat. Check the thread for sensitive material first. Long threads keep the most recent context.

## Set up the model selector

1. Run the [latest setup](https://github.com/DEVLlN/T3DotCode/releases/latest) with in-app updates enabled. If upgrading from v1.8.0 or earlier, save drafts and quit T3 first. The in-app frontend update alone cannot upgrade the local helper.
2. Reopen T3 and sign in to your Dot. Open **Dot → … → Add Dots to model selector** once per computer.
3. In a new or existing thread, open the model selector and choose **Dots** followed by your Dot’s name.
4. Send a text question. The reply appears in the same T3 thread. Use the selector again to switch back.

Keep the desktop app open. The local ACP provider handles one text turn at a time. It cannot accept your own attachments or make native agent tool calls. Existing Dot connections keep their own permissions. Remove **Dots** in **Settings → Providers** to disable it.

## If a reply is missing

Check the Dot chat before retrying. A failed upload can leave a draft. T3 never retries automatically or pastes the file into your message. Cancel stops waiting for a reply. It cannot recall a sent message.

T3 keeps message IDs on your computer. It looks for a direct reply or a single answer replacing the typing indicator. If another message intervenes or T3 cannot match the answer, the reply stays in the Dot chat.
