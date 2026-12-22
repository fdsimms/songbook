import React from 'react';
import { Field } from './kit';
import { useNameInput } from './useNameInput';

/** A Name field for something that always has a name (`useNameInput`). Give it a `key` of what it names. */
export function NameField({ value, onName, ...input }: { value: string; onName: (name: string) => void } & Pick<React.ComponentProps<typeof Field>, 'placeholder' | 'autoCapitalize'>) {
  return <Field label="Name" returnKeyType="done" {...input} {...useNameInput(value, onName)} />;
}
