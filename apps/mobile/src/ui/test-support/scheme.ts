// For light and dark tests: draw a screen once per phone appearance and read one value from each.

import { screen } from '@testing-library/react-native';
import * as RN from 'react-native';
import { StyleSheet, type TextStyle } from 'react-native';

import type { Scheme } from '../../theme';

type Node = ReturnType<typeof screen.getByText>;

export async function inBothSchemes<T>(show: () => unknown, read: () => T | Promise<T>): Promise<Record<Scheme, T>> {
  const spy = jest.spyOn(RN, 'useColorScheme');
  try {
    const result = {} as Record<Scheme, T>;
    for (const scheme of ['light', 'dark'] as const) {
      spy.mockReturnValue(scheme);
      await show();
      result[scheme] = await read();
      await screen.unmount();
    }
    return result;
  } finally {
    spy.mockRestore();
  }
}

export const colourOf = (node: Node) => (StyleSheet.flatten(node.props.style) as TextStyle).color;
