<?php

/**
 * @file
 * Shared helper functions for quickstart's DevTools scripts.
 *
 * Adapted from the `.devtools/` pattern in `packages/druxtjs/docs/drupal/`
 * (branch `feature/docs-drupal-local-php`), itself modelled on
 * `stuart-clark/stuar.tc` / `AlexSkrypnyk/drupal_extension_scaffold`),
 * for a full site checkout: no `build/` directory, no `composer
 * create-project` scaffolding step — `drupal/` already IS the site
 * codebase.
 *
 * Key difference from the docs/drupal reference: the dotenv file lives at
 * the repo root (`../.env` relative to `drupal/`), not in the current
 * directory, because it's shared between the Drupal backend and the Nuxt
 * frontend.
 *
 * @phpcs:disable Drupal.NamingConventions.ValidFunctionName.InvalidName
 */

declare(strict_types=1);

namespace QuickstartTomeDevTools;

/**
 * Get environment variable with fallback and default value.
 */
function getenv_default(mixed ...$vars): string {
  if (count($vars) < 2) {
    throw new \InvalidArgumentException('getenv_default() requires at least 2 arguments: one or more variable names and a default value');
  }

  $default = array_pop($vars);

  foreach ($vars as $var) {
    $value = is_string($var) ? getenv($var) : $default;
    if ($value !== FALSE && is_string($value) && $value !== '') {
      return $value;
    }
  }

  return is_string($default) ? $default : '';
}

/**
 * Read variables from a dotenv-style file into an associative array.
 *
 * @param string $file
 *   Path to the dotenv file.
 *
 * @return array<string, string>
 *   Associative array of key-value pairs.
 */
function dotenv_read(string $file = '../.env'): array {
  if (!file_exists($file)) {
    return [];
  }

  $contents = file_get_contents($file);
  if ($contents === FALSE) {
    return [];
  }

  $vars = [];
  foreach (preg_split('/\r\n|\r|\n/', $contents) ?: [] as $line) {
    $trimmed = trim($line);
    if ($trimmed === '' || str_starts_with($trimmed, '#') || !str_contains($trimmed, '=')) {
      continue;
    }

    [$key, $value] = explode('=', $trimmed, 2);
    $key = trim($key);
    $value = trim($value);

    if ($key === '') {
      continue;
    }

    if (strlen($value) >= 2) {
      $first = $value[0];
      $last = $value[strlen($value) - 1];
      if (($first === '"' && $last === '"') || ($first === "'" && $last === "'")) {
        $value = substr($value, 1, -1);
      }
    }

    $vars[$key] = $value;
  }

  return $vars;
}

/**
 * Set or update a variable in a dotenv-style file.
 */
function dotenv_write_var(string $key, string $value, string $file = '../.env'): void {
  $assignment = sprintf('%s=%s', $key, $value);

  if (!file_exists($file)) {
    if (file_put_contents($file, $assignment . PHP_EOL) === FALSE) {
      FAIL('Unable to write %s', $file);
    }

    return;
  }

  $contents = file_get_contents($file);
  if ($contents === FALSE) {
    FAIL('Unable to read %s', $file);

    // @codeCoverageIgnoreStart
    return;
    // @codeCoverageIgnoreEnd
  }

  $lines = preg_split('/\r\n|\r|\n/', $contents) ?: [];
  $trailing_newline = $contents !== '' && (str_ends_with($contents, "\n") || str_ends_with($contents, "\r"));
  if ($trailing_newline && end($lines) === '') {
    array_pop($lines);
  }

  $replace_index = NULL;
  foreach ($lines as $i => $line) {
    $trimmed = trim($line);
    if ($trimmed === '' || str_starts_with($trimmed, '#') || !str_contains($trimmed, '=')) {
      continue;
    }

    [$existing_key] = explode('=', $trimmed, 2);
    if (trim($existing_key) === $key) {
      $replace_index = $i;
    }
  }

  if ($replace_index === NULL) {
    $lines[] = $assignment;
  }
  else {
    $lines[$replace_index] = $assignment;
  }

  if (file_put_contents($file, implode(PHP_EOL, $lines) . PHP_EOL) === FALSE) {
    FAIL('Unable to write %s', $file);
  }
}

