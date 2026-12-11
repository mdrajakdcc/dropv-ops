import { config } from 'dotenv';
import fs from 'fs';
import path from 'path';

const candidates = [
  path.resolve(__dirname, '../../../.env'),
  path.resolve(process.cwd(), '../../.env'),
  path.resolve(process.cwd(), '.env'),
];

const envPath = candidates.find((p) => fs.existsSync(p));

if (!envPath) {
  console.warn(`[env] No root .env found. Tried:\n${candidates.map((p) => `  - ${p}`).join('\n')}`);
} else {
  // Prefer root .env over empty shell/CI placeholders (e.g. SOME_KEY=)
  config({ path: envPath, override: true });
}

export { envPath };
