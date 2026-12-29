import { useEffect, useRef, useState } from 'react';
import { SongAudio } from '../../modules/song-audio';
import { heardLevel, startLoudWatch } from '../core/levels';
import { nextMeter, SILENT_METER, type MeterState } from '../core/meters';

/**
 * How loud the guitar is as it comes in, before its amp, while `on` (the tuner has to be listening too, which is what the engine
 * sends it with), and whether it was too loud a moment ago (`heardLevel`).
 */
export function useGuitarLevel(on: boolean): { meter: MeterState; tooLoud: boolean } {
  const [state, setState] = useState({ meter: SILENT_METER, tooLoud: false });
  const watch = useRef(startLoudWatch(0));
  useEffect(() => {
    if (!on || !SongAudio) return;
    watch.current = startLoudWatch(Date.now() / 1000);
    const sub = SongAudio.addListener('onGuitarLevel', ({ level }) => {
      const now = Date.now() / 1000;
      const heard = heardLevel(watch.current, level, now);
      watch.current = heard.watch;
      setState((was) => ({ meter: nextMeter(was.meter, level, now), tooLoud: heard.warn }));
    });
    return () => {
      sub.remove();
      setState({ meter: SILENT_METER, tooLoud: false });
    };
  }, [on]);
  return state;
}
