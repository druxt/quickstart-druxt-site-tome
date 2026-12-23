/**
 * The PHP devtools helpers, run through the PHP CLI. Skipped where there is
 * no PHP on PATH, as on the Node 22 lint jobs.
 */

import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HELPERS = path.join(REPO, 'drupal', '.devtools', 'helpers.php')
const hasPhp = spawnSync('php', ['-v']).status === 0

/** A PHP single-quoted string literal: nothing in it is interpolated. */
const phpString = (value) => `'${value.replace(/[\\']/g, '\\$&')}'`

/** Evaluate PHP with the helpers loaded, from `cwd`, and return its output. */
function php(code, { cwd, env = {} }) {
  const result = spawnSync('php', ['-r', `require ${phpString(HELPERS)}; ${code}`], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, DB_FILE: '', ...env },
  })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  return result.stdout
}

describe('the database file the devtools use', { skip: !hasPhp && 'no PHP on PATH' }, () => {
  const drupal = () => {
    // A stand-in for drupal/: .devtools run from there, and .env is above it.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-db-file-'))
    fs.mkdirSync(path.join(root, 'drupal'))
    return { root, dir: path.join(root, 'drupal') }
  }
  const dbFile = 'echo \\QuickstartTomeDevTools\\resolve_db_file();'

  it('resolves a relative DB_FILE against drupal/, where the install runs', () => {
    // The server runs from web/, so a relative path left as it is would make
    // it open a different, empty database.
    const { root, dir } = drupal()
    fs.writeFileSync(path.join(root, '.env'), 'DB_FILE=site.sqlite\n')
    assert.equal(php(dbFile, { cwd: dir }), path.join(fs.realpathSync(dir), 'site.sqlite'))
  })

  it('keeps an absolute DB_FILE as it is', () => {
    const { dir } = drupal()
    assert.equal(php(dbFile, { cwd: dir, env: { DB_FILE: '/srv/db.sqlite' } }), '/srv/db.sqlite')
  })

  it('defaults to .data/site.sqlite inside drupal/', () => {
    const { dir } = drupal()
    assert.equal(php(dbFile, { cwd: dir }), path.join(fs.realpathSync(dir), '.data', 'site.sqlite'))
  })
})

describe('the server start accepts', { skip: !hasPhp && 'no PHP on PATH' }, () => {
  const ours = 'echo \\QuickstartTomeDevTools\\launched_server_is_ours() ? "yes" : "no";'
  const checkout = (pid) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-start-'))
    fs.mkdirSync(path.join(dir, 'web'))
    fs.mkdirSync(path.join(dir, '.data'))
    if (pid !== undefined) fs.writeFileSync(path.join(dir, '.data', 'php-server.pid'), `${pid}\n`)
    return dir
  }

  it('no server when the pidfile is missing', () => {
    assert.equal(php(ours, { cwd: checkout() }), 'no')
  })

  it('no server when the pidfile names a process that is not its php -S', () => {
    // As when php -S failed to bind and another service answers the port.
    assert.equal(php(ours, { cwd: checkout(process.pid) }), 'no')
  })

  it('its own php -S, serving its web/ directory', async () => {
    const dir = checkout()
    const server = spawn('php', ['-S', '127.0.0.1:0', '-t', '.'], {
      cwd: path.join(dir, 'web'),
      stdio: 'ignore',
    })
    try {
      fs.writeFileSync(path.join(dir, '.data', 'php-server.pid'), `${server.pid}\n`)
      await new Promise((resolve) => setTimeout(resolve, 300))
      assert.equal(php(ours, { cwd: dir }), 'yes')
    } finally {
      server.kill()
    }
  })
})

describe(
  'the settings.local.php provisioning writes',
  { skip: !hasPhp && 'no PHP on PATH' },
  () => {
    // Writes the generated file, includes it under the given environment and
    // reports the database driver it leaves, or "none".
    const driverUnder = (env) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-settings-'))
      const file = path.join(dir, 'settings.local.php')
      return php(
        `file_put_contents(${phpString(file)}, \\QuickstartTomeDevTools\\settings_local_php('/srv/site.sqlite', 'salt'));
       $databases = []; $settings = [];
       include ${phpString(file)};
       echo $databases['default']['default']['driver'] ?? 'none';`,
        { cwd: dir, env }
      )
    }

    it('points the local backend at the SQLite file', () => {
      assert.equal(driverUnder({ IS_DDEV_PROJECT: '', LANDO: '' }), 'sqlite')
    })

    it('leaves the database to DDEV inside a DDEV container', () => {
      assert.equal(driverUnder({ IS_DDEV_PROJECT: 'true', LANDO: '' }), 'none')
    })

    it('leaves the database to Lando inside a Lando container', () => {
      assert.equal(driverUnder({ IS_DDEV_PROJECT: '', LANDO: 'ON' }), 'none')
    })
  }
)

