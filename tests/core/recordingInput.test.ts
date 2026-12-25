import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/library';
import { splitPasses } from '../../src/core/loop';
import {
  boostable,
  cleanGroups,
  eachInput,
  gainOffered,
  groupLabel,
  groupsRecorded,
  inputCount,
  inputChoiceOf,
  inputGainOf,
  inputInUse,
  inputKindLine,
  inputMeters,
  inputTakeName,
  isArmed,
  missedInputsMessage,
  MOST_INPUTS,
  multiOffered,
  nativeInputOptions,
  neededChannels,
  pairOf,
  parseArmedInputs,
  recordedInputs,
  recordUnprocessed,
  recordingPlan,
  setArmed,
  setInputChoice,
  stereoOffered,
  trackForInput,
  type InputInfo,
} from '../../src/core/recordingInput';
import { placeRecording } from '../../src/core/timeline';

const phone: InputInfo = { uid: 'Built-In Microphone', name: 'iPhone Microphone', kind: 'builtIn', stereo: true, current: false, gainSettable: false, gain: null, channels: 0 };
const headset: InputInfo = { uid: 'Wired', name: 'Headset Microphone', kind: 'headset', stereo: false, current: true, gainSettable: false, gain: null, channels: 0 };
const usb: InputInfo = { uid: 'USB-1', name: 'Scarlett Solo USB', kind: 'usb', stereo: false, current: false, gainSettable: true, gain: 0.7, channels: 2 };

describe('inputInUse', () => {
  it('is the chosen microphone when it is plugged in', () => {
    expect(inputInUse([phone, headset, usb], 'USB-1')).toBe(usb);
  });

  it("falls back to the phone's own choice, then the first listed", () => {
    expect(inputInUse([phone, headset], 'USB-1')).toBe(headset);
    expect(inputInUse([phone, headset], null)).toBe(headset);
    expect(inputInUse([phone, { ...usb, current: false }], null)).toBe(phone);
    expect(inputInUse([], 'USB-1')).toBeNull();
  });
});

describe('stereoOffered', () => {
  it("is only for the iPhone's own microphone, where it can", () => {
    expect(stereoOffered(phone)).toBe(true);
    expect(stereoOffered({ ...phone, stereo: false })).toBe(false);
    expect(stereoOffered({ ...usb, stereo: true })).toBe(false);
    expect(stereoOffered(null)).toBe(false);
  });
});

describe('input level', () => {
  it('is offered only where the phone can set it', () => {
    expect(gainOffered(usb)).toBe(true);
    expect(gainOffered(phone)).toBe(false);
    expect(gainOffered(null)).toBe(false);
  });

  it("is the level set here, or the phone's own", () => {
    expect(inputGainOf({ inputGains: {} }, usb)).toBe(0.7);
    expect(inputGainOf({ inputGains: { 'USB-1': 0.3 } }, usb)).toBe(0.3);
    expect(inputGainOf({ inputGains: {} }, phone)).toBe(1);
  });
});

describe('nativeInputOptions', () => {
  it("tells the engine the choice as it is, '' for the phone's own", () => {
    expect(nativeInputOptions(DEFAULT_SETTINGS)).toEqual({ uid: '', stereo: false, raw: false, gains: {}, channels: 0 });
    expect(nativeInputOptions({ ...DEFAULT_SETTINGS, input: 'USB-1', stereo: true, rawInput: true, inputGains: { 'USB-1': 0.5 } })).toEqual({
      uid: 'USB-1',
      stereo: true,
      raw: true,
      gains: { 'USB-1': 0.5 },
      channels: 0,
    });
  });

  it('asks the interface for as many inputs as the highest one armed, and only for the one chosen', () => {
    const armedInputs = { 'USB-1': [[0], [2, 3]], other: [[5]] };
    expect(nativeInputOptions({ ...DEFAULT_SETTINGS, input: 'USB-1', armedInputs }).channels).toBe(4);
    expect(nativeInputOptions({ ...DEFAULT_SETTINGS, input: null, armedInputs }).channels).toBe(0);
    expect(nativeInputOptions({ ...DEFAULT_SETTINGS, input: 'USB-2', armedInputs }).channels).toBe(0);
  });
});

