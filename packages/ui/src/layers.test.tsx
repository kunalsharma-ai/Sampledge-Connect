import * as React from 'react';
import { expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { Dialog, DialogContent, closeDialogs, liftOverDialogs } from './index.js';

const layer = (testId: string) => screen.getByTestId(testId).style.zIndex;

it('lifts a window only when a dialog is already open before it', () => {
  const { rerender } = render(<div key="a" data-testid="card" ref={liftOverDialogs} />);
  expect(layer('card')).toBe('');
  rerender(
    <>
      <div role="dialog" data-state="closed" />
      <div key="b" data-testid="card" ref={liftOverDialogs} />
    </>,
  );
  expect(layer('card')).toBe('');
  rerender(
    <>
      <div role="dialog" data-state="open" />
      <div key="c" data-testid="card" ref={liftOverDialogs} />
      <div role="dialog" data-state="open" />
    </>,
  );
  expect(layer('card')).toBe('60');
});

it('closeDialogs closes an open dialog the way its close button does', async () => {
  function Host() {
    const [open, setOpen] = React.useState(true);
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Group info">members</DialogContent>
      </Dialog>
    );
  }
  render(<Host />);
  expect(screen.getByRole('dialog', { name: 'Group info' })).toBeTruthy();
  act(() => closeDialogs());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
