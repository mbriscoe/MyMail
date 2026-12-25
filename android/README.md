# MyMail for Android — development preview 0.1.11

A separate, standalone native Android adaptation of Mark's MyMail Windows desktop project (https://github.com/mbriscoe/MyMail), reviewed at commit 73e8e7db5971cdcfc49a431eed6c72c2ac9f7f3e. This version uses the original icon and navy/blue palette. No desktop project files have been changed. The application communicates directly with mail providers rather than exposing the original desktop's local single-user server.

## Background downloads

**Accounts → Preload messages** is enabled by default. After each refresh MyMail fetches the current folder in small read-only batches, starting with important and recent mail. Each account can preload up to 60 messages and 8 MiB per refresh. Refresh can use mobile data. Messages larger than 1 MiB or with an unknown size are fetched on demand. External images only load when you open the message, subject to your image setting.

When MyMail is closed, Android can also check the newest 12 inbox messages per account on an unmetered network, with a 3 MiB limit per account. MyMail requests a check about every 30 minutes while the battery is not low. Android decides when to run it. Opening MyMail after a reboot restarts scheduling. The inbox list itself still refreshes from the mail server.

Downloaded bodies are cached in memory (16 MiB) and in encrypted app cache files (up to 48 MiB and 240 entries). The files are bound to the account, folder, UID validity and UID. Copies older than seven days are ignored and pruned on writes. Turning preloading off or removing an account clears the cache. Preloading never changes read status. Tapping an uncached message starts a normal fetch without waiting for the background queue.

## Reader and sync

The reader serves the prepared email from memory. A failed page falls back to the text alternative. Choose **Message actions → Show plain text** to switch manually. Missing pictures do not prevent the rest of the email from opening.

The inbox updates immediately when you star, change read status, archive or move to Trash. Changes sync in order for each account. Failed changes revert in the list, with a prompt to refresh if the server outcome is uncertain. Pending changes require a connection and are not saved as an offline queue.

Accounts refresh independently. MyMail reuses active mail connections for up to 60 seconds of idle time. The app keeps recently opened messages in memory for quicker reopening. Remote images still follow the image privacy setting.

## Updates from GitHub

Install this preview over the existing signed app. Under **☰ → App updates**, choose **Sign in on GitHub**. The browser opens GitHub's fine-grained token form. Select only **mbriscoe/MyMail**, give **Actions** read-only access, and leave other optional permissions off. Copy the generated token directly into the masked field in MyMail and tap **Connect & check**. The form proposes 90 days. Reconnect when the token expires. Never send the token in chat. Disconnect removes it from this device. Revoke it on GitHub to invalidate it.

The updater checks while the inbox is in the foreground, on launch, on return after at least a minute since the last check, and about every 15 minutes while open. Choose **Check for updates now** for an immediate check. **Later** defers automatic offers for the same build for a day. You can disable automatic downloads without disconnecting.

The updater retrieves the latest successful push or manual Android workflow build from the android-preview branch. It checks the archive checksum, the single expected APK, package ID, pinned signing certificate and version. A new version opens an installation prompt. On first use Android may ask you to allow installs from MyMail. Approve the Android update screen to finish. Update checks run in the foreground. Android prompts before installation.

## Choosing a mailbox

With two or more connected accounts, scroll the row above search and tap an address or All accounts. The current folder and search are retained when switching. Refresh checks all connected accounts. A new message defaults to the selected account, or the first account in the unified view. Replies, forwards and saved drafts retain their original sender where available. The app remembers your choice across restarts and initially opens the first mailbox on upgrade. Adding an account selects it. The one local draft remains shared.

Each address shows its unread count for the current folder. **All accounts** shows the combined count. Refresh gets the folder totals from IMAP, including older mail beyond the 60 messages loaded per account. Reading, marking unread or moving a message updates the badges locally. Search results and Starred count only matching loaded messages. The status beside the search icon describes the loaded list.

A dash means the count is unavailable. A plus after a count means the app could confirm only that many unread messages, for example when one account failed to sync or a server did not supply the full folder count.

## Message list controls

The folder name and actions share one toolbar. Use the people icon to choose an account, the circular arrow to refresh, and the pencil to compose. Tap the magnifying glass to search loaded messages. The X clears and closes search. Long-press an icon for its label.

On wider screens the actions sit beside each message. Narrow screens and larger text can move them below the subject. Long-press the message text for a reminder of the available swipe gestures. Reply is in the message toolbar. Save draft and Send are in the compose toolbar. Sending still requires confirmation.

Tap the funnel beside the magnifying glass to show **Unread only**. It turns blue and shows a tick while active. Tap it again to show all loaded messages that match your account, folder and search. The filter stays on while you read mail, switch accounts or folders, and refresh. Opening a message or marking it read removes it from the filtered list. A fresh launch starts with the filter off.

Tap the star to star or unstar, the flag to mark or unmark Important, or the envelope to switch between read and unread. A filled flag indicates an important message. The blue closed envelope indicates unread mail. Long-press an icon for its action.

Important messages appear first in each loaded list, including search results and All accounts. Each group is sorted newest first. Stars and read status sync via IMAP. Important is saved on this device per account and cleared when the account is removed. MyMail remembers it by a digest of the message ID. If a message has no ID, the flag is specific to its folder and IMAP UID.

## Features

