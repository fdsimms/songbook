import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { dryTracks, renderDry } from '../../src/core/dryTracks';
import { Library } from '../../src/core/library';
import { exportFileName } from '../../src/core/song';
import { OUTPUT_RATE } from '../../src/core/synth';
import { wavFile } from '../../src/core/wav';
import { NodeFiles } from './nodeFiles';
import { songsFolder } from './songsFolder';

/**
 * `npm run wav -- "Song title" [folder]`: writes a song's Keys and Drums tracks as WAV files, on any computer
 * (src/core/dryTracks.ts says what's in them and what isn't). It only reads the songs folder. It's a command for the
 * owner and not one of the MCP's tools; it's here for the MCP's way of reading the folder and running TypeScript.
 */

const USAGE = `Usage: npm run wav -- "Song title" [folder to write in] [--replace]
Writes a WAV file for each Keys and Drums track. Set TINPAN_SONGS to read songs from another folder.`;

async function run(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { replace: { type: 'boolean', default: false } } });
  const [wanted, folder] = positionals;
  if (!wanted || positionals.length > 2) throw new Error(USAGE);
  const library = new Library(new NodeFiles(), await songsFolder());
  const { songs, unreadable } = await library.listSongs({ repair: false });
  const name = wanted.trim().toLowerCase();
  const found = songs.filter((s) => s.id === wanted || s.title.trim().toLowerCase() === name);
  if (found.length === 0) {
    const unread = unreadable > 0 ? `\n${unreadable === 1 ? "1 song couldn't be read. It" : `${unreadable} songs couldn't be read. They`} may still be downloading from iCloud.` : '';
    throw new Error(`No song is called "${wanted}".${unread}${songs.length > 0 ? `\nThe songs are:\n${songs.map((s) => `  ${s.title}`).join('\n')}` : ''}`);
  }
  if (found.length > 1) throw new Error(`${found.length} songs are called "${wanted}". Use one of their ids instead:\n${found.map((s) => `  ${s.id}`).join('\n')}`);
  const song = await library.loadSong(found[0].id);
  if (!song) throw new Error(`Couldn't read "${found[0].title}".`);

  const { tracks, leftOut } = dryTracks(song);
  // npm runs this from the repo, so a folder is taken from where the command was typed.
  const out = resolve(process.env.INIT_CWD ?? process.cwd(), folder ?? `${exportFileName(song.title)} tracks`);
  if (tracks.length === 0) console.log(`${song.title} has no Keys or Drums tracks to write.`);
  else await mkdir(out, { recursive: true });
  for (const track of tracks) {
    const path = join(out, `${track.name}.wav`);
    try {
      await writeFile(path, wavFile(renderDry(track), OUTPUT_RATE), { flag: values.replace ? 'w' : 'wx' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code === 'EEXIST') throw new Error(`${path} is already there. Add --replace to write over it.`);
      throw e;
    }
    console.log(`Wrote ${path}`);
  }
  for (const line of leftOut) console.log(line);
}

try {
  await run();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