/**
 * Resolve an environment value from env, then dotenv, then default.
 *
 * @return array{0: string, 1: string}
 *   Tuple of [value, source].
 */
function resolve_env_value(string $name, string $default, string $dotenv_file = '../.env'): array {
  $env = getenv($name);
  if ($env !== FALSE && $env !== '') {
    return [$env, 'env'];
  }

  $dotenv = dotenv_read($dotenv_file);
  if (isset($dotenv[$name]) && $dotenv[$name] !== '') {
    return [$dotenv[$name], $dotenv_file];
  }

  return [$default, 'default'];
}

/**
 * Resolve the webserver host and port with source tracking.
 *
 * @return array{host: string, host_source: string, port: string, port_source: string}
 */
function resolve_webserver(bool $auto_discover = FALSE, bool $validate_port = TRUE, string $dotenv_file = '../.env'): array {
  [$host, $host_source] = resolve_env_value('WEBSERVER_HOST', '127.0.0.1', $dotenv_file);

  $default_port = $auto_discover ? '' : '8888';
  [$port, $port_source] = resolve_env_value('WEBSERVER_PORT', $default_port, $dotenv_file);

  if ($auto_discover && $port_source === 'default') {
    $port = (string) find_free_port();
    dotenv_write_var('WEBSERVER_PORT', $port, $dotenv_file);
    $port_source = $dotenv_file;
  }

  if ($validate_port) {
    validate_port_or_fail($port, 'WEBSERVER_PORT');
  }

  return [
    'host' => $host,
    'host_source' => $host_source,
    'port' => $port,
    'port_source' => $port_source,
  ];
}

/**
 * Detect the XDebug state of the dev server listening on the given port.
 */
function xdebug_state(string $port): string {
  $cmd = sprintf('ps -o command= -p "$(lsof -ti:%s 2>/dev/null | head -1)" 2>/dev/null', escapeshellarg($port));
  $out = trim((string) @shell_exec($cmd));
  if ($out === '') {
    return '-';
  }

  return str_contains($out, 'xdebug.mode=debug') ? 'enabled' : 'disabled';
}

/**
 * Validate that a value is a TCP port in the range 1-65535.
 */
function validate_port_or_fail(string $value, string $source): void {
  if (!ctype_digit($value) || (int) $value < 1 || (int) $value > 65535) {
    FAIL('Invalid %s "%s". Expected integer in range 1-65535.', $source, $value);
  }
}

/**
 * Find a free TCP port by scanning a range of ports.
 */
function find_free_port(int $start = 8888, int $max_attempts = 100): int {
  if ($start < 1 || $start > 65535) {
    FAIL('Start port must be between 1 and 65535, got %d', $start);
  }
  if ($max_attempts < 1) {
    FAIL('Max attempts must be a positive integer, got %d', $max_attempts);
  }

  // Never scan past the maximum valid TCP port.
  $last = min(65535, $start + $max_attempts - 1);
  for ($port = $start; $port <= $last; $port++) {
    $conn = @stream_socket_client(sprintf('tcp://localhost:%d', $port), $errno, $errstr, 0.2);
    if ($conn === FALSE) {
      return $port;
    }
    fclose($conn);
  }

  FAIL('Unable to find a free port in range %d-%d', $start, $last);

  // @codeCoverageIgnoreStart
  return $start;
  // @codeCoverageIgnoreEnd
}

