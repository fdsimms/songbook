import { noteFileOf, serializeNote, type RecordingTarget } from '../core/recovery';
import type { Storage } from './storage';

/**
 * Keeps a note beside the recording the engine has just started, saying where it is headed, so a
 * recording cut off by a crash or a dead battery is found again in the right place on the next launch
 * (`Library.rescueRecordings`). Best effort: without the note the recording still comes back, in the
 * rummage bin.
 */
export async function noteRecording(storage: Storage | null, path: string, target: RecordingTarget): Promise<void> {
  if (!storage) return;
  await storage.files.writeText(noteFileOf(path), serializeNote(target, new Date())).catch(() => undefined);
}
