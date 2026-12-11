/// <reference types="node" />
/**
 * Every face a font can resolve to (src/core/appearance.ts `fontFaces`) has to be in assets/fonts, built
 * into the app by app.json's expo-font plugin, and loaded by the web preview (src/ui/loadFonts.web.ts).
 * A face missing from any of them draws in the phone's own font in the middle of a screen, with nothing
 * to say why.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fontFaces } from '../src/core/appearance';

const ROOT = join(__dirname, '..');

describe('the bundled fonts', () => {
  const app = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8'));
  const plugin = app.expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-font');
  const built: string[] = plugin?.[1]?.fonts ?? [];
  const web = readFileSync(join(ROOT, 'src/ui/loadFonts.web.ts'), 'utf8');

  it.each(fontFaces())('$name is in assets/fonts, app.json and the web preview', ({ name, file }) => {
    expect(existsSync(join(ROOT, 'assets/fonts', file))).toBe(true);
    expect(built).toContain(`./assets/fonts/${file}`);
    expect(web).toContain(`'${name}': require('../../assets/fonts/${file}')`);
  });
});
