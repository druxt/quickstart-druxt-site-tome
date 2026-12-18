/**
 * Build the Nuxt frontend for production.
 *
 * Goes through runNpm() rather than a bare `npm --prefix nuxt run build`
 * so Node 17 and newer get --openssl-legacy-provider, which Nuxt 2's
 * webpack 4 needs - the same wrapper `npm run dev` and `npm run start`
 * already use.
 */

import { NUXT_DIR, exitWithError, runNpm } from './lib.mjs'

try {
  runNpm(['run', 'build'], { cwd: NUXT_DIR })
} catch (error) {
  exitWithError(error.message)
}
