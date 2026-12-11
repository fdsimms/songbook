/**
 * The web preview's `Text` and `TextInput`. Its bundle exports every module with getters that can't be
 * replaced, so `render: true` has AppFont wrap the component's own render function instead (each is a
 * forwardRef, whose `render` React calls for every draw).
 */
export function textModules(): { name: 'Text' | 'TextInput'; module: Record<string, unknown>; key: string; render?: true }[] {
  return [
    { name: 'Text', module: require('react-native-web/dist/exports/Text') as Record<string, unknown>, key: 'default', render: true },
    { name: 'TextInput', module: require('react-native-web/dist/exports/TextInput') as Record<string, unknown>, key: 'default', render: true },
  ];
}
