import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AirPlayPicker } from '../../../modules/song-audio';
import { Button } from '../kit';

/**
 * Opens iOS's list of AirPlay speakers. The button is the app's (so it matches Share beside it); over it sits
 * Apple's route picker drawn invisibly, which is what opens the list. Nothing on the web preview, which has
 * no speakers to pick. Off while recording: moving the sound to another output stops a recording
 * (`StopReason` 'route'), so the list isn't offered until it's finished.
 */
export function AirPlayButton({ disabled }: { disabled: boolean }) {
  if (!AirPlayPicker) return null;
  return (
    <View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Button title="AirPlay" icon="airplayaudio" small disabled={disabled} onPress={() => {}} />
      </View>
      {disabled ? null : <AirPlayPicker accessible accessibilityRole="button" accessibilityLabel="AirPlay" style={StyleSheet.absoluteFill} />}
    </View>
  );
}
