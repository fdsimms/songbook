import { useWindowDimensions } from 'react-native';
import { useTextScale } from '../AppFont';

/** Below this many points across, measured in text of the ordinary size, a row of the Guitar tab has to leave something out. */
const TIGHT = 260;

/** Whether there's little room for words: a narrow phone with the text set large. */
export function useTightForWords(): boolean {
  return useWindowDimensions().width / useTextScale() < TIGHT;
}
