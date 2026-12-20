Local development without Docker. Just PHP, Composer, and SQLite, plus Node for
`make reset`, which shares the root scripts' setup lock.

Use this as an alternative to DDEV, not a replacement. Pick whichever fits your workflow.

Unlike quickstart's own `.devtools/`, this repo has real committed config and
content (exported via Tome). `provision` installs straight from it, instead
of a fresh `site:install`.

## Scripts

| Script | What it does |
| --- | --- |
| `assemble` | Install Composer dependencies. |
| `provision` | Install Drupal from committed config (`site-install --existing-config`). Import Tome content and files. Generate OAuth keys. Create a Consumer. |
| `start` | Start the PHP dev server. Write `BASE_URL` and `OAUTH_CLIENT_ID` to `../.env`. |
| `stop` | Stop the dev server. |
| `info` | Show the current environment: PHP, Drupal, Composer, and Drush versions, webserver, database. |
| `seed-test-content` | Create one published Article node. Used by the Cypress e2e suite (`nuxt/cypress/e2e/content.cy.js`), not part of `provision` - the committed Tome content is meant to be installed as-is. |
| `helpers.php` | Shared functions the scripts above use. |
| `etc/php.ini` | Raises `memory_limit`. Drupal installs need more than PHP's 128M default. |

## Quick start

```bash
cd drupal
.devtools/assemble
.devtools/provision
.devtools/start
```

Then start the Nuxt frontend:

```bash
cd ../nuxt
npm install
npm run dev
```

Or with `make` (see the `Makefile` in this directory's parent):

```bash
make build   # assemble + provision + start
make stop
make reset   # wipe the database and stop the server
```

## Why `--existing-config`, not `tome:install`

`tome:install` runs a fresh `site-install` and *then* imports config as a
separate step. That fails here: the fresh install already generates its own
random site UUID before the import ever runs, and Drupal refuses to import
config whose `system.site` UUID doesn't match the target site
("Site UUID in source storage does not match the target storage").

`drush site-install --existing-config` installs directly from the config
directory in one step, adopting its site UUID instead of generating a new
one first. `tome:import` then only needs to bring in content and files -
config is already in place.

## Both database drivers in the config

The committed config enables both `mysql` (DDEV, Lando) and `sqlite`
(this backend) in `config/core.extension.yml`. Drupal won't uninstall the
module providing its own active database driver, so one config serves
both. `provision` writes the SQLite connection to the gitignored
`web/sites/default/settings.local.php`, which `settings.php` includes, and
keeps the OAuth Consumer out of the Tome export: a provisioned checkout
has no tracked changes.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEBSERVER_HOST` | `127.0.0.1` | PHP server bind host |
| `WEBSERVER_PORT` | auto-discovered (8888+) | PHP server port |
| `DB_FILE` | `drupal/.data/site.sqlite` | SQLite database path. A relative path resolves from `drupal/`. |
| `OAUTH_CALLBACK` | `http://localhost:3000/callback` | OAuth Consumer redirect URL |
| `XDEBUG` | unset | Set to any value to enable Xdebug |
| `WEBSERVER_WAIT_TIMEOUT` | `20` | Seconds `start` waits for the port to open |
| `WEBSERVER_SERVE_TIMEOUT` | `180` | Seconds `start` keeps retrying until the site answers |
