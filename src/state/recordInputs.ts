import type { SongAudioNative, StartedRecording as NativeStarted } from '../../modules/song-audio';
import { groupLabel, inputInUse, missedInputsMessage, recordingPlan, type InputGroup } from '../core/recordingInput';
import type { Settings } from '../core/types';

/** What starting a recording left: the file a note of where it is headed goes beside, the name of each input recorded, and anything to tell the person. */
export interface StartedRecording {
  path: string;
  /** One per file when several inputs of an interface are recorded; empty for the one input the phone gives. */
  labels: string[];
  notice: string | null;
}

/**
 * The inputs to record from the interface in use (src/core/recordingInput.ts `recordingPlan`), empty to
 * record the one input the phone gives. The transport starts the engine with the answer
 * (`record`, or `recordInputs` with this), since starting it is where the engine is taken.
 */
export async function inputsToRecord(engine: SongAudioNative, settings: Pick<Settings, 'input' | 'armedInputs'>): Promise<InputGroup[]> {
  return recordingPlan(inputInUse(await engine.inputs().catch(() => []), settings.input), settings.armedInputs, settings.input);
}

/** A recording of several inputs just started: what the engine really sent decides what to say (`missedInputsMessage`), since only it sees the input's format. */
export function startedInputs(asked: InputGroup[], started: NativeStarted): StartedRecording {
  return { path: started.path, labels: started.inputs.map(groupLabel), notice: missedInputsMessage(asked, started.inputs) };
}