describe('recordUnprocessed', () => {
  /** An engine that notes what it's asked, in order. */
  function engine() {
    const asked: string[] = [];
    return {
      asked,
      setInputOptions: async (o: { raw: boolean; uid: string }) => void asked.push(`${o.uid} ${o.raw ? 'unprocessed' : 'processed'}`),
      record: async () => {
        asked.push('record');
        return 'file.wav';
      },
    };
  }
  const set = { ...nativeInputOptions(DEFAULT_SETTINGS), uid: 'USB-1' };

  it("records without the phone's processing on the same microphone, and puts the choice back", async () => {
    const e = engine();
    expect(await recordUnprocessed(e, set, e.record)).toBe('file.wav');
    expect(e.asked).toEqual(['USB-1 unprocessed', 'record', 'USB-1 processed']);
  });

  it('asks for all three before anything else can ask for something', () => {
    const e = engine();
    void recordUnprocessed(e, set, e.record);
    e.asked.push('someone else');
    expect(e.asked).toEqual(['USB-1 unprocessed', 'record', 'USB-1 processed', 'someone else']);
  });

  it("puts the choice back when the recording can't start, and says why it couldn't", async () => {
    const e = engine();
    await expect(recordUnprocessed(e, set, () => Promise.reject(new Error('no microphone')))).rejects.toThrow('no microphone');
    expect(e.asked).toEqual(['USB-1 unprocessed', 'USB-1 processed']);
  });

  it('only records when the processing is off already', async () => {
    const e = engine();
    await recordUnprocessed(e, { ...set, raw: true }, e.record);
    expect(e.asked).toEqual(['record']);
  });
});

// ==== Several inputs of an interface at once ====

const four: InputInfo = { ...usb, channels: 4 };

describe('which interfaces offer several inputs', () => {
  it('is a USB or other plugged-in interface that sends two or more', () => {
    expect(multiOffered(four)).toBe(true);
    expect(multiOffered(usb)).toBe(true);
    expect(multiOffered({ ...usb, channels: 1 })).toBe(false);
    expect(multiOffered({ ...usb, channels: 0 })).toBe(false);
    expect(multiOffered({ ...phone, channels: 4 })).toBe(false);
    expect(multiOffered({ ...headset, channels: 2 })).toBe(false);
    expect(multiOffered({ ...usb, kind: 'other' })).toBe(true);
    expect(multiOffered(null)).toBe(false);
  });

  it('offers at most MOST_INPUTS inputs', () => {
    expect(inputCount({ ...usb, channels: 99 })).toBe(MOST_INPUTS);
    expect(inputCount(phone)).toBe(0);
  });
});

describe('arming inputs', () => {
  it('names a single input and a pair', () => {
    expect(groupLabel([2])).toBe('Input 3');
    expect(groupLabel([0, 1])).toBe('Inputs 1 and 2');
  });

  it('arms separate inputs in the interface order', () => {
    let g = setArmed([], [2], true);
    g = setArmed(g, [0], true);
    expect(g).toEqual([[0], [2]]);
    expect(isArmed(g, [2])).toBe(true);
    expect(setArmed(g, [2], false)).toEqual([[0]]);
  });

  it('takes a pair off the separate inputs it covers, and the other way round', () => {
    const separate = setArmed(setArmed([], [0], true), [1], true);
    expect(setArmed(separate, [0, 1], true)).toEqual([[0, 1]]);
    expect(setArmed([[0, 1], [2]], [1], true)).toEqual([[1], [2]]);
    expect(setArmed([[0, 1]], [0, 1], false)).toEqual([]);
  });

  it('reads back only what could have been armed', () => {
    expect(cleanGroups([[1, 2], [0, 1], [0], [3], [3], [], [9, 9], 'x', [-1], [1.5]])).toEqual([[0, 1], [3]]);
    expect(cleanGroups([[0], [5]], 4)).toEqual([[0]]);
    expect(cleanGroups('nope')).toEqual([]);
    expect(parseArmedInputs({ a: [[0], [1]], b: [[1, 2]], c: 5 })).toEqual({ a: [[0], [1]] });
    expect(parseArmedInputs([[0]])).toEqual({});
  });

  it('asks for as many inputs as the highest armed', () => {
    expect(neededChannels([])).toBe(0);
    expect(neededChannels([[0], [2]])).toBe(3);
    expect(neededChannels([[2, 3]])).toBe(4);
  });
});

