import * as Font from 'expo-font';

/**
 * The web preview has no fonts built in, so it loads each bundled face under its PostScript name, the
 * name the app asks for (src/core/appearance.ts `resolveFontFace`). The iPhone and Mac builds have them
 * built in from app.json and use `loadFonts.ts`, which does nothing.
 */
const FACES = {
  'Caveat-Regular': require('../../assets/fonts/Caveat_400Regular.ttf'),
  'Caveat-SemiBold': require('../../assets/fonts/Caveat_600SemiBold.ttf'),
  'Caveat-Bold': require('../../assets/fonts/Caveat_700Bold.ttf'),
  'CourierPrime-Regular': require('../../assets/fonts/CourierPrime_400Regular.ttf'),
  'CourierPrime-Bold': require('../../assets/fonts/CourierPrime_700Bold.ttf'),
  'FamiljenGrotesk-Regular': require('../../assets/fonts/FamiljenGrotesk_400Regular.ttf'),
  'FamiljenGrotesk-SemiBold': require('../../assets/fonts/FamiljenGrotesk_600SemiBold.ttf'),
  'FamiljenGrotesk-Bold': require('../../assets/fonts/FamiljenGrotesk_700Bold.ttf'),
  'Inter-Regular': require('../../assets/fonts/Inter_400Regular.ttf'),
  'Inter-SemiBold': require('../../assets/fonts/Inter_600SemiBold.ttf'),
  'Inter-Bold': require('../../assets/fonts/Inter_700Bold.ttf'),
  'Lora-Regular': require('../../assets/fonts/Lora_400Regular.ttf'),
  'Lora-SemiBold': require('../../assets/fonts/Lora_600SemiBold.ttf'),
  'Lora-Bold': require('../../assets/fonts/Lora_700Bold.ttf'),
  'Manrope-Regular': require('../../assets/fonts/Manrope_400Regular.ttf'),
  'Manrope-SemiBold': require('../../assets/fonts/Manrope_600SemiBold.ttf'),
  'Manrope-Bold': require('../../assets/fonts/Manrope_700Bold.ttf'),
  'Nunito-Regular': require('../../assets/fonts/Nunito_400Regular.ttf'),
  'Nunito-SemiBold': require('../../assets/fonts/Nunito_600SemiBold.ttf'),
  'Nunito-Bold': require('../../assets/fonts/Nunito_700Bold.ttf'),
  'SourceSerif4-Regular': require('../../assets/fonts/SourceSerif4_400Regular.ttf'),
  'SourceSerif4-SemiBold': require('../../assets/fonts/SourceSerif4_600SemiBold.ttf'),
  'SourceSerif4-Bold': require('../../assets/fonts/SourceSerif4_700Bold.ttf'),
  'SpaceGrotesk-Regular': require('../../assets/fonts/SpaceGrotesk_400Regular.ttf'),
  'SpaceGrotesk-SemiBold': require('../../assets/fonts/SpaceGrotesk_600SemiBold.ttf'),
  'SpaceGrotesk-Bold': require('../../assets/fonts/SpaceGrotesk_700Bold.ttf'),
};

export async function loadFonts(): Promise<void> {
  await Font.loadAsync(FACES).catch(() => undefined);
}
