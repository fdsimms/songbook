import { Easing, FadeIn, FadeInDown, FadeOut, FadeOutDown, LinearTransition, ZoomIn } from 'react-native-reanimated';

/**
 * How things move, in one place, so a panel, a fold and a message all move alike. Every one of these follows Reduce
 * Motion (Reanimated's builders do by default), so with it on things appear in place.
 *
 * `quick` is for something small changing in place (a segmented control's pill, a fold's contents fading in), `standard`
 * for something that moves across the screen (a panel coming up, the rows under an opened fold making room).
 */
export const duration = { quick: 160, standard: 240 };
export const ease = Easing.out(Easing.cubic);

/** Fading in and out where it stands: a fold's contents, a row of buttons that comes and goes. */
export const appear = FadeIn.duration(duration.quick).easing(ease);
export const disappear = FadeOut.duration(duration.quick).easing(ease);
/** Coming up from below and going back down: a message at the bottom, a panel docked under the timeline. */
export const rise = FadeInDown.duration(duration.standard).easing(ease);
export const sink = FadeOutDown.duration(duration.quick).easing(ease);
/** Growing into place a little past its size and back: only for something earned (a right answer in ear training). */
export const pop = ZoomIn.duration(320).easing(Easing.bezier(0.34, 1.56, 0.64, 1));
/** Moving to a new place when something above it opens or closes, instead of jumping there. */
export const reflow = LinearTransition.duration(duration.standard).easing(ease);