describe('what a recording from the interface in use is', () => {
  it('is its armed inputs the interface has', () => {
    expect(recordingPlan(four, { 'USB-1': [[0], [2, 3]] }, 'USB-1')).toEqual([[0], [2, 3]]);
    expect(recordingPlan(usb, { 'USB-1': [[0], [2, 3]] }, 'USB-1')).toEqual([[0]]);
  });

  it('is nothing, so the one input as before, with none armed or nothing to arm', () => {
    expect(recordingPlan(four, {}, 'USB-1')).toEqual([]);
    expect(recordingPlan({ ...four, channels: 1 }, { 'USB-1': [[0]] }, 'USB-1')).toEqual([]);
    expect(recordingPlan(phone, { 'Built-In Microphone': [[0]] }, 'Built-In Microphone')).toEqual([]);
    expect(recordingPlan(null, { 'USB-1': [[0]] }, 'USB-1')).toEqual([]);
    expect(recordingPlan(four, { 'USB-1': [[0]] }, 'Wired')).toEqual([]);
    expect(recordingPlan(four, { 'USB-1': [[0]] }, null)).toEqual([]);
  });
});

describe('a finished recording of several inputs', () => {
  const result = {
    path: '/tmp/take-A-ch1.m4a',
    duration: 12,
    firstSampleAt: 2.5,
    inputs: [
      { path: '/tmp/take-A-ch1.m4a', channels: [0] },
      { path: '/tmp/take-A-ch3.m4a', channels: [2] },
      { path: '/tmp/take-A-ch5-6.m4a', channels: [4, 5] },
    ],
  };

  it('is one result per file, the first on the track recorded on and the others on tracks of their own', () => {
    const parts = eachInput(result);
    expect(parts.map((p) => p.result.path)).toEqual(['/tmp/take-A-ch1.m4a', '/tmp/take-A-ch3.m4a', '/tmp/take-A-ch5-6.m4a']);
    expect(parts.map((p) => p.target)).toEqual([
      { track: { kind: 'chosen' }, label: 'Input 1' },
      { track: { kind: 'named', name: 'Input 3' }, label: 'Input 3' },
      { track: { kind: 'named', name: 'Inputs 5 and 6' }, label: 'Inputs 5 and 6' },
    ]);
  });

  it('lines every file up from the same first sample, whatever its input', () => {
    const placed = eachInput(result).map((p) => placeRecording({ firstSampleAt: p.result.firstSampleAt, duration: p.result.duration, from: 4, delay: 0.1 }));
    expect(placed[0]).toEqual({ start: 4, offset: 1.6, length: 10.4 });
    expect(placed[1]).toEqual(placed[0]);
    expect(placed[2]).toEqual(placed[0]);
  });

  it('cuts every file into the same passes of a loop', () => {
    const loop = { start: 8, end: 12 };
    const pieces = eachInput(result).map((p) => splitPasses({ firstSampleAt: p.result.firstSampleAt, duration: p.result.duration, delay: 0.1, loop }));
    expect(pieces[1]).toEqual(pieces[0]);
    expect(pieces[2]).toEqual(pieces[0]);
  });

  it('is a plain recording of one input when the engine reports no inputs', () => {
    const plain = { path: '/tmp/take-B.m4a', duration: 3, firstSampleAt: 0 };
    expect(recordedInputs(plain)).toEqual([{ path: '/tmp/take-B.m4a', channels: [] }]);
    const [only] = eachInput(plain);
    expect(only.target).toEqual({ track: { kind: 'chosen' }, label: null });
    expect(groupsRecorded(plain)).toEqual([]);
  });

  it('keeps a single armed input on the chosen track under the plain take name', () => {
    const one = { path: '/tmp/take-C-ch3.m4a', duration: 3, firstSampleAt: 0, inputs: [{ path: '/tmp/take-C-ch3.m4a', channels: [2] }] };
    const [only] = eachInput(one);
    expect(only.target).toEqual({ track: { kind: 'chosen' }, label: null });
    expect(inputTakeName('Take 4', only.target)).toBe('Take 4');
  });

  it('names each take for its input', () => {
    const [, second] = eachInput(result);
    expect(inputTakeName('Take 4', second.target)).toBe('Take 4, Input 3');
  });

  it('finds the track an earlier recording made for an input, by name', () => {
    const tracks = [{ id: 't1', name: 'Guitar' }, { id: 't2', name: 'Input 3' }];
    expect(trackForInput(tracks, 'Input 3')).toBe('t2');
    expect(trackForInput(tracks, 'Input 4')).toBeNull();
  });

  it('is turned up only when it came from the phone’s own input', () => {
    expect(boostable({ path: 'x' })).toBe(true);
    expect(boostable(result)).toBe(false);
  });
});

