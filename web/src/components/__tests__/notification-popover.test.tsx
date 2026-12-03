/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

import { NotificationPopover } from '../notification-popover'

function Harness(props: { triggerId?: string; panelOpen?: boolean }) {
  const [open, setOpen] = useState(props.panelOpen ?? false)
  return (
    <NotificationPopover
      triggerId={props.triggerId}
      activeTriggerId={open ? props.triggerId : null}
      open={open}
      onOpenChange={setOpen}
      unreadCount={0}
      activeTab='notice'
      onTabChange={() => undefined}
      notice='Scheduled maintenance tonight'
      announcements={[]}
      loading={false}
    />
  )
}

describe('notification popover', () => {
  it('opens the panel when the bell is clicked', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    expect(screen.queryByText('Scheduled maintenance tonight')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Notifications' }))

    await waitFor(() =>
      expect(screen.getByText('Scheduled maintenance tonight')).toBeVisible()
    )
  })

  it('closes the panel from its Close button', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Notifications' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Close' })).toBeVisible()
    )

    await user.click(screen.getByRole('button', { name: 'Close' }))

    await waitFor(() =>
      expect(screen.queryByText('Scheduled maintenance tonight')).toBeNull()
    )
  })

  it('does not render the panel in a bell that did not open it', () => {
    render(
      <NotificationPopover
        triggerId='mobile'
        activeTriggerId='desktop'
        open
        onOpenChange={() => undefined}
        unreadCount={0}
        activeTab='notice'
        onTabChange={() => undefined}
        notice='Scheduled maintenance tonight'
        announcements={[]}
        loading={false}
      />
    )

    expect(screen.getByRole('button', { name: 'Notifications' })).toBeVisible()
    expect(screen.queryByText('Scheduled maintenance tonight')).toBeNull()
  })
})