describe('the Makefile', { skip: !hasPhp && 'no PHP on PATH' }, () => {
  // A copy of drupal/ with the real Makefile and helpers, the root
  // scripts/ that reset delegates to, and .devtools stand-ins that report
  // what they were given.
  const workspace = (dotenv) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-make-'))
    const drupal = path.join(root, 'drupal')
    fs.mkdirSync(path.join(drupal, '.devtools'), { recursive: true })
    fs.copyFileSync(path.join(REPO, 'drupal', 'Makefile'), path.join(drupal, 'Makefile'))
    fs.copyFileSync(HELPERS, path.join(drupal, '.devtools', 'helpers.php'))
    fs.writeFileSync(path.join(drupal, '.devtools', 'stop'), '<?php\n')
    fs.cpSync(path.join(REPO, 'scripts'), path.join(root, 'scripts'), { recursive: true })
    fs.writeFileSync(
      path.join(drupal, '.devtools', 'start'),
      `#!/usr/bin/env php\n<?php\nrequire __DIR__ . '/helpers.php';\necho \\QuickstartTomeDevTools\\resolve_env_value('WEBSERVER_PORT', '8888')[0];\n`,
      { mode: 0o755 }
    )
    fs.writeFileSync(path.join(root, '.env'), dotenv)
    return { root, drupal }
  }
  const make = (cwd, ...args) => {
    const env = { ...process.env }
    for (const name of ['DB_FILE', 'WEBSERVER_HOST', 'WEBSERVER_PORT', 'MAKEFLAGS', 'MAKELEVEL']) {
      delete env[name]
    }
    const result = spawnSync('make', ['-s', ...args], { cwd, encoding: 'utf8', env })
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }

  it('leaves the backend port in .env to the backend scripts', () => {
    const { drupal } = workspace('WEBSERVER_PORT=9123\n')
    assert.equal(make(drupal, 'start'), '9123')
  })

  it('still passes a port given on the command line', () => {
    const { drupal } = workspace('WEBSERVER_PORT=9123\n')
    assert.equal(make(drupal, 'start', 'WEBSERVER_PORT=9200'), '9200')
  })

  it('resets the database file .env names, and no other', () => {
    const { root, drupal } = workspace('DB_FILE=custom.sqlite\n')
    fs.mkdirSync(path.join(drupal, '.data'))
    fs.writeFileSync(path.join(drupal, 'custom.sqlite'), '')
    fs.writeFileSync(path.join(drupal, '.data', 'site.sqlite'), '')
    make(drupal, 'reset')
    assert.equal(
      fs.existsSync(path.join(drupal, 'custom.sqlite')),
      false,
      'the configured file is gone'
    )
    assert.equal(
      fs.existsSync(path.join(drupal, '.data', 'site.sqlite')),
      true,
      'the default is left alone'
    )
    fs.rmSync(root, { recursive: true, force: true })
  })
})

describe('content left by a login', { skip: !hasPhp && 'no PHP on PATH' }, () => {
  // `$site` in the path: PHP must get it as a literal, not a variable.
  const content = (files, index) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-content-$site-'))
    fs.mkdirSync(path.join(dir, 'meta'))
    for (const name of files) fs.writeFileSync(path.join(dir, `${name}.json`), '{}')
    fs.writeFileSync(path.join(dir, 'meta', 'index.json'), JSON.stringify(index, null, 4))
    return dir
  }
  const remove = (dir) =>
    php(
      `echo implode(",", \\QuickstartTomeDevTools\\remove_content_of_types(${phpString(dir)}, ["oauth2_token"]));`,
      { cwd: dir }
    )

  it('removes OAuth tokens and their index entries, and keeps the rest', () => {
    // Tome writes every saved content entity to drupal/content, so a login
    // through the frontend leaves its tokens there, and the next import fails
    // on them.
    const token = 'oauth2_token.25fb96dd-a4b4-4f45-9c04-3351da00c8ff'
    const user = 'user.16d6e40f-7f39-4bf0-a814-efc07b0ab006'
    const dir = content([token, user], { [user]: [], [token]: [user] })
    assert.equal(remove(dir), token)
    assert.ok(!fs.existsSync(path.join(dir, `${token}.json`)))
    assert.ok(fs.existsSync(path.join(dir, `${user}.json`)))
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'meta', 'index.json'), 'utf8')), {
      [user]: [],
    })
  })

  it('drops a removed token from the dependencies of what stays', () => {
    const token = 'oauth2_token.80bc299b-0854-426c-a275-69ca38f7c759'
    const node = 'node.1f0c7a52-3e64-4f8e-9d7b-0a4b2c1d5e6f'
    const dir = content([token, node], { [token]: [], [node]: [token] })
    remove(dir)
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'meta', 'index.json'), 'utf8')), {
      [node]: [],
    })
  })

  it(
    'stops when it cannot delete a token',
    { skip: process.getuid?.() === 0 && 'root ignores permissions' },
    () => {
      const token = 'oauth2_token.b0c1e3a4-5d6f-4a7b-8c9d-0e1f2a3b4c5d'
      const dir = content([token], { [token]: [] })
      fs.chmodSync(dir, 0o555)
      try {
        const result = spawnSync(
          'php',
          [
            '-r',
            `require ${phpString(HELPERS)}; \\QuickstartTomeDevTools\\remove_content_of_types(${phpString(dir)}, ["oauth2_token"]);`,
          ],
          { encoding: 'utf8' }
        )
        assert.notEqual(result.status, 0)
        assert.match(result.stdout + result.stderr, /Could not delete/)
        assert.ok(fs.existsSync(path.join(dir, 'meta', 'index.json')))
        assert.deepEqual(
          JSON.parse(fs.readFileSync(path.join(dir, 'meta', 'index.json'), 'utf8')),
          {
            [token]: [],
          }
        )
      } finally {
        fs.chmodSync(dir, 0o755)
      }
    }
  )

  it('leaves the index file untouched when there is nothing to remove', () => {
    const user = 'user.4d08e2e3-cf43-4cc3-aeee-4bde624a2442'
    const dir = content([user], { [user]: [] })
    const index = path.join(dir, 'meta', 'index.json')
    fs.writeFileSync(index, '{\n    "user.4d08e2e3-cf43-4cc3-aeee-4bde624a2442": []\n}')
    const before = fs.readFileSync(index, 'utf8')
    assert.equal(remove(dir), '')
    assert.equal(fs.readFileSync(index, 'utf8'), before)
  })
})

