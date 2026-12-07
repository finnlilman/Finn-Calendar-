# Planner

A private planner that ranks what to do next. It installs on a laptop, Chromebook or phone, works offline, and saves everything on each device.

Sync between devices is optional. When it's on, the planner is locked with your sync password before it leaves the device, then stored in a hidden app folder in your own Google Drive. Only this app can see that folder, and nobody can read the file without the password, not even Google.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The page and its styles |
| `app.js` | The planner: calendar, Focus now, Personal agenda, Important dates |
| `core.js` | Field-by-field merging of changes from different devices, and the encryption |
| `store.js` | Saving on the device, Google sign-in, Drive sync, backup files |
| `config.js` | The Google client ID (empty until sync is set up) |
| `sw.js` | Offline support. Bump `VERSION` with each release |
| `manifest.webmanifest`, `icons/` | Lets devices install it as an app |

## How merging works

Every detail of every task is tracked separately with its own timestamp. When two devices changed things while offline:

- Different details of the same task (for example a rename on one device and "done" on the other) both survive.
- Crossed-off copies, list lines in agenda categories, skipped days and planned days are kept from both devices.
- Deleting wins over editing. The edited version waits in **Recently deleted** for 30 days on every device.
- If the details text of one task was changed on two devices, the newer one wins and the other is shown in the task's dropdown so you can pick.

## Setting up sync

1. Host the folder at an https address (GitHub Pages).
2. In Google Cloud Console, create a project, turn on the Google Drive API, set up the OAuth consent screen with yourself as a test user, and create a **Web application** OAuth client. Add the app's address as an authorized JavaScript origin and as an authorized redirect URI.
3. Put the client ID in `config.js`.
4. On each device, open the app, choose **Sync**, sign in with Google and enter your sync password.
