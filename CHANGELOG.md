# Changelog

All notable changes to this starterkit.

**The version tracks Druxt, which is still pre-1.0** (`druxt` 0.24.0,
`druxt-site` 0.14.3). A starterkit numbered above the framework it
builds on would claim a stability neither has, so this stays on 0.x
until Druxt reaches 1.0.

While it does, the usual 0.x reading applies:

- **Minor** - anything that changes the setup you would follow, up to
  and including a Drupal major. Breaking changes are called out under
  their own heading; on 0.x the minor is where they live.
- **Patch** - fixes and dependency updates that leave the documented
  setup alone.

## Unreleased

### Changed

- Drupal 11.5: `drupal/core-recommended` 11.5.1, up from 11.4.14, with the
  config re-exported from 11.5. The site installs from the Minimal profile:
  11.5's Standard profile has an install hook, and Drupal refuses to install a
  profile with one from existing config. The main menu's Home link, which came
  from Standard, is now a menu link in `drupal/content`.
- Druxt 0.26: `druxt` `^0.26.0`, `druxt-site` `^0.16.0` and `druxt-auth`
  `^0.5.1`, with `axios` `^0.35.0`, the lowest version druxt accepts.
  In production the Nuxt server keeps the JSON:API index and menus for 60
  seconds, the page cache max-age now set in `drupal/config`. Druxt 0.26.0 has
  breaking changes, none in a part this starterkit uses out of the box. See
  the [release notes](https://github.com/druxt/druxt.js/releases/tag/druxt%400.26.0)
  before upgrading a site built from an earlier version.

### Bug fixes

- The Olivero wrapper renders the social region, so the RSS block shows
  again, and renders the page itself when DruxtSite has no block regions.

### Security

- JSON:API Resources 1.10.0 for SA-CONTRIB-2026-0417, a critical information
  disclosure, with Twig 3.32.1, composer/installers 2.4.0 and vlucas/phpdotenv
  5.8.1 for their own advisories.

## 0.3.0 (2026-08-21)

A full modernization: Drupal 11, a local backend that needs no Docker,
and a one-command install.

Breaking for anyone following the old setup, which on 0.x is what a
minor is for.

### Breaking changes

- Drupal 9 to **Drupal 11.4.14**, with druxt on 1.3, simple_oauth on 6.1
  and tome on 1.16, all D11-compatible releases.
- Provisioning installs with `drush site-install --existing-config`
  rather than `tome:install`. The committed config is the source of
  truth here, and a fresh install followed by a separate config import
  fails on a site UUID mismatch. A site built from the old template is
  unaffected; a fresh install follows the new path.
- The Gitpod configuration is gone, replaced by a dev container and CI.

### Features

- **One-command setup.** `npm install` on a fresh checkout provisions
  everything, which is what makes
  `npx giget@1 gh:druxt/quickstart-druxt-site-tome my-site --install`
  deliver a running backend and frontend rather than an empty package.
  The same pipeline is available as `npm run setup`.
- **Tome content and files** are imported during provisioning, so a
  fresh checkout has the committed content without a database dump.
- **Test coverage**: end-to-end tests that provision a real backend and
  drive the built frontend, a test of the documented `giget` install
  path, guard-rail tests for machines without PHP, and container
  environment tests for DDEV, Lando and the dev container.
- **A Docker-free local backend** in `drupal/.devtools/`: Composer
  install, a site install, the OAuth consumer, and a PHP built-in
  server, driven by `assemble`, `provision`, `start`, `stop` and `info`.
  PHP and Composer are the only requirements.
- **A fixed OAuth client ID.** The consumer is created as `druxt_app`
  instead of with a generated UUID, so `.env`, the DDEV and Lando paths
  and a backend installed again all agree on one ID. An
  `OAUTH_CLIENT_ID` you have already set still wins. Tome exports the
  consumer to `drupal/content` as it is saved, so provisioning updates an
  existing consumer rather than creating a second one.
- **Dev container** support for VS Code, Codespaces and DevPod, which
  sets the site up on create.
- **[Lando](https://lando.dev) as a backend option** alongside DDEV, with
  `lando drupal-install` and `lando druxt-add-consumer` running the same
  scripts the DDEV commands do.
- **Lifecycle commands** through npm, `make` and `mise`, including
  `npm run drush -- <command>` proxied to whichever backend is
  configured, and `npm run xdebug` to restart the backend with step
  debugging.
- **Windows guidance**: the local backend cannot run there, so setup says
  so immediately and names the routes that do work, instead of failing
  part way through key generation.
- **A lint suite** - ESLint, Prettier, cspell, markdownlint, knip,
  commitlint and Vale - so the starterkit holds itself to the practices
  it demonstrates.

### Bug fixes

- Signed-in users can approve the login consent screen and still read
  Druxt resources. The authenticated role now has `grant simple_oauth codes`
  and `access druxt resources`; without them Simple OAuth refused the
  consent form for every account, and a signed-in user lost the access the
  anonymous role grants.
- Logging in no longer breaks the next `npm run setup`. Tome wrote each
  login's OAuth tokens to `drupal/content/`, and the next import failed
  on them, since they point at a consumer that provisioning recreates.
  A patch to Tome adds a `tome_sync_excluded_entity_types` setting,
  `settings.php` excludes `oauth2_token`, and provisioning removes any
  tokens already there.
- A failed drush step in provisioning prints drush's own output, not
  only the command that failed.
- Requests from the browser now carry the login. JSON:API was not
  proxied through Nuxt, so the client was handed the backend's absolute
  URL and its requests went cross-origin, carrying none of the app's own
  headers - including the bearer token druxt-auth sets after a
  successful login. Every request stayed anonymous. The server-rendered
  menu still shows "Log in" after a login
  ([#68](https://github.com/druxt/quickstart-druxt-site-tome/issues/68)).
- Druxt modules moved from `buildModules` to `modules`. `buildModules`
  are not loaded by `nuxt start`, so the proxy and authentication
  registrations vanished in production while the dev server looked fine.
- The dev server moves to the next free port between 3000 and 3009 when
  3000 is taken, and prints which one it took. Nuxt's own fallback picks a
  random port, which silently breaks the OAuth callback; every port in
  that range has a callback registered, so any of them is safe. A `PORT`
  you name is still yours - a busy one fails, rather than moving
  somewhere you did not ask for.
- The dev server refuses a port with no registered OAuth callback. A
  `PORT` outside 3000-3009 that `OAUTH_CALLBACK` does not name started
  fine and then failed only at login, since the browser builds its
  callback from the port it is on. Backends this repo did not provision
  are left alone: their consumers were registered out of sight.
- The OAuth consumer is created with the fields Simple OAuth 6 actually
  reads. It looks consumers up by `client_id` rather than uuid, and
  requires `grant_types`, but enforces both only through the entity
  form - so a programmatic save produced a consumer that could not
  authenticate, and login failed with `invalid_client`. The consumer is
  now validated before saving, and an OAuth2 scope ships in
  `drupal/config` and is set as its default, because Simple OAuth 6 ships
  none and rejects every authorization request until one exists. As
  configuration it arrives with the site install and survives a config
  import, which a scope created at runtime would not.
- `npm run dev` no longer fails on a missing export before it does
  anything. The guard it reaches for was never added to `lib.mjs`, so
  the error a reader saw was about a module rather than about their
  setup.
- Tome's subprocess commands are patched to build an argv array rather
  than a joined string.
- Setup runs one at a time. A dev container attaches while its
  post-create setup is still installing, and a second setup started from
  that terminal corrupted `vendor/` and `node_modules/`.
- `composer install` retries: a transient registry error no longer ends
  a first run.
- The dev container no longer leaves Xdebug active, which made every
  `php` and `composer` call wait for a debugger.
- The patch descriptions no longer link to a merge request that resolves
  only on a private network. `npm run lint:private` fails the build on
  any tracked file that references one.
- The install command is pinned to `giget@1`. giget 2 and newer call
  `fetch`, which needs Node 18, while the site pins Node 16, so the
  headline command failed on the exact version the README tells you to
  use, with only `fetch is not defined` to explain itself. It looked
  fine on any machine that had run giget before, because giget serves
  repeat fetches from its cache, so the failure hit new users rather
  than maintainers. giget 1 bundles a fetch polyfill, so one Node
  version now covers both the download and the site.
- The committed lock installs on PHP 8.3, the version the setup
  preflight accepts. `drupal/core-dev` pulled in `doctrine/instantiator`
  2.1.0, which requires PHP 8.4, so an 8.3 machine passed the preflight
  and then failed in Composer. core-dev is gone - nothing here runs
  phpunit, and it was 86 of the 201 locked packages - and
  `config.platform.php` now pins resolution to 8.3, so a later update
  cannot reintroduce the mismatch. The consumer-install CI job runs on
  8.3 so a pass means the documented minimum genuinely works.
- `npm install` stays green when the PHP on `PATH` is too old. The setup
  preflight rejects it with `process.exit`, which skips the catch that
  keeps installs passing, so a machine with PHP 8.2 failed `npm install`
  outright instead of getting the frontend-only fallback the missing-PHP
  case gets. postinstall now screens the version itself and steps aside
  with the version it found; `npm run setup` still fails loudly.

### Dependencies

- Drupal core 11.4.14 and Simple OAuth 6.1.5, the latest patch releases
  within the existing constraints. Simple OAuth 6.1.4 and later carry the
  fix for SA-CONTRIB-2026-296, a critical access bypass, and add an
  `Administer consumer access settings` permission, which saving a consumer
  with automatic authorization now needs. Grant it only to trusted roles.
  See the [advisory](https://www.drupal.org/sa-contrib-2026-296).
- `drupal/druxt` `^1.3.1` and `drupal/decoupled_router` `^2.0`, locked at
  1.3.1 and 2.0.7. decoupled_router 2.0.7 gave
  `RouterPathTranslatorSubscriber::onPathTranslation()` a `: void` return
  type, and druxt 1.2.1 declared its three subscribers without one, so
  the container failed to rebuild: `drush cr` aborted, Drupal kept
  serving from the old container, and druxt's subscribers were silently
  absent. druxt 1.2.2 carried the fix
  ([#3618675](https://www.drupal.org/i/3618675)), so the hold below
  2.0.7 is gone. `^1.3.1` requires the release that also makes the exposed
  JSON:API resource list configurable at `/admin/config/services/druxt`
  behind an `administer druxt` permission
  ([#3309969](https://www.drupal.org/i/3309969)) and sets the CORS
  `allowedMethods` default, so cross-origin requests from a browser succeed.
  The floor is 1.3.1 rather than 1.3.0 because 1.3.0 fails with a fatal error when it is
  enabled on a site that already runs JSON:API.
- The local `ViewsPathTranslatorSubscriber` patch is dropped: both fixes
  it carried shipped in druxt 1.2.2
  ([#3558380](https://www.drupal.org/i/3558380),
  [#3618677](https://www.drupal.org/i/3618677)).
- Dependabot no longer files version updates. Renovate covers the same
  ecosystems and carries the auto-merge policy, so every bump was
  arriving twice. Dependabot security alerts are unaffected.

### Known limitations

- Nuxt 2 and Node 16 are both end of life. This starterkit is pinned to
  them because Druxt targets Nuxt 2; the Nuxt 3 story is separate work.
- `drupal/content/` carries users and shortcuts but no nodes, so a fresh
  checkout has nothing editorial to demonstrate Tome's export round-trip
  against.

## 0.2.0 (2022-09-29)

### Features

- Added a workflow to pull changes from the upstream quickstart.
- Added GitHub Actions, and `cweagans/composer-patches` for patched
  dependencies.

### Bug fixes

- Fixed the `drupal-install` command and the DDEV MTU problem on some
  networks.
- Pinned dependencies so builds stopped drifting.

## 0.1.0 (2022-02-08)

The first version of the starterkit: a Drupal 9 and Nuxt 2
mono-repo with Tome content sync, DDEV and Gitpod for local
development.