/**
 * Stop the dev webserver started by .devtools/start in this checkout.
 *
 * Only ever signals this checkout's own server. Candidates come from the
 * pidfile written at start time and from whatever listens on the dev
 * port (a server started before the pidfile existed), and each one must
 * pass is_own_server(): a PHP built-in server whose working directory is
 * this checkout's web/. Anything else - another checkout's server on the
 * same port, an unrelated service, a PID the OS has since reused - is
 * left alone.
 */
function stop_webserver(string $port): void {
  $pid_file = server_pid_file();
  $candidates = [];

  if (is_file($pid_file)) {
    $pid = trim((string) file_get_contents($pid_file));
    if ($pid !== '' && ctype_digit($pid)) {
      $candidates[] = (int) $pid;
    }
  }

  foreach (port_pids($port) as $pid) {
    $candidates[] = $pid;
  }

  $targets = array_values(array_filter(array_unique($candidates), is_own_server(...)));

  // TERM first so the server can exit cleanly; escalate only if it
  // lingers, re-checking ownership in case the PID was reused meanwhile.
  foreach ($targets as $pid) {
    @exec(sprintf('kill %d 2>/dev/null', $pid));
  }
  if ($targets !== []) {
    usleep(500000);
  }
  foreach ($targets as $pid) {
    if (is_own_server($pid)) {
      @exec(sprintf('kill -9 %d 2>/dev/null', $pid));
    }
  }

  // Whatever the pidfile named is gone or was never ours: either way it
  // no longer describes a running server.
  @unlink($pid_file);
}

/**
 * Delete the SQLite database and the files SQLite keeps beside it.
 *
 * Drupal opens SQLite in WAL mode, so a database is up to four files. A
 * -wal file left behind holds pages of the old database, and SQLite
 * applies them to a new database at the same path, which corrupts it.
 */
function remove_database(string $db_file): void {
  foreach (['', '-wal', '-shm', '-journal'] as $suffix) {
    $file = $db_file . $suffix;
    if (file_exists($file) && !@unlink($file)) {
      FAIL('Could not delete %s.', $file);
    }
  }
}

/**
 * PIDs of the processes listening on a TCP port.
 *
 * @return int[]
 *   The PIDs, empty when nothing listens or lsof is unavailable.
 */
function port_pids(string $port): array {
  $output = [];
  @exec(sprintf('lsof -ti:%s -sTCP:LISTEN 2>/dev/null', escapeshellarg($port)), $output);
  $pids = [];
  foreach ($output as $line) {
    $line = trim((string) $line);
    if ($line !== '' && ctype_digit($line)) {
      $pids[] = (int) $line;
    }
  }
  return $pids;
}

/**
 * Whether a PID is this checkout's PHP built-in server.
 */
function is_own_server(int $pid): bool {
  $command = trim((string) @shell_exec(sprintf('ps -p %d -o command= 2>/dev/null', $pid)));
  if ($command === '' || !str_contains($command, 'php') || !preg_match('/\s-S\s/', $command)) {
    return FALSE;
  }
  $docroot = realpath(getcwd() . '/web');
  return $docroot !== FALSE && process_cwd($pid) === $docroot;
}

/**
 * The settings.local.php provisioning writes: the SQLite database of the
 * local backend and a hash salt.
 *
 * The database is skipped inside a DDEV or Lando container. settings.php
 * includes this file last, so a database set here would replace the one
 * DDEV's settings.ddev.php or Lando's install configured, and the container
 * would try to use a host-only SQLite path.
 */
function settings_local_php(string $db_file, string $hash_salt): string {
  return sprintf(
    "<?php\n\n/**\n * @file\n * Provision-only override, written fresh each run by .devtools/provision.\n * Gitignored - never committed.\n */\n\n// The local backend's database. DDEV and Lando configure their own.\nif (getenv('IS_DDEV_PROJECT') !== 'true' && getenv('LANDO') !== 'ON') {\n  \$databases['default']['default'] = [\n    'driver' => 'sqlite',\n    'database' => %s,\n  ];\n}\n\n\$settings['hash_salt'] = %s;\n",
    // var_export() so a path containing quotes stays valid PHP.
    var_export($db_file, TRUE),
    var_export($hash_salt, TRUE)
  );
}

