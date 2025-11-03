#!/usr/bin/env node
'use strict';

/**
 * Ensures that better-sqlite3 has a native binding available.
 * Tries to download a prebuilt binary via prebuild-install first.
 * Falls back to a local rebuild if no binary is available.
 */

const path = require('node:path');
const { spawnSync } = require('node:child_process');

function resolveBetterSqlite3Dir() {
  try {
    return path.dirname(require.resolve('better-sqlite3/package.json', { paths: [process.cwd()] }));
  } catch (error) {
    console.error('[better-sqlite3] Package not installed. Run `npm install` before running this script.');
    process.exit(1);
  }
}

function hasNativeBinding() {
  try {
    require('better-sqlite3');
    return true;
  } catch (error) {
    if (
      error &&
      typeof error.message === 'string' &&
      (error.message.includes('Could not locate the bindings file') ||
        error.message.includes("Cannot find module './build/Release/better_sqlite3.node'") ||
        error.message.includes('Module did not self-register') ||
        error.message.includes('NODE_MODULE_VERSION') ||
        error.message.includes('was compiled against a different Node.js version')
      )
    ) {
      return false;
    }

    // Unexpected error, surface it instead of swallowing.
    throw error;
  }
}

function run(command, args, options) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) {
    throw result.error;
  }
  return result.status ?? 0;
}

function attemptPrebuiltInstall(moduleDir) {
  try {
    const prebuildBin = require.resolve('prebuild-install/bin.js', { paths: [moduleDir] });
    console.log('[better-sqlite3] Attempting to download prebuilt binary...');
    const status = run(process.execPath, [prebuildBin, '--verbose'], { cwd: moduleDir });
    if (status === 0 && hasNativeBinding()) {
      console.log('[better-sqlite3] Successfully downloaded prebuilt binary.');
      return true;
    }
    console.warn('[better-sqlite3] Prebuilt download did not provide a usable binary.');
    return false;
  } catch (error) {
    console.warn('[better-sqlite3] Unable to run prebuild-install:', error.message);
    return false;
  }
}

function rebuildFromSource() {
  console.warn('[better-sqlite3] Falling back to building from source (requires build tools).');
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const status = run(npmCommand, ['rebuild', 'better-sqlite3'], { cwd: process.cwd() });

  if (status !== 0) {
    console.error('[better-sqlite3] Rebuild failed. Install platform build tools and re-run `npm run rebuild:sqlite`.');
    return false;
  }

  if (!hasNativeBinding()) {
    console.error('[better-sqlite3] Rebuild completed but native binding is still missing.');
    return false;
  }

  console.log('[better-sqlite3] Successfully rebuilt native binding from source.');
  return true;
}

function main() {
  if (hasNativeBinding()) {
    console.log('[better-sqlite3] Native binding already present.');
    return;
  }

  const moduleDir = resolveBetterSqlite3Dir();

  if (attemptPrebuiltInstall(moduleDir)) {
    return;
  }

  rebuildFromSource();
}

main();