- Touch-first inbox, account selector, unified list, search of loaded senders and subjects, refresh and message reader.
- Multiple IMAP/SMTP accounts; explicit verification of both connections.
- IMAPS on port 993; SMTP implicit TLS on 465 or mandatory STARTTLS on 587; certificate hostname verification enabled. No cleartext mail-server option.
- Each refresh loads up to 60 recent messages for the selected folder, per account.
- Inbox, Sent, Archive, Trash, and starred messages among the 60 most recent inbox messages per account; special-use folder discovery. Servers without a supported IMAP MOVE operation may reject move requests gracefully.
- Read/unread and star/unstar, archive, trash and restore, compose, reply and forward with HTML and plain-text alternatives.
- Swipe left to move a message to Trash; swipe right to archive. Swipes require a deliberate horizontal drag and use the provider's existing folder and MOVE support; no permanent deletion. Delete is disabled in Trash and archive is disabled in Archive.
- Account setup has a Show password checkbox, masked by default and when the application pauses.
- One manually saved local draft; saving another replaces it.
- Light/dark appearance, original launcher icon.
- Accounts and local draft encrypted with AES-GCM using an Android Keystore key; Android backup disabled.
- HTML reader with text fallback, inline pictures and remote images. Pinch to zoom. Long-press a loaded image to save it using the Android file picker.

## HTML mail and images

MyMail prefers the HTML part of a message and escapes plain text for display. The editor accepts text. Outgoing messages contain both escaped HTML and plain text. Replies and forwards quote text only.

Remote images are requested when you open mail. An image request can tell the sender you opened the message. Switch off **Accounts → Message images → Download remote images** to choose per message. The setting does not hide embedded images. No pictures are added to the gallery automatically.

The reader removes scripts, forms, external styles and unsupported formatting. It uses a restricted WebView and asks before opening web links externally. Remote pictures require public HTTPS hosts on port 443. The reader tries HTTPS for HTTP image URLs. It supports up to 64 raster pictures, 6 MiB per picture, 12 MiB of embedded images and 16 MiB of remote images per message. Large images, unsupported formats, external fonts and some complex layouts may be omitted. The text and HTML parts share a 2 MiB input limit.

## Build

Android Studio: open this project folder, install Android SDK Platform 35 when requested, choose JDK 17, sync Gradle, and run on your phone. For a command-line build with JDK 17, SDK 35 and Gradle 8.9 installed:

```sh
gradle :app:testDebugUnitTest :app:assembleDebug :app:lintDebug
```

The APK should be generated at `app/build/outputs/apk/debug/app-debug.apk`. The debug build is intended only for testing. For release distribution configure your own signing key, never commit it, and validate Play requirements and dependency/security updates.

The build workflow is stored at the repository root, in .github/workflows/android.yml. It targets the android-preview branch, runs in the android/ directory, and uploads the APK as a GitHub Actions artifact when compilation succeeds.

## Permanent signing (0.1.2 onward)

Set the repository Actions secret `MYMAIL_ANDROID_SIGNING` to the private signing bundle supplied to the repository owner (format: password, colon, base64 PKCS12 keystore). Alternatively, set the three Actions secrets `MYMAIL_SIGNING_PART_1`, `MYMAIL_SIGNING_PART_2`, and `MYMAIL_SIGNING_PART_3` to the respective private files (1548 characters each). When any split secret is present, all three are required; their contents are joined in order and validated against the same pinned certificate. Never publish the bundle, its parts, key, or password. The workflow refuses to produce an APK without the secret, validates the supplied certificate against the pinned SHA-256 fingerprint `3a73a6c8a7fcd85d837907688abab4db89b09afc9a99e8908f28a611f167eb3d`, and verifies the completed APK signature before upload. It deletes the temporary keystore after the build. Keep a secure offline backup of the signing bundle; do not rotate it for normal updates. Increase versionCode for each new release. Locally built debug APKs without the signing environment variables will use a different key and cannot update the permanently signed build.

## Connect mail

Open Accounts → Add IMAP / SMTP account and enter your provider's mail host names and password or provider-supported app password. Gmail preset supplies host names only, not Google's OAuth service. For Gmail, use a provider-supported app password if available; accounts requiring OAuth cannot yet connect. Do not enter credentials into source code or share them with the developer. A test mailbox is recommended before using a primary mailbox.

Sent-folder copy is attempted after SMTP accepts the message. A failed copy is reported separately; do not resend solely because a Sent copy is missing. Providers that save outgoing messages themselves may produce duplicate Sent copies. If a connection fails while sending, verify with your provider before retrying.

## Status and limitations

This is a development preview. The 0.1.0 APK previously compiled and passed Android lint on GitHub Actions. The 0.1.1 workflow builds and checks the new changes. Device UI behaviour and live IMAP/SMTP still require testing. No real mail account was connected or changed. The permanently signed 0.1.2 build requires one final reinstall if upgrading from 0.1.0 or 0.1.1. This clears local account settings and drafts. Subsequent APKs built with the pinned permanent certificate and increasing version codes can update in place.

Remaining desktop parity: Gmail OAuth, Google Calendar, contacts, reminders, tasks, labels, favourites, snoozing, full-mailbox search/pagination, attachments, rich-text editing and signatures, full offline mailbox access and notifications. The current mail list is memory-only. Compose content must be manually saved as a draft before Android terminates the process. The app is not intended as a production-ready email client.

Next phase: build and install a debug APK; verify all core flows using a test account; add Gmail OAuth (no embedded client secret), calendar/contacts, attachments and background sync, and then perform a dependency and privacy review before production release.

## Project layout

- `app/src/main/java/uk/co/mymail/android/MainActivity.java`: touch UI
- `Account.java`: account validation and model
- `Vault.java`: encrypted storage
- `MailService.java`: IMAP and SMTP
- `MailBody.java`: MIME decoding and email formatting
- `MailReader.java` and `RemotePictures.java`: message rendering and image fetching
- `tools/ParseJava.java`: syntax-only check using the JDK
- `.github/workflows/android.yml`: Android CI build template

No secret values, email account data, signing keys, or APK are included.
