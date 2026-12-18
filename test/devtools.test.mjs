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

/** Evaluate PHP with the helpers loaded, from `cwd`, and return its output. */
function php(code, { cwd, env = {} }) {
  const result = spawnSync('php', ['-r', `require ${JSON.stringify(HELPERS)}; ${code}`], {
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
        `file_put_contents(${JSON.stringify(file)}, \\QuickstartTomeDevTools\\settings_local_php('/srv/site.sqlite', 'salt'));
       $databases = []; $settings = [];
       include ${JSON.stringify(file)};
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
