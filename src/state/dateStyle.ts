import { I18nManager, Platform, Settings } from 'react-native';
import { dateStyleFor, setDateStyle } from '../core/dates';

/**
 * Dates in the phone's region, and its clock where the person switched it from the region's own. Imported by the root
 * route before anything is drawn. iOS keeps that switch in every app's defaults under these two names, which Apple
 * doesn't document: where they aren't there, the region's clock is used.
 */
if (Platform.OS === 'ios') {
  const clock = Settings.get('AppleICUForce24HourTime') ? '24' : Settings.get('AppleICUForce12HourTime') ? '12' : null;
  setDateStyle(dateStyleFor(I18nManager.getConstants().localeIdentifier, clock));
}
