import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { SEARCH_MIN, useTextFilter } from '../../lib/text-filter';
import { SearchField } from '../SearchField';

const names = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Worker ${i}` }));
const fields = (w: { name: string }) => [w.name];

function List({ n }: { n: number }) {
  const [items] = useState(() => names(n));
  const filter = useTextFilter(items, fields);
  return (
    <>
      <SearchField filter={filter} placeholder="Name" />
      {filter.shown.map((w) => (
        <Text key={w.name}>{w.name}</Text>
      ))}
    </>
  );
}

describe('SearchField', () => {
  it('is hidden for a short list', async () => {
    await render(<List n={SEARCH_MIN - 1} />);
    expect(screen.queryByPlaceholderText('Name')).toBeNull();
    expect(screen.getAllByText(/Worker/)).toHaveLength(SEARCH_MIN - 1);
  });

  it('narrows a long list as the user types', async () => {
    await render(<List n={SEARCH_MIN + 4} />);
    await fireEvent.changeText(screen.getByPlaceholderText('Name'), 'worker 3');
    expect(screen.getAllByText(/Worker/)).toHaveLength(1);
  });

  it('says so when nothing matches', async () => {
    await render(<List n={SEARCH_MIN + 4} />);
    await fireEvent.changeText(screen.getByPlaceholderText('Name'), 'zzz');
    expect(screen.queryAllByText(/Worker/)).toHaveLength(0);
    expect(screen.getByText('Nothing matches your search.')).toBeTruthy();
  });
});