/**
 * Whether the server the pidfile names is still this checkout's server.
 *
 * Without lsof, port_pids() sees nothing, so a port another service holds
 * goes unnoticed until php -S fails to bind. That service still answers on
 * the port, and only this check tells the two apart.
 */
function launched_server_is_ours(): bool {
  $pid = trim((string) @file_get_contents(server_pid_file()));
  return $pid !== '' && ctype_digit($pid) && is_own_server((int) $pid);
}

/**
 * The working directory of a process, or NULL when it cannot be read.
 */
function process_cwd(int $pid): ?string {
  // Linux exposes it directly; macOS (no /proc) goes through lsof.
  $proc = sprintf('/proc/%d/cwd', $pid);
  if (is_link($proc)) {
    $cwd = @readlink($proc);
    return $cwd === FALSE ? NULL : $cwd;
  }
  $output = [];
  @exec(sprintf('lsof -a -p %d -d cwd -Fn 2>/dev/null', $pid), $output);
  foreach ($output as $line) {
    if (str_starts_with((string) $line, 'n')) {
      return substr((string) $line, 1);
    }
  }
  return NULL;
}

/**
 * Directory for this checkout's local backend state.
 *
 * The SQLite database, the server log and the pidfile all live here, in
 * the gitignored drupal/.data/, rather than at fixed /tmp paths: a fixed
 * path is shared by every checkout on the machine, so one checkout's
 * provision deleted another's database and its stop read another's
 * pidfile. cwd is stable - every .devtools script runs from drupal/.
 */
function state_dir(): string {
  $dir = getcwd() . '/.data';
  if (!is_dir($dir) && !@mkdir($dir, 0755, TRUE) && !is_dir($dir)) {
    FAIL('Unable to create %s.', $dir);
  }
  return $dir;
}

/**
 * Default path of the throwaway SQLite database (override with DB_FILE).
 */
function default_db_file(): string {
  return state_dir() . '/site.sqlite';
}

/**
 * The SQLite file to use: DB_FILE from the environment or ../.env, else the
 * default. A relative path is resolved against the working directory,
 * drupal/, where the install and drush run. Left relative, it would reach
 * settings.local.php as it is, and the server, which runs from web/, would
 * open a different, empty file.
 */
function resolve_db_file(): string {
  $db_file = resolve_env_value('DB_FILE', default_db_file())[0];
  return $db_file[0] === '/' ? $db_file : getcwd() . '/' . $db_file;
}

/**
 * Path of the dev webserver log.
 */
function server_log_file(): string {
  return state_dir() . '/php-server.log';
}

/**
 * Path of the pidfile tracking the dev webserver process.
 */
function server_pid_file(): string {
  return state_dir() . '/php-server.pid';
}

/**
 * Output a note message.
 */
function NOTE(string $format, string|int|float ...$args): void {
  echo sprintf('       %s%s', sprintf($format, ...$args), PHP_EOL);
}

/**
 * Output a task message.
 */
function TASK(string $format, string|int|float ...$args): void {
  echo term_supports_color() ?
    "\033[34m[TASK] " . sprintf($format, ...$args) . "\033[0m\n" :
    sprintf('[TASK] %s%s', sprintf($format, ...$args), PHP_EOL);
}

/**
 * Output an info message.
 */
function INFO(string $format, string|int|float ...$args): void {
  echo term_supports_color() ?
    "\033[36m[INFO] " . sprintf($format, ...$args) . "\033[0m\n" :
    sprintf('[INFO] %s%s', sprintf($format, ...$args), PHP_EOL);
}

/**
 * Output a success message.
 */
