import { SongAudio, type TestRoute } from '../../modules/song-audio';
import { failureText } from '../core/failure';
import { engineLoaded } from './engineLoad';
import { takeEngine } from './engineOwner';

/**
 * Settings, Sound check: one tone per stage of the song engine, in order, each entering the engine at a
 * different point (or played the way a song plays, leaving a part of starting out). Which numbers are
 * heard says where the sound is lost. Temporary, for finding why songs were silent on a device.
 */
export const STAGES: { label: string; run: () => Promise<string> }[] = [
  ...(
    [
      ['Separate engine', 'bare'],
      ['Song engine output', 'output'],
      ['Music mixer', 'music'],
      ['Whole mix input', 'whole'],
      ['Whole mix EQ', 'eq'],
      ['Whole mix saturation', 'saturation'],
      ['Whole mix Glue', 'glue'],
      ['Whole mix width', 'width'],
      ['Track input', 'track'],
      ['Track level stage', 'trim'],
      ['Track output', 'chainOut'],
    ] as [string, TestRoute][]
  ).map(([label, route]) => ({ label, run: () => SongAudio!.testTone(route) })),
  { label: 'Played like a song', run: () => SongAudio!.testReal([]) },
  { label: 'Like a song, no microphone setup', run: () => SongAudio!.testReal(['input']) },
  { label: 'Like a song, no meters', run: () => SongAudio!.testReal(['meters']) },
  { label: 'Like a song, no microphone setup, buffer size or meters', run: () => SongAudio!.testReal(['input', 'buffer', 'meters']) },
];

const OWNER = {};
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Plays every stage one after another, calling `report` with the lines so far; `stopped` ends it early. */
export async function runSoundCheck(report: (lines: string[]) => void, stopped: () => boolean): Promise<void> {
  const lines: string[] = [];
  for (let i = 0; i < STAGES.length; i++) {
    if (stopped()) return;
    const { label, run } = STAGES[i];
    lines.push(`${i + 1}. ${label}: playing`);
    report([...lines]);
    // Each stage builds the engine's stages itself, so what a song loaded is no longer there.
    takeEngine(OWNER);
    engineLoaded(null);
    let note: string;
    try {
      const text = await run();
      note = i === 0 ? text : (text.split('\n').pop() ?? '');
    } catch (e) {
      note = failureText('Failed.', e);
    }
    lines[lines.length - 1] = `${i + 1}. ${label}: ${note}`;
    report([...lines]);
    await wait(1800);
  }
  lines.push('Done. Tell me which numbers you heard.');
  report([...lines]);
}
