# MyMail

A Mailbird-inspired Windows desktop email app built with Electron, React, Express, ImapFlow and Google's APIs. Includes a unified inbox, account and label filters, search, attachments, read/unread, stars, bulk actions, archive, trash, local drafts, compose/reply/forward, calendar, contacts and dark appearance. New profiles start empty. Existing profiles automatically remove the original sample accounts and records while preserving connected accounts, imported records and user-written drafts.

## Windows desktop app

Use `release/MyMail-Setup-1.0.0.exe` to install for your Windows user, with Start Menu and desktop shortcuts. The standalone executable is also available at `release/win-unpacked/MyMail.exe`; keep that whole folder together. Node.js is not required to run the packaged app. This development release is unsigned.

To launch from source:

```powershell
npm install
npm run desktop
```

After building once, `npm start` opens the desktop app. `npm run desktop:dist` builds the Windows installer; `npm run desktop:pack` builds the unpacked executable.

The desktop app owns its bundled backend and shuts it down when you quit. It uses a private process token to protect its loopback API, a sandboxed renderer with context isolation and Node integration disabled, native menus, a tray icon, a single-instance lock, and remembered window size. External links and Google sign-in open in your default browser. Press **Alt** to reveal the menu and **Ctrl+N** to compose.

Drag the divider at the right edge of the folder sidebar or message list to resize that column. Widths are remembered across restarts and adapt when the window gets smaller. Double-click a divider to reset it, or focus it and use Left/Right (Shift for larger steps), Home/End, or Enter to reset. The icon rail stays fixed.

Use the collapse icon at the top right of either blue column to give the message reader more room. Click its expand icon to restore the column to its saved width. Collapsed columns are remembered across restarts; smaller screens continue to use the folders menu and message back button.

Favourites appears above Your Mail in the MyMail column. Hover over a folder in Your Mail or the account directory tree and click the + beside it to add it, including custom folders. The + also appears when using keyboard focus and stays visible on touch devices. Shortcuts show the account they belong to and are remembered on this device. Use the × beside a shortcut to remove it. Run `npm run test:favourites` to check folder selection, account filtering, saved shortcuts and removal with disposable desktop data.

Hover over a message to reveal flag, read/unread, archive, snooze, label and delete buttons. They also appear when the row or one of its controls has keyboard focus. Flagging uses the provider's starred/flagged state. Delete moves mail to Trash; in Trash the same action restores the message to Inbox. Snooze moves the message into the local Snoozed view, where the same action returns it. Labels apply to the message whose popup you use. Quick actions do not open the message. Touch devices show these actions without requiring hover.

Desktop data lives in `%APPDATA%/MyMail`. Account passwords and Google tokens are encrypted using Electron's Windows-backed safeStorage before being written to `accounts.enc`. Local mail, drafts, contacts, events and appearance live in the app's Chromium profile. Browser-preview data is separate from desktop data. Disconnect an account in Settings to remove its saved credentials and imported records. Windows encryption protects data at rest; it is not protection against other processes running as your Windows user.

For Google setup, use **File → Google connection setup** (press Alt first). Enter your Google OAuth client values in the opened `config.env` file, save, and restart MyMail. Enable Gmail, Calendar and People APIs and configure a **Web application** OAuth client with this desktop redirect URI:

```text
http://127.0.0.1:47832/api/auth/google/callback
```

Then connect Google from Settings. The browser completes authorization and returns control to MyMail. Google client configuration is in `config.env`; user account tokens and passwords are in the encrypted vault. Live provider operations still require your credentials and authorization.

## Checks

`npm test` runs the mail API and desktop API integration checks. `npm run test:desktop-crypto` checks Windows encryption availability, writes and decrypts a disposable encrypted fixture, and verifies the file contains no fixture plaintext. The native Ctrl+N compose flow and standalone app launch have also been checked interactively. Live provider sync requires account credentials for end-to-end testing.

## Optional browser development

Requires Node 22 or newer.

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open http://127.0.0.1:5173. The API runs at http://127.0.0.1:3001. Build the frontend with `npm run build`; `npm run web:start` then serves the built app and API on port 3001 (set `APP_ORIGIN=http://127.0.0.1:3001` when using this mode).

## Google setup for the browser development version

1. Create a Google Cloud project and enable **Gmail API**, **Google Calendar API**, and **People API**.
2. Configure the OAuth consent screen. For a personal development app in testing mode, add your Google account as a test user.
3. Create a **Web application** OAuth client. Add `http://127.0.0.1:3001/api/auth/google/callback` as an authorized redirect URI.
4. Copy the client ID and client secret to `.env` using the names in `.env.example`. Restart `npm run dev`.
5. Open Settings in MyMail and select **Google account → Connect**. Approve Gmail, calendar events, and contacts permissions. A normal personal Google account is supported; a paid Google Workspace subscription is not required.