function PASS(string $format, string|int|float ...$args): void {
  echo term_supports_color() ?
    "\033[32m[ OK ] " . sprintf($format, ...$args) . "\033[0m\n" :
    sprintf('[ OK ] %s%s', sprintf($format, ...$args), PHP_EOL);
}

/**
 * Output a failure message and exit(1).
 */
function FAIL(string $format, string|int|float ...$args): void {
  FAIL_NO_EXIT($format, ...$args);
  quit(1);
}

/**
 * Output a failure message without exiting.
 */
function FAIL_NO_EXIT(string $format, string|int|float ...$args): void {
  echo term_supports_color() ?
    "\033[31m[FAIL] " . sprintf($format, ...$args) . "\033[0m\n" :
    sprintf('[FAIL] %s%s', sprintf($format, ...$args), PHP_EOL);
}

/**
 * Check if the terminal supports colors.
 */
function term_supports_color(): bool {
  return getenv('TERM') === 'dumb' || getenv('TERM') === FALSE ? FALSE : function_exists('posix_isatty') && @posix_isatty(STDOUT);
}

/**
 * Get the path to a command, or FALSE if the command does not exist.
 */
function command_path(string $command): string|false {
  if (!preg_match('/^[A-Za-z0-9_\-]+(?: [A-Za-z0-9_\-]+)*$/', $command)) {
    return FALSE;
  }
  exec(sprintf('command -v %s 2>/dev/null', $command), $output, $code);
  return $code === 0 && !empty($output[0]) ? trim($output[0]) : FALSE;
}

/**
 * Require a command to be available, or fail.
 */
function command_must_exist(string $command): void {
  if (!command_path($command)) {
    FAIL("Command '%s' is not available", $command);
  }
}

/**
 * Run a command via passthru, failing if exit code is non-zero.
 */
function passthru_or_fail(string $cmd, string $format = '', string|int|float ...$args): void {
  passthru($cmd, $exit_code);
  if ($exit_code !== 0) {
    if ($format !== '') {
      FAIL($format, ...$args);
    }
    quit($exit_code);
  }
}

/**
 * Run a command via passthru, retrying on failure before giving up.
 *
 * For long network-bound steps (composer install): registries and GitHub
 * throw transient 5xx errors, and the step resumes from cache - a retry
 * finishes the job instead of failing the whole first run.
 *
 * @param callable|null $before_retry
 *   Called before each retry, to undo what a failed attempt left behind.
 */
function passthru_with_retries(string $cmd, int $attempts = 3, int $delay_seconds = 30, ?callable $before_retry = NULL): void {
  for ($attempt = 1; $attempt <= $attempts; $attempt++) {
    $exit_code = 0;
    passthru($cmd, $exit_code);
    if ($exit_code === 0) {
      return;
    }
    if ($attempt < $attempts) {
      NOTE('Attempt %d of %d failed (exit code %d) - retrying in %d seconds.', $attempt, $attempts, $exit_code, $delay_seconds);
      sleep($delay_seconds);
      if ($before_retry !== NULL) {
        $before_retry();
      }
    }
  }
  FAIL('Command failed after %d attempts: %s', $attempts, $cmd);
}

/**
 * Run a drush command against this site's `web/` docroot.
 *
 * @param string $command
 *   The drush command, optionally with sprintf-style placeholders.
 * @param string|string[]|null $args
 *   Arguments to substitute into the command. Each is escaped with
 *   escapeshellarg() before substitution.
 * @param int|null &$exit_code
 *   If provided, the exit code is stored here and failures do not exit
 *   the script. If not provided, non-zero exit codes call FAIL().
 *
 * @param-out int $exit_code
 */
