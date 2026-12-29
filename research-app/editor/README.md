# NexGen research authoring

The public Pages editor provides guided and JSON forms for all eight catalog collections. New platform and mission records appear in the atlas after a commit to main and the Pages deployment. New data is research documentation, not operational mission planning.

## Direct publishing from the SSD (Windows)

1. Start the desktop shortcut **NexGen Editor**, or run Start-NexGen-Editor.cmd in the primary repository. The script builds the editor and starts a loopback-only service at http://127.0.0.1:4178; it opens a one-time authorized browser session. Keep the console open while editing.
2. Choose a record or create a new one. Review sources, edit the guided form, and validate. Click **Publish directly to GitHub** and confirm the filename. The service validates against the latest GitHub catalog, compares the original record to detect stale edits, builds a commit containing only the validated catalog JSON, pushes to main without force, then fast-forwards the clean SSD checkout. Git uses your existing Windows GitHub credential configuration. No token is collected in the web editor.
3. The live atlas deploys through GitHub Actions. Check the displayed revision and GitHub history. A no-op edit does not create an empty commit.
4. Use **Sync SSD and refresh** to load remote edits. Close the console and relaunch to reauthorize after signing out or expiration. Browser drafts are local to each origin. Export/import to move drafts between the public and authenticated editors.

## SSD synchronization

Sync-NexGen-SSD.cmd performs an authenticated fetch and fast-forward-only merge into the primary working copy; it never resets, stashes or overwrites dirty files. The scheduled task on the laptop invokes it periodically when the user is logged in and the SSD is connected. See %LOCALAPPDATA%/NexGenAirBattlespace/sync.log for outcomes. If the SSD is ahead, inspect your commits and run Sync-NexGen-SSD.cmd --publish-local only when ready to publish all committed changes; if histories diverge, review them manually. Never force push. If a process crashed and left .git/nexgen-authoring.lock, check that no sync/publish process is running before removing that lock directory.

## Hosted GitHub sign-in (optional activation)

The same editor includes a Netlify Functions publishing service, using GitHub App user access tokens, state and PKCE, encrypted short-lived HttpOnly cookies, a per-session CSRF token, explicit admin/installation checks, server-side schema validation, and a non-force Git reference update. The public Pages site remains unchanged except for a link to the hosted editor when configured.

1. In your hosting account, link this repository's main branch to a new Netlify site using the checked-in netlify.toml (base research-app, publish editor-dist, functions netlify/functions). Do not migrate or change the ACES website.
2. Register a private GitHub App owned by Flighter13, with the exact hosted editor URL as its homepage and callback URL https://YOUR-EDITOR-HOST/api/editor/callback. Set repository permissions to Contents read/write and Metadata read only. Disable webhooks if not needed. Install for **only** Flighter13/NexGen-Air-Battlespace; do not give the app access to other repositories or additional permissions.
3. Add the following server-side production environment variables through the host's secret settings (not repository files, chat, VITE_ variables, or client local storage):
   - NEXGEN_EDITOR_ORIGIN: exact HTTPS origin, with no trailing slash
   - NEXGEN_GITHUB_CLIENT_ID: GitHub App client ID
   - NEXGEN_GITHUB_CLIENT_SECRET: GitHub App client secret (secret)
   - NEXGEN_GITHUB_INSTALLATION_ID: App installation ID
   - NEXGEN_GITHUB_REPOSITORY_ID: numeric repository ID
   - NEXGEN_SESSION_KEY: randomly generated 32-byte base64url key (secret), e.g. with node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))" in your private terminal, then paste into the host's secret field
   - NEXGEN_ADMIN_LOGIN: Flighter13 (optional, defaults to the same)
4. Re-deploy the hosted editor; test Sign in with GitHub and verify authorized access. An unauthenticated request must not publish. After a successful hosted sign-in test, set the repository Actions variable NEXGEN_HOSTED_EDITOR to the exact public HTTPS editor URL and run the Pages deployment. This is a public URL, not a secret.
5. The laptop's scheduled synchronization picks up hosted-editor commits when online. No local repository is exposed to the internet.

The hosted service is not active until a site and app installation are authorized and configured. No hosted credentials are bundled in the static site.

## Manual fallback and testing

Without a publishing session, validate/export/copy JSON and use the existing GitHub edit/create-file link. Validation checks schema and references, not factual accuracy. Source records must be published before dependent records. For development: npm test; npm run build -- --base=/NexGen-Air-Battlespace/research/; npm run editor:build. Backend tests use an isolated temporary Git repository and mock GitHub API, never production test records.
