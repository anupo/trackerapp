import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const VERSION = pkg.version;
// Oldest app version the server still supports. Raise it to force an update.
export const minAppVersion = () => process.env.MIN_APP_VERSION || '1.0.0';
