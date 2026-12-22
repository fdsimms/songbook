import { useRef, useState } from 'react';
import { nameTyped } from '../core/song';

/**
 * The props of a field that renames something which always has a name (a take, a track, a section, a
 * setlist). The field can be emptied to type a new name, but a blank one is never saved: the name it had
 * when the field was tapped stays until something is typed, and shows again if the field is left empty.
 * Give the field a `key` of what it names, so one name is never put back on another.
 */
export function useNameInput(value: string, onName: (name: string) => void) {
  const before = useRef(value);
  // The name standing in for the empty field: a name set some other way (a chip under it) shows at once.
  const [emptied, setEmptied] = useState<string | null>(null);
  return {
    value: emptied === value ? '' : value,
    onFocus: () => {
      before.current = value;
    },
    onChangeText: (typed: string) => {
      const name = nameTyped(typed, before.current);
      setEmptied(typed.trim() ? null : name);
      onName(name);
    },
    onBlur: () => setEmptied(null),
  };
}
