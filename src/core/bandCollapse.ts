/**
 * When a song's header (`SongHeader`) folds its title into the button row (src/ui/ScreenHeader.tsx) while a
 * pane scrolls. The two thresholds differ so the band doesn't flicker at the edge, and folding needs
 * room left to scroll: folding gives the pane `BAND_SAVES` more height, and a pane that then fits
 * entirely would snap back to the top, unfold, and start again.
 */
export const BAND_FOLD_AT = 48;
export const BAND_UNFOLD_AT = 16;
/** About how much taller the pane gets when the band folds (the title row it gives up). */
export const BAND_SAVES = 54;

export function bandFolded(was: boolean, y: number, contentHeight: number, viewHeight: number): boolean {
  // Past either end the pane is rubber-banding. Folding or unfolding then resizes the pane under the
  // bounce, which reads as a second jolt, so the band stays as it is until the scroll comes back in range.
  if (y < 0 || y > Math.max(0, contentHeight - viewHeight)) return was;
  if (was) return y > BAND_UNFOLD_AT;
  return y > BAND_FOLD_AT && contentHeight - viewHeight > BAND_FOLD_AT + BAND_SAVES;
}
