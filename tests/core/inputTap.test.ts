import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const DIR = join(__dirname, '../../modules/song-audio/ios');

// A tap iOS refuses closes the app unless it goes through InputTap.swift.
test('the microphone is only tapped through tapMicrophone', () => {
  const bare = readdirSync(DIR)
    .filter((name) => name.endsWith('.swift') && name !== 'InputTap.swift')
    .filter((name) => /\b(input|inputNode)\s*\.\s*(installTap|tap)\s*\(/.test(readFileSync(join(DIR, name), 'utf8')));
  expect(bare).toEqual([]);
});
