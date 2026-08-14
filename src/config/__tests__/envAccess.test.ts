/**
 * Guard against the failure mode where an EAS build has every
 * `EXPO_PUBLIC_*` variable set and the app still behaves as if none of
 * them are (e.g. "sign-in is not available in this build").
 *
 * babel-preset-expo's `expo-inline-or-reference-env-vars` plugin only
 * rewrites member expressions written out as `process.env.SOME_NAME`.
 * A release bundle has no `process.env` to read at runtime — the dev
 * server injects one, a production export deliberately does not — so any
 * read the plugin did not rewrite silently evaluates to `undefined`.
 * Aliasing (`const env = process.env`), destructuring, spreading and
 * computed keys (`process.env[name]`) all slip past it.
 *
 * This scans the app source for those forms so the mistake fails here
 * rather than in a store build.
 */

import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

/** `process.env` not immediately followed by a literal `.name` access. */
const UNINLINEABLE_ACCESS = /process\s*\.\s*env(?!\s*\.\s*[A-Za-z_$])/;

const SOURCE_ROOT = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      // Tests may poke at `process.env` freely; they run under Node.
      return entry.name === '__tests__' ? [] : sourceFiles(path);
    }
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Comments discuss the anti-pattern by name; only code matters here. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('EXPO_PUBLIC_* environment access', () => {
  const files = sourceFiles(SOURCE_ROOT);

  it('finds the app source to scan', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((file) => [file.slice(SOURCE_ROOT.length + 1), file]))(
    'reads env vars inlineably in %s',
    (_name, file) => {
      const code = stripComments(readFileSync(file, 'utf8'));
      expect(UNINLINEABLE_ACCESS.test(code)).toBe(false);
    },
  );
});
