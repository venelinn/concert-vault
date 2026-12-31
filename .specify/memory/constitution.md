<!--
Sync Impact Report (3.12.0 → 3.13.0, MINOR, 2026-12-31, TV 0.24.0)
- "TV online lookups": the TV app MAY carry TMDb and fanart.tv keys built in (like Jellyfin and Kodi), kept out
  of the repository (tv/local.properties) and so as public as the APK; a key typed on a TV wins. Owner decision:
  the owner's own keys for now (the app is shared with friends only); a separate app key is the later step.
  The TMDb credit shows in Settings → About.

Sync Impact Report (3.11.0 → 3.12.0, MINOR, 2026-12-31, TV 0.23.0)
- Principle I: new "App updates" exception: the TV app MAY ask GitHub's public releases API for a newer
  version of itself, only when the user presses Settings → About → Check for updates; the request carries
  nothing about the user or the library; installing needs the user's confirm and Android's signature check.
- "TV online lookups": keys may be shown in full only while the user types them.

Sync Impact Report (3.10.0 → 3.11.0, MINOR, 2026-12-30, specs 005, 019, 020)
- Title and wording: the products are named Concertio Manager (the Mac web app, formerly Concert
  Vault), Concertio (the Google TV app) and Concertio Studio (the concert-chapters app). Technical
  identifiers (TV applicationId `app.concertvault.tv`, database and setting names, the NAS folder
  `ConcertVaultTV`, repository and package names) stay as they are, so updates in place keep data.
- Principle I: new "TV online lookups" exception (spec 005): opt-in on that TV, off by default,
  minimal queries, keys stay on the TV; zero internet requests while off.
- Principle I: new "Google Drive backup" exception (spec 020): the owner's own Google account,
  `drive.file` scope, a visible "Concertio" folder, the backup export only, owner-started or an
  owner-enabled schedule; restore allowed; the Google token is stored like API keys.
- Principle III: the TV client may also stand alone on a read-only index of the owner's shares.
- Technology Constraints, Storage: the blanket "cloud storage violates I and II" rule now excepts the
  Drive backup copy only; a hosted or cloud live database is still not allowed. Clients and External
  metadata services mention the TV lookups and keys.
- Templates: no change needed. Follow-up: rename copy in the apps (spec 019), CLAUDE.md title.

Sync Impact Report (3.9.0 → 3.10.0, MINOR, 2026-12-20, spec 011)
- Principle I and Technology Constraints: owner viewing data now includes playlists (named lists of
  concerts and songs). They change in production too, are exported in backups, are written by TVs
  in their viewing files like My list, and are never published or sent to third parties.
- Templates: no change needed. Follow-up: none.

Sync Impact Report (3.8.0 → 3.9.0, MINOR, 2026-12-20, owner request)
- Principle I: new "Owner's computers" exception. The dev server, only when started with
  `pnpm dev:lan`, also serves the whole app to private home-network addresses, so the owner can use it
  from their own laptops. Off unless that command is used; never in production; never public addresses.
- Technology Constraints, Runtime: mentions it.
- Templates: no change needed. Follow-up: none.

Sync Impact Report (3.7.0 → 3.8.0, MINOR, 2026-12-10, spec 006 FR-013–FR-016)
- Principle IV: new "Convert to MKV" exception. The owner's concert-chapters app may write a lossless
  MKV copy beside a video, and, only after the owner checks it and confirms, move the original to
  the macOS Trash. Concert Vault itself still never writes media; it only points its catalog row at
  the MKV afterwards.
- Templates: no change needed. Follow-up: none.

Sync Impact Report (3.6.0 → 3.7.0, MINOR, 2026-12-09, spec 007 FR-025–FR-028)
- Principle I, home file-shares exception: TVs may also write a password-free copy of their own
  settings (tv-settings.json) to the sync folder. Logins themselves still never leave the TV.

Sync Impact Report (3.5.0 → 3.6.0, MINOR, 2026-12-09, spec 007)
- Principle I and Technology Constraints: viewing data now includes watch history.
- Principle I: new "TV system features" bullet: own home-screen row (switchable) and the system
  speech recogniser on a button press only.
- Templates: no change needed. Follow-up: none.
-->
# Concertio Constitution

## Core Principles

### I. Private by Default