The app uses `gmail.modify`, `calendar.events`, and `contacts` scopes. Google's policies and verification requirements apply to distribution beyond personal testing. See [Google's OAuth server flow](https://developers.google.com/identity/protocols/oauth2/web-server) and [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes).

Mail checking defaults to Live in Settings → General. IMAP keeps an inbox connection open using IDLE; Gmail checks mailbox history every 10 seconds and fetches mail only when it changes. Live mode reconnects automatically and performs a mail refresh every minute as a fallback. MyMail must be running (the tray is sufficient); sleeping or offline devices catch up after reconnecting. Gmail push through Cloud Pub/Sub is not configured, so Gmail arrival updates can take about 10 seconds plus fetch time. Manual and scheduled checking remain available.

Select Sync to refresh mail, calendar and contacts together. Calendar events and contacts created or deleted while connected are written to Google. Google sync currently imports the most recent 40 messages, up to 250 events beginning last month, and 100 contacts. Live updates refresh mail only; calendar and contacts refresh through Sync or scheduled checking. It does not paginate the entire mailbox/address book or support secondary calendars. New items use the first connected Google account. Existing events and contacts can be edited from their detail dialog; edits to Google records are written back to Google.

## Calendar details and reminders

Events support descriptions, locations or meeting links, timed or multi-day all-day dates, busy/free availability, and visibility. Google events also show their organiser, guests and response status, video meeting link, and recurrence status when supplied by Google. Guest lists and recurrence rules are displayed only; edits affect the selected occurrence.

Add up to five reminders with a custom number of minutes before the event (0 means at the start). New events start with a ten-minute notification. Remove all reminders to disable them. Existing Google email reminders and calendar defaults are preserved; explicit reminders sync using [Google Calendar's reminder settings](https://developers.google.com/workspace/calendar/api/concepts/reminders).

While MyMail is running, notification reminders appear as persistent in-app alerts and Windows notifications, including when the app is in the tray. MyMail must remain running; it does not schedule Windows background tasks after quitting. Local all-day reminders use 9am on the first day. Google delivers its calendar-default and email reminders. Recently due reminders are caught up within 15 minutes, and delivered reminders are remembered across restarts to avoid repeats. Run `npm run test:calendar` for the isolated desktop calendar smoke test.

## HTML mail and signatures

Messages display HTML by default, with plain-text fallback for older mail. Use Sync to refresh previously imported messages with their HTML content. The composer supports bold, italic, underline, links and lists; sent mail includes HTML and a plain-text alternative. Formatting is preserved in local drafts. Incoming HTML is sanitized and displayed in a sandboxed frame.

Settings has Accounts, Signatures and Appearance tabs. In Signatures, choose an account and enter a formatted signature. Changes save automatically on this device and are remembered by email address. Signatures are added to new messages, replies and forwards, and can be edited in the composer. Changing the From account replaces the automatic signature without replacing your message. Existing drafts keep their saved signature until the sender is changed. Clear an account's signature to disable it for future messages.

## Connect IMAP / SMTP

Open Settings → IMAP / SMTP. Enter your email, password (or provider app password), IMAP server on TLS port 993, and SMTP server on port 465 (TLS) or 587 (required STARTTLS). Both connections are verified before adding the account. Recent messages are fetched from Inbox and special-use Sent, Drafts, Archive and Trash folders. Archive/trash require the provider to advertise those special-use folders. Sending uses SMTP and attempts to append a copy to the Sent folder.

IMAP accounts only synchronize mail. Calendar and contacts use Google, independently of any IMAP connection.

## Current scope and storage

This is a functional local MVP, not a production-complete email client. Desktop connections persist in the encrypted account vault. In the optional browser development version, connections live only in server memory and restarting the server requires reconnecting. Local storage holds locally composed drafts, imported HTML and plain-text mail, contacts, events, column widths and appearance preference. Disconnecting an account clears its imported records. Use this on your own computer; do not expose the local server publicly. A hosted multi-user deployment would need user authentication, session expiry/cleanup and provider verification. The installer is unsigned and does not include automatic updating.

Drafts, labels and snooze are local features and do not sync to the provider. Snooze is a manual holding view; it does not automatically resurface messages on a schedule. Attachments are supported for sending and downloading. Forwarding copies message text, and does not automatically include original attachments. Emails display plain text to prevent remote trackers and unsafe HTML. Sending requires a connected account. Messages written offline can be saved as local drafts.

Keyboard shortcuts: `C` to compose, `/` to search, `Esc` to close dialogs. Mail actions are written to connected providers for read/unread, stars, archive and trash. External credentials are required to verify live provider operations.
