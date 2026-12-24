# Releasing: integ, staging, production

Framecast has no servers, so its "environments" are **release channels**: where a build is tested,
and who gets it. The same three steps big teams use, at small scale.

```mermaid
flowchart LR
  DEV["Dev<br/>your PC, npm start"] -- "pull request" --> INTEG
  INTEG["Integ<br/>GitHub Checks on every change<br/>(lint, tests, build)"] -- "tag v1.2.0-beta.1" --> STAGE
  STAGE["Staging = Beta<br/>pre-release for testers<br/>headset checklist"] -- "tag v1.2.0<br/>(same commit)" --> PROD
  PROD["Production<br/>latest release<br/>+ Chrome Web Store"]
```

| Channel | Who uses it | Where it comes from | What makes it move on |
|---|---|---|---|
| **Dev** | You, while changing code | `npm start` in your copy; extension loaded unpacked | `npm test` and `npm run lint` pass; a pull request |
| **Alpha** | The owner, and anyone who wants the newest changes first | Tag `v1.2.0-alpha.1` → GitHub **pre-release** with only the Alpha app | It works in the headset: the same code becomes the next Beta |
| **Integ** | Reviewers | GitHub **Checks** (`.github/workflows/ci.yml`) on every pull request and push to `main`; ZIPs under the run's Artifacts | All checks green, pull request merged into `main` |
| **Staging (Beta)** | You and a few testers | Tag `v1.2.0-beta.1` → GitHub **pre-release** (`.github/workflows/release.yml`) | The [headset checklist](HEADSET-CHECKLIST.md) passes on the Beta |
| **Production** | Everyone | Tag `v1.2.0` on the **same commit** → the **latest** GitHub release | — |

## The rules

1. **`main` is always releasable.** Work happens on short branches merged by pull request, after the checks pass.
2. **Build once, promote the same files.** The beta tag builds the Beta *and* the normal app's files from one
   commit. Promoting publishes those very files: nothing is rebuilt between staging and production, so what
   testers tried is what everyone gets.
