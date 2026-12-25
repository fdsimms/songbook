import React from 'react';
import { Alert } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { useApp } from '../state/AppState';
import { NO_MICROPHONE } from '../state/useTransport';
import { Switch } from './kit';

/** Listen while the song plays, in Settings and in its search result. It needs the microphone, which is asked for here and not as the next song plays; it stays off when that's refused. */
export function ListenSwitch() {
  const { settings, updateSettings } = useApp();
  const turn = async (listen: boolean) => {
    if (listen && SongAudio && !(await SongAudio.requestMicrophone().catch(() => false))) return Alert.alert("Couldn't turn this on", NO_MICROPHONE);
    void updateSettings({ listen });
  };
  return <Switch value={settings.listen} onValueChange={(on) => void turn(on)} accessibilityLabel="Listen while the song plays" />;
}
