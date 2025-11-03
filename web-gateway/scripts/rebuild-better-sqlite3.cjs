#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');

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
        error.message.includes('was compiled against a different Node.js version'))
    ) {
      return false;
    }
    throw error;
  }
}

function main() {
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npmCommand, ['rebuild', 'better-sqlite3'], {
    stdio: 'inherit',
    cwd: process.cwd(),
  });

  if (result.error) {
    throw result.error;
  }

  const code = result.status ?? 0;
  if (code !== 0) {
    process.exit(code);
  }

  if (!hasNativeBinding()) {
    console.error('[better-sqlite3] Rebuild completed but the native binding is still missing.');
    process.exit(1);
  }

  console.log('[better-sqlite3] Native binding available after rebuild.');
}

main();
