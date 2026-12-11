/**
 * Where `Text` and `TextInput` live, for src/ui/AppFont.tsx to put its wrappers in their place: on the
 * phone, the `react-native` module object itself. The web preview's is textModules.web.ts.
 */
export function textModules(): { name: 'Text' | 'TextInput'; module: Record<string, unknown>; key: string; render?: true }[] {
  // `require`, not `import * as`: the namespace import is a copy, and what's patched must be the module's own object.
  const RN = require('react-native') as Record<string, unknown>;
  return [
    { name: 'Text', module: RN, key: 'Text' },
    { name: 'TextInput', module: RN, key: 'TextInput' },
  ];
}
