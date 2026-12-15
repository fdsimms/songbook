import type { MixFormat, MixLoudness, StemSound } from '../../core/mixdown';

/**
 * The choices for sharing that are kept per device (`Settings.mixLoudness`, `mixFormat`, `stemSound`),
 * offered in the Share panel (src/ui/song/SharePanel.tsx) and in Settings' Sharing group
 * (src/ui/SharingGroup.tsx). One copy, so the two always say the same.
 */

export const LOUDNESS_OPTIONS: { value: MixLoudness; label: string }[] = [
  { value: 'asis', label: 'As mixed' },
  { value: 'streaming', label: 'Streaming' },
  { value: 'loud', label: 'Loud' },
];

export const LOUDNESS_HINT: Record<MixLoudness, string> = {
  asis: 'The tracks as they play, turned down only if they would distort.',
  streaming: 'About as loud as songs on Spotify and Apple Music. The loudest moments are turned down so nothing distorts.',
  loud: 'Louder, for playing next to finished records. The loudest moments are turned down more, so drums lose some punch.',
};

/** WAV says its bit depth: the first thing a mastering engineer or distributor asks (`mixExportFormat`). */
export const FORMAT_OPTIONS: { value: MixFormat; label: string }[] = [
  { value: 'aac', label: 'Smaller (AAC)' },
  { value: 'lossless', label: 'Lossless' },
  { value: 'wav', label: 'WAV 24-bit' },
];

export const STEM_SOUND_OPTIONS: { value: StemSound; label: string }[] = [
  { value: 'mix', label: 'As in the mix' },
  { value: 'dry', label: 'As recorded' },
  { value: 'both', label: 'Both' },
];

export const SOUND_HINT: Record<StemSound, string> = {
  mix: "With each track's volume, left and right, and effects.",
  dry: 'Without volume, left and right, or effects, for mixing somewhere else.',
  both: 'Two files for each track: as in the mix, and as recorded, so whoever opens them can keep your sound or start from the recording.',
};