describe('removing the database', { skip: !hasPhp && 'no PHP on PATH' }, () => {
  it('deletes the SQLite WAL files with it', () => {
    // Drupal runs SQLite in WAL mode. A -wal file left behind is applied to
    // the next database at the same path, and corrupts it.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-db-$site-'))
    const db = path.join(dir, 'site.sqlite')
    for (const suffix of ['', '-wal', '-shm', '-journal']) fs.writeFileSync(`${db}${suffix}`, '')
    php(`\\QuickstartTomeDevTools\\remove_database(${phpString(db)});`, { cwd: dir })
    assert.deepEqual(fs.readdirSync(dir), [])
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('retrying a command', { skip: !hasPhp && 'no PHP on PATH' }, () => {
  // Composer patches a package only when it installs it. A retry that
  // reused the vendor/ of a failed attempt passed with Tome unpatched.
  // The command below fails once and leaves debris behind; a later
  // attempt succeeds only if that debris has been cleared.
  const retry = (withCleanup) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-retry-'))
    const debris = path.join(dir, 'debris')
    const tried = path.join(dir, 'tried')
    const cmd =
      `if [ -f '${debris}' ]; then exit 1; fi; ` +
      `if [ -f '${tried}' ]; then exit 0; fi; ` +
      `touch '${debris}' '${tried}'; exit 1`
    const cleanup = withCleanup ? `static fn() => unlink(${phpString(debris)})` : 'NULL'
    const result = spawnSync(
      'php',
      [
        '-r',
        `require ${phpString(HELPERS)}; ` +
          `\\QuickstartTomeDevTools\\passthru_with_retries(${phpString(cmd)}, 2, 0, ${cleanup});`,
      ],
      { cwd: dir, encoding: 'utf8' }
    )
    fs.rmSync(dir, { recursive: true, force: true })
    return result.status
  }

  it('undoes the failed attempt before the next one', () => {
    assert.equal(retry(true), 0)
  })

  it('fails without the cleanup, which is what the cleanup is for', () => {
    assert.equal(retry(false), 1)
  })
})

describe('a failing drush command', { skip: !hasPhp && 'no PHP on PATH' }, () => {
  it('prints what drush printed before the failure message', () => {
    // Provision captures drush's output, so without this a failed import
    // says only that it failed.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-drush-'))
    fs.mkdirSync(path.join(dir, 'vendor', 'bin'), { recursive: true })
    const drush = path.join(dir, 'vendor', 'bin', 'drush')
    fs.writeFileSync(drush, '#!/bin/sh\necho "Unable to import oauth2_token.1"\nexit 1\n')
    fs.chmodSync(drush, 0o755)
    const result = spawnSync(
      'php',
      ['-r', `require ${phpString(HELPERS)}; \\QuickstartTomeDevTools\\drush('tome:import');`],
      {
        cwd: dir,
        encoding: 'utf8',
      }
    )
    assert.equal(result.status, 1)
    assert.match(
      result.stdout,
      /Unable to import oauth2_token\.1[\s\S]*\[FAIL\] Drush command failed/
    )
  })
})
