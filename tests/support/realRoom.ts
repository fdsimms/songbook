import type { Clip, RecordedRoom, Song, Take, Track } from '../../src/core/types';
import { newSong, newTrack } from '../../src/core/song';

const T0 = new Date(2026, 11, 24, 12);

/** A room 10 seconds of the take `vox` was played in, `times` through. */
export const recordedRoom = (id = 'stair', name = 'Stairwell', times = 3): RecordedRoom => ({
  id,
  name,
  recordedAt: T0.toISOString(),
  parts: [{ takeId: 'vox', from: 0, to: 10, at: 0, file: 'audio/vox.m4a', db: 0 }],
  ring: 3,
  passes: Array.from({ length: times }, (_, i) => ({ file: `rooms/${id}-${i + 1}.m4a`, start: 0.6, db: 0 })),
});

/** A song whose one track, the Vocal `v`, plays 10 seconds through a stairwell. */
export function songInARoom(more: Partial<Track> = {}): Song {
  const take: Take = { id: 'vox', file: 'audio/vox.m4a', name: 'vox', duration: 60, recordedAt: T0.toISOString(), starred: false, note: '' };
  const clip: Clip = { id: 'a', takeId: 'vox', start: 0, offset: 0, length: 10 };
  const track: Track = { ...newTrack('Vocal', T0), id: 'v', clips: [clip], rooms: [recordedRoom()], room: { on: true, amount: 0.5, times: 1, roomId: 'stair' }, ...more };
  return { ...newSong('Porch Light', T0), takes: [take], tracks: [track] };
}
