import { useEffect, useState } from 'react';
import { SongAudio, type AirPlayReport } from '../../modules/song-audio';

const OFF: AirPlayReport = { airplay: false, name: '' };

/** Whether the sound goes to an AirPlay speaker now, and its name; follows the output as it changes. */
export function useAirPlay(): AirPlayReport {
  const [report, setReport] = useState<AirPlayReport>(() => SongAudio?.airPlay() ?? OFF);
  useEffect(() => {
    if (!SongAudio) return;
    setReport(SongAudio.airPlay());
    const sub = SongAudio.addListener('onRoute', setReport);
    return () => sub.remove();
  }, []);
  return report;
}