describe('when the interface sends fewer inputs than were armed', () => {
  it('says nothing when every armed input was recorded, or none was armed', () => {
    expect(missedInputsMessage([[0], [1]], [[0], [1]])).toBeNull();
    expect(missedInputsMessage([], [])).toBeNull();
  });

  it('names the inputs that were not recorded', () => {
    expect(missedInputsMessage([[0], [2]], [[0]])).toBe("The interface didn't send Input 3, so it isn't recorded.");
    expect(missedInputsMessage([[0], [2], [4, 5]], [[0]])).toBe("The interface didn't send Input 3 and Inputs 5 and 6, so they aren't recorded.");
  });

  it('says so when it fell back to the one input the phone gives', () => {
    expect(missedInputsMessage([[0], [1]], [])).toBe("The interface didn't send separate inputs, so this is recorded from one input only.");
  });
});

describe('the meters while recording', () => {
  it('has one per input, and none for a single input', () => {
    expect(inputMeters(['Input 1', 'Inputs 3 and 4'], [0.5])).toEqual([
      { label: 'Input 1', short: '1', level: 0.5 },
      { label: 'Inputs 3 and 4', short: '3+4', level: 0 },
    ]);
    expect(inputMeters(['Input 1'], [0.5])).toEqual([]);
    expect(inputMeters([], [])).toEqual([]);
  });
});

describe('the line under a microphone', () => {
  it('says what kind it is', () => {
    expect(inputKindLine(phone)).toBe('Built in');
    expect(inputKindLine(headset)).toBe('In wired headphones');
    expect(inputKindLine({ ...usb, channels: 1 })).toBe('USB audio');
  });

  it('counts an interface\'s inputs', () => {
    expect(inputKindLine(usb)).toBe('2 inputs');
    expect(inputKindLine({ ...usb, channels: 4 })).toBe('4 inputs');
  });
});

describe('each input as Off, Mono or a pair', () => {
  it('finds the pair an input is in', () => {
    expect(pairOf(0, 4)).toEqual([0, 1]);
    expect(pairOf(3, 4)).toEqual([2, 3]);
    expect(pairOf(2, 3)).toBeNull();
  });

  it('reads what an input records as', () => {
    const groups = [[0], [2, 3]];
    expect(inputChoiceOf(groups, 0, 4)).toBe('mono');
    expect(inputChoiceOf(groups, 1, 4)).toBe('off');
    expect(inputChoiceOf(groups, 2, 4)).toBe('pair');
    expect(inputChoiceOf(groups, 3, 4)).toBe('pair');
  });

  it('pairs both inputs, taking them off any other group', () => {
    expect(setInputChoice([[0], [1]], 1, 4, 'pair')).toEqual([[0, 1]]);
  });

  it('takes a pair apart when one of its inputs goes mono or off', () => {
    expect(setInputChoice([[0, 1]], 0, 4, 'mono')).toEqual([[0]]);
    expect(setInputChoice([[0, 1], [2]], 1, 4, 'off')).toEqual([[2]]);
  });

  it('leaves the other inputs alone', () => {
    expect(setInputChoice([[2, 3]], 0, 4, 'mono')).toEqual([[0], [2, 3]]);
    expect(setInputChoice([[0], [2, 3]], 0, 4, 'off')).toEqual([[2, 3]]);
  });

  it('offers no pair for a last odd input', () => {
    expect(setInputChoice([], 2, 3, 'pair')).toEqual([]);
    expect(inputChoiceOf([[2]], 2, 3)).toBe('mono');
  });
});
