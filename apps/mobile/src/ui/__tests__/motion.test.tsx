import { render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';

import { ConfirmDialog } from '../ConfirmDialog';
import { Loaded, useNewRows } from '../motion';

const Probe = ({ ids }: { ids: string[] | undefined }) => {
  const isNew = useNewRows(ids);
  return <Text>{(ids ?? []).map((id) => `${id}:${isNew(id)}`).join(' ')}</Text>;
};

describe('useNewRows', () => {
  it('marks only rows that arrive after the list first showed', async () => {
    const view = await render(<Probe ids={['a', 'b']} />);
    expect(screen.getByText('a:false b:false')).toBeTruthy();
    await view.rerender(<Probe ids={['c', 'a', 'b']} />);
    expect(screen.getByText('c:true a:false b:false')).toBeTruthy();
  });

  it('treats a row added to an empty first list as new, and waits while loading', async () => {
    const view = await render(<Probe ids={undefined} />);
    await view.rerender(<Probe ids={[]} />);
    await view.rerender(<Probe ids={['a']} />);
    expect(screen.getByText('a:true')).toBeTruthy();
  });
});

describe('ConfirmDialog motion', () => {
  afterEach(() => jest.restoreAllMocks());
  const dialog = () => (
    <ConfirmDialog visible title="Sign out?" confirmLabel="Yes" cancelLabel="No" onConfirm={jest.fn()} onCancel={jest.fn()} />
  );

  it('fades in by default', async () => {
    await render(dialog());
    expect(screen.getByTestId('confirm-dialog').props.animationType).toBe('fade');
  });

  it('has no animation when the phone removes animations', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(dialog());
    await waitFor(() => expect(screen.getByTestId('confirm-dialog').props.animationType).toBe('none'));
  });
});

describe('Loaded', () => {
  it('shows what took the skeleton\'s place', async () => {
    await render(
      <Loaded>
        <Text>Site A</Text>
        <Text>Site B</Text>
      </Loaded>,
    );
    expect(screen.getByText('Site A')).toBeTruthy();
    expect(screen.getByText('Site B')).toBeTruthy();
  });
});
