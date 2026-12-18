import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Avatar, PersonLink, ProfileOpenerProvider } from './index.js';

describe('open a profile from any photo or name', () => {
  it('a photo and a name open that person (click, Enter, Space)', async () => {
    const open = vi.fn();
    render(
      <ProfileOpenerProvider open={open}>
        <Avatar name="Ravi Kumar" userId="u1" />
        <PersonLink userId="u2" name="Meera Shah" />
      </ProfileOpenerProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: "Open Ravi Kumar's profile" }));
    expect(open).toHaveBeenLastCalledWith('u1');
    const name = screen.getByRole('button', { name: "Open Meera Shah's profile" });
    name.focus();
    await userEvent.keyboard('{Enter}');
    expect(open).toHaveBeenLastCalledWith('u2');
    await userEvent.keyboard(' ');
    expect(open).toHaveBeenCalledTimes(3);
  });

  it('inside something clickable the row keeps its own action', async () => {
    const open = vi.fn();
    const row = vi.fn();
    render(
      <ProfileOpenerProvider open={open}>
        <button type="button" onClick={row}>
          <Avatar name="Ravi Kumar" userId="u1" />
          <PersonLink userId="u1" name="Ravi Kumar" />
        </button>
        <div role="option" aria-selected="false">
          <Avatar name="Asha" profileId="u3" />
        </div>
      </ProfileOpenerProvider>,
    );
    expect(screen.queryByRole('button', { name: /profile/ })).toBeNull();
    await userEvent.click(screen.getAllByText('Ravi Kumar')[1]!);
    expect(row).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('stays plain with no opener, no userId, profile={false} or open=null', () => {
    render(
      <>
        <Avatar name="No Provider" userId="u1" />
        <ProfileOpenerProvider open={() => undefined}>
          <Avatar name="Team Channel" />
          <Avatar name="Me" userId="u2" profile={false} />
          <ProfileOpenerProvider open={null}>
            <PersonLink userId="u3" name="On a call" />
          </ProfileOpenerProvider>
        </ProfileOpenerProvider>
      </>,
    );
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