function drush(string $command, mixed $args = NULL, ?int &$exit_code = NULL): string {
  if (is_string($args)) {
    $args = [$args];
  }

  if (is_array($args) && $args !== []) {
    $command = sprintf($command, ...array_map(escapeshellarg(...), $args));
  }

  $exit_code_provided = $exit_code !== NULL;
  $exit_code = 0;

  // Drupal installs can exceed PHP's default 128M memory_limit. Added as
  // an extra scan directory rather than through PHPRC: PHPRC replaces the
  // host php.ini, dropping its error_reporting, display_errors and any
  // extensions it loads. A leading separator keeps PHP's compiled-in scan
  // directory, and an inherited PHP_INI_SCAN_DIR is kept in front, so the
  // host configuration loads first and only memory_limit is overridden.
  // An environment variable, unlike `-d`, reaches the child PHP processes
  // Drush spawns.
  $scan_dir = (string) getenv('PHP_INI_SCAN_DIR');
  $etc_dir = __DIR__ . '/etc';
  if (!in_array($etc_dir, explode(PATH_SEPARATOR, $scan_dir), TRUE)) {
    putenv('PHP_INI_SCAN_DIR=' . $scan_dir . PATH_SEPARATOR . $etc_dir);
  }
  $command = 'vendor/bin/drush -r ' . escapeshellarg(getcwd() . '/web') . ' -y ' . $command;

  ob_start();
  passthru($command, $exit_code);
  $output = ob_get_clean();

  if (!$exit_code_provided && $exit_code !== 0) {
    // The output was captured for the caller; without it here, a failure
    // says only that the command failed.
    if ($output) {
      echo $output;
    }
    FAIL('Drush command failed: %s', $command);
  }

  return $output ?: '';
}

/**
 * Check if debug mode is enabled.
 */
function is_debug(): bool {
  return getenv('DEBUG') === '1';
}

// Never run the real quit() during tests.
// @codeCoverageIgnoreStart
if (!function_exists('QuickstartTomeDevTools\quit') && !class_exists('PHPUnit\\Framework\\TestCase')) {

  /**
   * Exit script with given code.
   */
  function quit(int $code = 0): void {
    exit($code);
  }

}
// @codeCoverageIgnoreEnd

/**
 * Remove exported content entities of the given types.
 *
 * Tome writes every saved content entity to the content directory, so a
 * login through the frontend leaves its OAuth tokens there, and the next
 * tome:import fails on them. settings.php stops new ones being written;
 * this clears any already on disk.
 *
 * @param string $content_dir
 *   The Tome content directory.
 * @param string[] $types
 *   The entity type IDs to remove.
 *
 * @return string[]
 *   The content names removed.
 */
function remove_content_of_types(string $content_dir, array $types): array {
  $matches = static function (string $name) use ($types): bool {
    return in_array(explode('.', $name, 2)[0], $types, TRUE);
  };

  $removed = [];
  foreach (glob($content_dir . '/*.{json,yml}', GLOB_BRACE) ?: [] as $file) {
    $name = preg_replace('/\.(json|yml)$/', '', basename($file));
    if ($matches($name)) {
      if (!@unlink($file)) {
        FAIL('Could not delete %s. Delete it by hand, then run this again.', $file);
      }
      $removed[] = $name;
    }
  }

  $index_file = $content_dir . '/meta/index.json';
  if (is_file($index_file)) {
    $index = json_decode((string) file_get_contents($index_file), TRUE);
    if (is_array($index)) {
      $changed = FALSE;
      foreach (array_keys($index) as $name) {
        if ($matches((string) $name)) {
          unset($index[$name]);
          $removed[] = (string) $name;
          $changed = TRUE;
          continue;
        }
        $dependencies = array_values(array_filter($index[$name], static fn ($dependency) => !$matches((string) $dependency)));
        if ($dependencies !== $index[$name]) {
          $index[$name] = $dependencies;
          $changed = TRUE;
        }
      }
      if ($changed) {
        // The same encoding Tome writes, so the file only changes where it must.
        if (@file_put_contents($index_file, json_encode($index, JSON_PRETTY_PRINT)) === FALSE) {
          FAIL('Could not update %s.', $index_file);
        }
      }
    }
  }

  return array_values(array_unique($removed));
}
