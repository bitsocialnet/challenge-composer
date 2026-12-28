<h1 align="center">
  <a href="https://bitsocialnet.github.io/challenge-composer/">
    <picture>
      <source media="(prefers-reduced-motion: no-preference)" srcset="docs/readme/composer.svg#adjust">
      <img src="docs/readme/composer.svg" alt="challenge-composer" width="410">
    </picture>
  </a>
</h1>

<p align="center">Choose who gets a CAPTCHA, who can skip it and which posts need moderator approval.</p>

<p align="center">
  <strong><a href="https://bitsocialnet.github.io/challenge-composer/">Open the editor</a></strong> ·
  <a href="#getting-started">Build for offline use</a> ·
  <a href="#what-it-edits">Settings format</a> ·
  <a href="#security-notes">Sharing safely</a>
</p>

[![The form and live JSON show a six-character CAPTCHA with exemptions for moderators, admins and owners.](docs/readme/captcha.png)](https://bitsocialnet.github.io/challenge-composer/)

**Try it with a preset.** Start with a fresh draft or **Download** your current settings first. Loading a preset replaces the draft.

1. Choose **Load preset → Captcha only**, then **Known → captcha-canvas** to select the package shown above.
2. Change `characters` from `6` to `8` and watch the JSON update. You can also edit the JSON directly.
3. **Download** saves your PKC community’s `settings.challenges` array as `challenges.jsonc`.

The editor runs entirely in your browser. The build packs the app, presets and styles into a single `dist/index.html` that opens from `file://` and makes no HTTP requests. Anyone with a **Share URL** can read the full settings it contains.

## Requirements

- Node **22+**
- npm 10+

## Getting started

```sh
npm ci             # install pinned exact versions
npm run build      # type-check + emit dist/index.html (everything inlined)
xdg-open dist/index.html   # or just double-click it
```

Supporting scripts: `npm test` (Vitest + happy-dom), `npm run typecheck`, `npm run preview` (serves `dist/` locally for a smoke test).

The current `package.json` version is injected into the bundle via Vite's `define` as `__APP_VERSION__` and rendered next to the header title, so whoever opens `dist/index.html` can see which release it came from.

## Release flow

Versioning is automated. Conventional commits (`feat:`, `fix:`, `perf:`, `build:`, `revert:`) on `master` trigger a release:

1. The **CI** workflow (`.github/workflows/ci.yml`) runs typecheck, tests, and build on every push/PR.
2. The **Release and deploy** workflow (`.github/workflows/deploy.yml`) runs on successful CI completion on `master`: it invokes `release-it` (config in `config/.release-it.json`) which bumps the version, updates `CHANGELOG.md`, commits `chore(release): X.Y.Z [skip ci]`, tags `vX.Y.Z`, and cuts a GitHub release. It then rebuilds `dist/index.html` with the new version embedded and publishes it to GitHub Pages.

The repo ships a commit-msg hook (`.githooks/commit-msg`, installed by `scripts/install-git-hooks.mjs`) that runs `commitlint` on the message so non-conventional commits are caught before they reach master. `git cz` via `commitizen` is wired up as an interactive alternative.

State (drafts, share links) lives in `localStorage` of whichever origin you open it from.

## What it edits

A JSON array of `CommunityChallengeSetting`, the same shape pkc-js accepts in `community.settings.challenges`. Each entry:

```jsonc
{
  "name": "text-math",                // pkc-js built-in challenge identifier, OR
  "path": "./my-challenge.js",        // path to a custom challenge module (one of the two)
  "description": "Solve to post.",
  "pendingApproval": true,            // mods must approve after the user solves
  "options": {                        // all values must be strings
    "difficulty": "2"
  },
  "exclude": [                        // any matching group lets the author bypass
    { "roles": ["moderator", "admin", "owner"] },
    { "postCount": 10, "firstCommentTimestamp": 604800, "rateLimit": 3, "rateLimitChallengeSuccess": true },
    { "publicationType": { "reply": true } }
  ]
}
```

### Challenges shipped with pkc-js

A built-in challenge resolves by `name` without an install step on the community node. At build time, [`challengeMetadataPlugin`](vite.config.ts) reads the built-in challenges from pkc-js and the [external packages](src/lib/externalChallengePackages.ts). The editor uses this [catalog](src/lib/knownChallenges.ts) for the **Known** menu and option hints.

Community operators install external challenges separately. For the example above, **Export CLI** includes `bitsocial challenge install @bitsocial/captcha-canvas-challenge`. The bundled preset uses the older name `captcha-canvas-v3`, which is why the example selects the package from **Known** before exporting.

### Validation

`CommunityChallengeSettingSchema` is imported directly from `@pkcprotocol/pkc-js` at runtime (via a Vite alias around its internal subpath) — no local mirror, so the schema cannot drift from upstream. See `src/pkc-schema.ts` and the `@pkc/*` aliases in `vite.config.ts`.

## Features

- **Seedit-style editor**: add/remove/reorder challenges, edit name/path/options/description/pendingApproval, manage exclude rules (roles, post/reply counts, account age, rate limit, publication type, author public keys and names).
- **Presets dropdown**: ships with `5chan board defaults`, `captcha only`, and `empty`.
- **Add @bitsocialbot** in the presets menu lets replies from the verified name `bitsocialbot.bso` bypass each current challenge. Run it again after adding challenges. **Remove @bitsocialbot** removes that exemption, preserving other names, non-reply permissions and conditions such as a minimum score. A shared, unrestricted rule is split so the bot keeps access for other publication types.
- **Bypass groups.** Author and publication filters must match together. Passing all the challenges selected in a group is an independent way to bypass. Removing a prerequisite removes that alternative and keeps any independent conditions. An empty row is only a draft until you enter a value.
- **Paste JSONC** dialog, **file upload** (`.json` / `.jsonc`), and **download** as `challenges.jsonc`.
- **Export CLI**: emits a `bitsocial challenge install …` + `bitsocial community edit …` shell script tailored to the current settings, flagging unknown challenge names with a TODO for the operator.
- **Live JSON preview** with inline zod validation errors.
- **LocalStorage draft** auto-saves every change.
- **Share URL**: compresses the current settings into a URL fragment (`#s=…`). Browsers never send fragments to servers, so the blob stays client-side — but anyone holding the URL can decode it verbatim. A warning dialog makes this explicit before you copy.

## Security notes

- The Share URL contains your full settings in lz-string-compressed but not encrypted form. Treat it like pasting the raw JSONC into a public place.
- The `?raw` preset imports are bundled at build time. The runtime bundle performs no `fetch()` calls to third-party hosts.

## Architecture

This TypeScript app uses ES modules and Vitest. The interface draws on Seedit’s community settings. `vite-plugin-singlefile` inlines the JavaScript and CSS into the HTML file.

```
src/
├── pkc-schema.ts                     # re-exports CommunityChallengeSettingSchema via vite alias
├── types/challenges.ts               # type-only re-exports from @pkcprotocol/pkc-js
├── state/                            # useReducer store + localStorage/hash hydration
├── lib/                              # jsonc, share (lz-string), cliExport, known-challenges catalog
├── presets/                          # bundled .jsonc presets + registry
└── components/                       # Header, ChallengesEditor, ChallengeCard, ChallengeRow,
                                      # OptionsEditor, ExcludeRulesEditor, JsonPreview,
                                      # ImportDialog, ShareDialog, ExportCliDialog
```

## TODO

- **Scenario simulator.** For each challenge in the current settings, simulate which publications and author profiles would be challenged vs. excluded, across a library of mock authors (brand-new account, moderator, high-karma user, rate-limited user, wallet holder, banned author address, …). Should exercise every branch of `ChallengeExcludeSchema` — roles / postCount / replyCount / postScore / replyScore / firstCommentTimestamp / rateLimit / rateLimitChallengeSuccess / publicationType / publicKeys / names / community / challenges.
- Inline zod validation errors attached to the specific offending field (currently shown in the JSON preview panel only).
- Drag-and-drop reordering for challenges (the reducer has `MOVE_CHALLENGE` and Move up/down buttons; drag handles are not yet wired up).