Concertio is a single-user catalog of the owner's downloaded concerts. It is made of three apps:
**Concertio Manager** (the web app on the Mac, formerly Concert Vault; "the Mac app" below),
**Concertio** (the Google TV app; "the TV" below) and **Concertio Studio** (the separate
concert-chapters app). Technical identifiers that existing installs depend on (the TV's
applicationId `app.concertvault.tv`, database and setting names, the NAS folder `ConcertVaultTV`,
repository and package names) MUST NOT be renamed without a migration that keeps the owner's data.

- All catalog data (metadata, notes, tags, settings) MUST be stored locally on the owner's machine.
- The app MUST NOT send catalog data, file paths, usage data or telemetry to any third party.
  No analytics, tracking scripts or third-party error reporting.
- There are no user accounts, sign-up or multi-user features. If authentication is ever added,
  its only purpose is to protect the owner's own instance.
- Any feature that would contact an external service, such as a metadata lookup, MUST be
  opt-in, triggered explicitly by the owner, and send only the minimum query it needs.
- **Publishing exception**: the owner MAY publish a read-only snapshot of the catalog to a static
  host (for example Netlify). Publishing MUST be triggered explicitly by the owner each time, MUST be
  password-protected, and MUST NOT include local folder paths, source/drive names or anything the
  owner has not opted into. The local catalog remains the only source of truth; nothing is read
  back from the published copy.
- **Friend picks**: visitors who have the published site's password MAY send the owner a list of
  concerts they'd like ("picks") through the site host's own form handling, which keeps the
  submission and emails it to the owner. A pick list holds only the visitor's name, a note and the
  picked concerts' ids, titles and sizes; picks stay in the visitor's browser until sent, no other
  service or script is involved, friends get no accounts, and nothing is read back into the Mac app.
- **Paired-devices exception**: the owner MAY turn on access for their own paired devices on the
  local network (for example the Google TV app). This access MUST be off by default and turned on
  explicitly. A device MUST be paired with a one-time code before it can read anything; requests
  without a valid pairing MUST be refused, and the owner MUST be able to revoke any device at once.
  Paired devices MAY read the catalog and artwork and stream media read-only, and MAY change only
  the owner's viewing data (watch list, playlists, playback progress, watched marks, watch history). Nothing served to them
  MAY include local folder paths or source/drive names, and nothing is sent to third parties.
  Access from outside the local network is not allowed.
- **Owner's computers exception**: the owner MAY open the app from their own computers on the home
  network. Only the development server does this, and only when started for it (`pnpm dev:lan`);
  otherwise it stays off. It answers private home-network addresses only (never public ones), with the
  same app the owner gets on the Mac, editing included, and sends nothing to third parties. The
  owner's home network is trusted for this: anyone on it can use the app while it runs that way.
