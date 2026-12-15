import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AirPlayPicker } from '../../../modules/song-audio';
import { airPlayLabel } from '../../core/output';
import { useAirPlay } from '../../state/useAirPlay';
import { Button } from '../kit';

/**
 * Opens iOS's list of AirPlay speakers. The button is the app's (so it matches Share beside it); over it sits
 * Apple's route picker drawn invisibly, which is what opens the list. Nothing on the web preview, which has
 * no speakers to pick. While the sound is on an AirPlay speaker the button is filled like Snap is on, and
 * says the speaker's name (`airPlayLabel`); the icon alone, in a narrow toolbar, is filled the same way. Off while recording: moving the sound to another output stops a recording
 * (`StopReason` 'route'), so the list isn't offered until it's finished.
 */
export function AirPlayButton({ disabled, iconOnly }: { disabled: boolean; /** The icon alone, for a toolbar with no room for the word; it is still named for VoiceOver. */ iconOnly?: boolean }) {
  const route = useAirPlay();
  if (!AirPlayPicker) return null;
  const label = airPlayLabel(route);
  return (
    <View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Button title={iconOnly ? undefined : label} icon="airplayaudio" small kind={route.airplay ? 'primary' : 'secondary'} disabled={disabled} onPress={() => {}} />
      </View>
      {disabled ? null : <AirPlayPicker accessible accessibilityRole="button" accessibilityLabel={route.airplay ? `AirPlay, playing on ${route.name || 'an AirPlay speaker'}. Choose another speaker.` : 'AirPlay'} style={StyleSheet.absoluteFill} />}
    </View>
  );
}
