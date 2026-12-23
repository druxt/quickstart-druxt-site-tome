require('dotenv').config({ path: '../.env' })
const baseUrl = process.env.BASE_URL || ''


// Bound to 0.0.0.0, Nuxt reports the container-internal interface IP as
// its listen URL - unreachable from the host. Rewrite the reported URL
// only: the bind stays 0.0.0.0 so container port forwarding keeps working.
const localhostListenURL = function () {
  this.nuxt.hook('listen', (server, listener) => {
    listener.host = 'localhost'
    listener.url = `http://localhost:${listener.port}/`
  })
}

export default {
  target: process.env.NUXT_TARGET,

  // Nuxt 2 defaults to binding 'localhost' (loopback only), which is not
  // reachable through devcontainer/DevPod port forwarding - the forwarded
  // port maps to the container's network interface, not its loopback.
  // https://v2.nuxt.com/docs/configuration-glossary/configuration-server/
  server: {
    host: process.env.HOST || '0.0.0.0',
    port: process.env.PORT || 3000
  },

  // Global page headers: https://go.nuxtjs.dev/config-head
  head: {
    title: 'quickstart-druxt-site',
    htmlAttrs: {
      lang: 'en'
    },
    meta: [
      { charset: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { hid: 'description', name: 'description', content: '' },
      { name: 'format-detection', content: 'telephone=no' }
    ],
    link: [
      { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }
    ]
  },

  // Global CSS: https://go.nuxtjs.dev/config-css
  css: [
  ],

  // Plugins to run before rendering page: https://go.nuxtjs.dev/config-plugins
  plugins: [
  ],

  // Auto import components: https://go.nuxtjs.dev/config-components
  components: true,

  // Modules for dev and build (recommended): https://go.nuxtjs.dev/config-modules
  buildModules: [
    // https://go.nuxtjs.dev/eslint
    '@nuxtjs/eslint-module'
  ],

  // Modules: https://go.nuxtjs.dev/config-modules
  //
  // Druxt belongs in `modules`, NOT `buildModules`: Nuxt 2 does not load
  // buildModules on `nuxt start`, so anything runtime the modules
  // register (druxt-auth's OAuth runtime, axios defaults, any proxy
  // serverMiddleware) silently vanishes from production. Matches the
  // druxt.js monorepo's own example placement.
  modules: [
    ['druxt-auth', { clientId: process.env.OAUTH_CLIENT_ID }],
    'druxt-site',
    localhostListenURL
  ],

  // DruxtJS: https://druxtjs.org
  druxt: {
    baseUrl,
    // Disable deprecated Entity fields.
    entity: { components: { fields: false }},
    // Proxy JSON:API through Nuxt. Without this the client is given the
    // backend's absolute URL, so its requests are cross-origin and carry
    // none of the app's own headers - including the bearer token
    // druxt-auth sets. Login then succeeds while every request stays
    // anonymous, and the account menu keeps rendering "Log in".
    proxy: { api: true },
    // Set the default theme to render Site regions.
    site: { theme: 'olivero' },
    // Server cache; https://druxtjs.org/modules/druxt
    // In production the server keeps the JSON:API index and menus for as long
    // as Drupal's page cache max-age allows. It is off under `nuxt dev`, and
    // `cache: false` turns it off everywhere.
    cache: {
      // Turns on `POST /_druxt/cache/clear`, for Drupal to call when content
      // changes. Send the secret in an `X-Druxt-Secret` header.
      secret: process.env.DRUXT_CACHE_SECRET
    }
  },

  // Build Configuration: https://go.nuxtjs.dev/config-build
  build: {
  }
}