- **Home file-shares exception**: the owner MAY have the Mac app publish a read-only snapshot of the
  catalog (database copy, artwork, song previews) to a shared folder on the home network (for example
  on the owner's NAS), and the owner's TV devices MAY sync that snapshot, keep it as a local read-only
  copy and read media directly from the owner's own file shares on the home network over SMB (the NAS,
  or a folder a computer of the owner's shares, such as a drive attached to the Mac). Because nothing
  leaves the home network, the snapshot and the TV MAY reference media by share name and path; the
  snapshot MUST NOT contain API keys, pairing tokens, notes or folder paths on the Mac itself. TVs MAY
  write only the owner's viewing data (watch list, playlists, playback progress, watched marks, watch history), as per-device
  files in the sync folder, which the Mac app merges, plus a copy of their own settings without any
  password (`tv-settings.json`: servers, users, shares, catalog folder), so a reinstalled or new TV can
  restore them and ask only for passwords. File-share logins stay on the owner's devices
  and are never committed or exported. Nothing is sent to third parties, and access from outside the
  home network is not allowed. The Mac app remains the only place the catalog is edited and its
  source of truth; catalog changes are never read back from the shared copy. A TV MAY also work
  without the shared snapshot: it MAY build a local read-only index from the owner's shared folders
  and the Kodi-style sidecars in them (`.nfo`, posters, chapter files), and MUST NOT write to those
  folders.
- **TV system features**: a TV MAY place the owner's paused concerts (title, artist, artwork, position)
  in its own system home-screen row (for example Google TV's Continue watching), which the owner can
  switch off in the TV app, and MAY use the TV's system speech recogniser for search, only after the
  owner presses the microphone button; no catalog data is passed to the recogniser. Watch history, like
  all viewing data, is exported in backups and never published or sent to third parties.
- **TV online lookups**: a TV that builds its own index of the owner's shared folders MAY look up
  missing posters, backgrounds, band photos and band information online. Lookups MUST be off by
  default and turned on only by the user in that TV's settings; while they are off the TV MUST make no
  internet requests at all. Lookups send only artist, title and year (and service ids found earlier),
  never file paths, share names or viewing data. Local `.nfo` details and artwork win over online
  results. API keys entered on a TV stay on that TV, are never shown in full (except while the user types
  them), and are never exported, written to the sync folder or published. The TV app MAY have TMDb and
  fanart.tv keys built in for these lookups: they are kept out of the repository (`tv/local.properties`), are
  as public as the APK that carries them, and a key typed on a TV replaces them. The services' required
  credits show in the TV's settings.
- **App updates**: the TV app MAY ask the project's public GitHub releases for a newer version of itself,
  but only when the user presses "Check for updates" in its settings (no background or scheduled checks).
  The request carries no user, library or viewing data. A newer release is downloaded only on the user's
  press, checked against its published SHA-256, and installed through Android's installer with the user's
  confirmation; Android refuses any APK not signed with the app's key. Updates install in place and keep
  the TV's data. With the button never pressed, this exception adds no internet requests.
- **Google Drive backup**: the owner MAY connect their own Google account in the Mac app's Settings →
  Backup and save the backup export to a visible "Concertio" folder in their own Google Drive, using
  only the `drive.file` permission (files the app created). It MUST be off by default and run only
  when the owner starts it or on a schedule the owner turned on. It sends only the backup export, with
  the same content rules as a local backup (API keys, pairing tokens, file-share logins and the Google
  token are never included), and to no other service. The owner MAY restore from a Drive backup. The
  Google sign-in token is stored like API keys: on the Mac only, never exported or published, and
  removed when the owner disconnects. The live catalog never lives in or syncs with the cloud.

Rationale: the catalog reflects a personal collection. Keeping it private is the product's
baseline promise, not an add-on feature.

### II. Offline-First

- Every core feature (browse, search, sort, filter, view and edit notes) MUST work with no
  network connection.
- The app MUST NOT load fonts, scripts, styles or images from a CDN at runtime. All assets
  are bundled or self-hosted.
- Online-only features MAY exist only if they are optional (Principle I). Their failure MUST
  degrade gracefully and never block a core feature.
- Paired devices (Principle I) need only the local network, never an internet connection. Using
  the shared snapshot, a TV needs only the home network and the file shares holding what it plays.

Rationale: the media lives on local disk, so the catalog should be at least as available as
the files it describes.

### III. Simplicity / YAGNI

- Build the smallest thing that solves the current, stated need. Do not build for
  hypothetical future users, scale or features.
- Every new dependency, service, abstraction layer or background process MUST be justified
  in the plan's Complexity Tracking section. "We might need it later" does not count as a
  justification.
- Prefer platform and framework built-ins over libraries, and one process over several.
  There is no separate backend service unless a plan proves that Next.js alone cannot do it.
- The Android TV client (spec 002) is the one justified second codebase: playing the library on
  a TV needs a native player. It MUST stay a thin client of the Mac's catalog, or, on a TV without
  one, of its own read-only index of the owner's shares (Principle I); full editing stays in the Mac
  app. Any further client MUST be justified the same way.

Rationale: this is a personal tool maintained by one person. Every moving part is a long-term
maintenance cost with no team to share it.

### IV. Media Files Are Never Modified

- The app MUST NOT modify, rename, move or delete the owner's media files (audio, video), nor any
  file it did not create itself.
- The app MAY add **sidecar files** next to media — metadata (`.nfo`) and artwork (`poster.jpg`,
  `fanart.jpg`, `clearlogo.png` and their `<name>-poster.jpg` forms), following the Kodi/Jellyfin
  conventions — ONLY when the owner turns this on for a source or explicitly asks ("Save to folder").
  It MUST NOT overwrite a sidecar it did not create, and MUST record which sidecars it wrote.
- **Convert to MKV exception**: the owner's Concertio Studio app (started from Settings → Chapters)
  MAY write a new MKV beside a video when the owner asks for it, for that one video. Every stream is
  copied as it is (no re-encoding), and the new file is kept under a hidden name until it has been
  checked packet by packet against the original. The original MAY then be moved to the macOS Trash,
  never deleted, and ONLY after the owner has seen the check and confirmed. Nothing is converted or
  moved automatically or in bulk.
- Without that opt-in, media folders are read-only. Existing sidecars (from Kodi, Jellyfin, other
  tools or the owner) are always read and respected.
- Notes, tags and other owner edits MUST live in the app's own data store; sidecars are a portable
  copy, never the only copy.
- The catalog MUST stay recoverable: the owner MUST be able to export all catalog data in an
  open, human-readable format (for example JSON) and rebuild the catalog from that export.

Rationale: the downloaded concerts are the irreplaceable asset and are never touched. Sidecars in
the widely used Kodi/Jellyfin format make the collection self-describing and portable to other
players, but only with the owner's explicit consent.

### V. Finding Is the Core Feature

- Search, sort and filter are the product. Their correctness and speed take priority over
  new features.
- Search, sort and filter results MUST appear without a perceptible delay (target under
  200 ms) for a catalog of at least 10,000 concerts on the owner's machine.
- The current search, sort and filter state MUST be reflected in the URL so a view can be
  bookmarked and restored.

Rationale: a catalog is only as useful as how quickly the owner can find a show in it.

## Technology Constraints

- **Framework**: Next.js (App Router) with TypeScript in strict mode.
- **Styling**: SCSS modules, following the owner's frontend rules (`frontend-rules` skill).
- **Runtime**: the app runs on the owner's machine (for example `next start` on localhost). When
  the owner turns on paired-device access (Principle I), it also listens on the local network,
  answering paired devices only (and, in development started with `pnpm dev:lan`, the owner's
  computers on the home network), and MAY publish the shared snapshot (Principle I). A TV MAY run
  while the Mac app is off, from that snapshot and the home file shares. The only hosted form is the owner-published, password-protected,
  read-only static snapshot (Principle I); the hosted copy never syncs, edits or contacts external
  services, apart from sending friend pick lists to its own host's form handling (Principle I).
- **Clients**: a native Android TV client lives in this repository under `tv/` and is installed
  directly on the owner's devices (no app store). It keeps no catalog copy of its own, except the
  read-only shared snapshot or a read-only index of the owner's shared folders (Principle I); the Mac's local catalog stays the only source of truth. Its signing key, device credentials and any API
  keys entered on it are never committed or exported.
- **Owner viewing data** (watch list, playlists, playback progress, watched marks, watch history) MAY change while the app
  runs in production mode; it lives in the local store and is included in the export
  (Principle IV), but never in the published snapshot.
- **Storage**: a local, embedded, file-based store (for example SQLite) on the Mac, and on a TV its
  own local store for the snapshot copy or its index. Using a hosted database or cloud storage for the
  live catalog violates Principles I and II. The only cloud copy allowed is the owner's Google Drive
  backup (Principle I). Shared folders on the home network and Drive hold copies only (the snapshot,
  backups), never the live database: SQLite is not opened over a network share or from the cloud.
- **Dependencies**: no dependency may phone home or require a network connection at runtime.
- **External metadata services** (TMDb, MusicBrainz/Cover Art Archive, TheAudioDB, fanart.tv,
  Wikipedia) may be used only under Principle I: opt-in, owner-triggered, minimal queries (artist,
  title, year), from the Mac app or, with TV online lookups turned on, from a TV.
- **Google Drive** is used only for the owner's backup (Principle I), through its official API with
  the `drive.file` permission.

## Development Workflow

- **Specs first**: features go through Spec Kit (`/speckit-specify` → `/speckit-plan` →
  `/speckit-tasks` → `/speckit-implement`). Every plan's Constitution Check MUST list each
  principle and pass it, or record a justified exception in Complexity Tracking.
- **Testing is pragmatic**: automated tests are optional and not a merge gate. Each feature
  MUST be checked manually in the running app before it counts as done. Code that could
  damage data (indexing, import/export, the store's schema migrations) SHOULD have automated
  tests, because losing data breaks Principle IV.
- **Quality gates**: `tsc` with no errors and a clean lint run are required before a change
  is done.

## Governance

- This constitution overrides any other practice or guidance in the project. When a spec,
  plan or task conflicts with it, the constitution wins until it is amended.
- **Amendments**: edit this file with `/speckit-constitution`, update the Sync Impact Report,
  and bump the version. Amendments take effect once committed.
- **Versioning** (semantic):
  - MAJOR: a principle is removed or redefined in a way that conflicts with the old version.
  - MINOR: a principle or section is added, or guidance is materially expanded.
  - PATCH: clarifications and wording fixes with no change in meaning.
- **Compliance**: `/speckit-plan` runs the Constitution Check before research and again after
  design, and `/speckit-analyze` flags violations. Exceptions MUST be written down with a
  justification and never introduced silently.

**Version**: 3.13.0 | **Ratified**: 2026-11-29 | **Last Amended**: 2026-12-31