3. **Versions follow [semver](https://semver.org):** `MAJOR.MINOR.PATCH`. Fixes raise PATCH (1.2.1), new
   features MINOR (1.3.0), changes that break something people rely on MAJOR (2.0.0). Betas add `-beta.N`.
   The version lives in `package.json`; the tags must match it.
4. **A Beta is polished, and rare.** Everyday builds are integ: try them from the Checks run's Artifacts or a
   build on your PC, never as a Beta. Tag a Beta only when the owner says a set of changes is ready for
   testers: it may still have a few known bugs, but nothing half-done. Expect one to three Betas a version
   (`v1.2.0-beta.1`, then `beta.2` only for fixes found in testing), and the number starts again at 1 for
   each new version. (Until 1.1.0 a Beta was tagged for almost every change: 43 of them.)

5. **One Alpha, one Beta.** Every change goes into the Alpha first. When it works in the headset, that same code
   becomes the next Beta. There is one copy of each on the owner's PC, and one of each on the website.

## The Beta next to the normal app

Testers keep their normal app and add the Beta. Each build has a `channel.json` (written by the build) and
`app/channel.js` gives each channel its own:

| | Normal app | Beta |
|---|---|---|
| Name (shortcuts, Installed apps) | Framecast | Framecast Beta |
| Settings and browser data | `%LOCALAPPDATA%\Framecast` | `%LOCALAPPDATA%\Framecast-Beta` |
| Port the extension uses | 47810 | 47811 |
| Extension helper | `com.framecast.launcher` | `com.framecast.launcher.beta` |
| Link type | `framecast://` | `framecast-beta://` |
| Extension | Framecast – VR Video Player | Framecast (Beta), its own ID |
| Home page | | orange **BETA** mark |

The Alpha has its own set in the same way (`Framecast-Alpha`, port 47812, purple button). Its extension also uses
its own names inside pages (`scripts/alpha.js`), so the Alpha and Beta buttons can both be on in one Chrome. It
offers newer Alphas only, and sends no usage counts.

Uninstalling one leaves the other alone. A copy run from source (no `channel.json`) is the normal app.

## Making a release, step by step

**Staging**

1. Make sure `main` has everything and its **Checks** are green.
2. Set the version in `package.json` (e.g. `1.2.0`), and the extension's in `extension/manifest.json` if it
   changed. Merge that into `main`.
3. Tag the beta and push the tag:
   ```powershell
   git tag v1.2.0-beta.1
   ```
   ```powershell
   git push origin v1.2.0-beta.1
   ```
4. GitHub runs **Release**: checks, tests, builds, and a pre-release "Framecast Beta 1.2.0-beta.1"
   appears under Releases with four ZIPs: the Beta app and its store extension, and the normal app and its
   store extension, waiting.
5. Optional: upload `Framecast-Beta-extension-…-chrome-web-store.zip` to the "Framecast (Beta)"
   store item (private or unlisted), so testers get the Beta extension from the store.
5a. **After every build: the after-build check** (`.claude/skills/after-build/`). Claude reviews the
   code changed since the last tag (clean, readable, organised) and adds tests for anything the tests
   don't cover yet, then reports what it found.
6. Testers install the Beta and go through the [headset checklist](HEADSET-CHECKLIST.md). Found a problem?
   Fix it on `main` and tag `v1.2.0-beta.2` (a new commit needs a new beta).

**Website downloads.** After an Alpha or a Beta appears under Releases, put its version in the matching download link in
`site/index.html` (`#alpha`, `#beta`) and merge that to `main`. Not before: until the release is there, the link fails.

**Production**

7. When a beta passes, tag **that same commit** with the plain version and push:
   ```powershell
   git tag v1.2.0 v1.2.0-beta.2
   ```
   ```powershell
   git push origin v1.2.0
   ```
   GitHub publishes "Framecast 1.2.0" as the latest release, with the files from `v1.2.0-beta.2`.
   If the commit has no beta, the workflow stops: test first.
   After the first release, point the README's **Download** link at `../../releases/latest` (until then it opens
   the Releases page, where the newest one is a Beta).
8. Upload `Framecast-extension-…-chrome-web-store.zip` from the release to the public store item
   (see `store/LISTING.md`), if the extension changed.

## How people get the new version

The app's home page checks GitHub's releases (at most every 12 hours, `app/updates.js`) and shows
**⬆ Update available** with a Download link to the release page:

- the normal app is told about new **releases** only;
- the Beta is told about new **Betas** and releases.

People unzip the new version and start it; it takes over the shortcuts, the extension helper and the
links, and keeps their settings. Copies run from source (`dev`) and GitHub Checks builds (`integ`) don't
check. So a release reaches people only once it is published: publishing a beta tells the Beta testers.

## When something goes wrong

- **A bad release:** point people to the previous release (Releases → the older one → its ZIP), fix on
  `main`, and ship a new PATCH version through a beta. Don't move or reuse a tag that people may have.
- **The Chrome Web Store can't go back:** upload the previous good code with a *higher* version number.
- **The release workflow failed:** open **Actions → Release** to see which step. Delete the tag on GitHub
  if no release was created, fix, and push the tag again.

## Building by hand

```powershell
npm run build
```

```powershell
npm run build -- --channel beta --version 1.2.0-beta.1
```

Files land in `dist/`. Normally you don't need this: GitHub builds every release.

Each app ZIP starts from `Framecast.exe` (`Framecast Beta.exe` for the Beta): Node.js with
`app/starter.js` built in, our icon and version in its file details, and no console window
(`scripts/make-exe.js`). The build runs `--selftest` on it and stops if it fails. It is not code-signed,
so Windows SmartScreen may show "Windows protected your PC" the first time (More info → Run anyway).
Signing needs a certificate, which costs money every year: the owner's decision.
