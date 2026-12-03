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
import { type ReactNode, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

const translate = vi.hoisted(() => vi.fn((key: string) => key))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate }),
}))

vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => <button type='button'>language</button>,
}))

vi.mock('@/components/notification-popover', () => ({
  NotificationPopover: (props: {
    className?: string
    open?: boolean
    onOpenChange: (open: boolean) => void
  }) => (
    <button
      type='button'
      className={props.className}
      data-expanded={String(Boolean(props.open))}
      onClick={() => props.onOpenChange(!props.open)}
    >
      notifications
    </button>
  ),
}))

vi.mock('@/components/profile-dropdown', () => ({
  ProfileDropdown: () => <button type='button'>profile</button>,
}))

vi.mock('@/components/search', () => ({
  Search: () => <button type='button'>search</button>,
}))

vi.mock('@/components/layout/components/system-brand', () => ({
  SystemBrand: () => null,
}))

vi.mock('@/components/layout/components/top-nav', () => ({
  TopNav: () => null,
}))

vi.mock('@/features/system-update/system-update-action', () => ({
  SystemUpdateAction: () => null,
}))

// Mirrors the real hook so the mocked bell can report its own open state.
vi.mock('@/hooks/use-notifications', () => ({
  useNotifications: () => {
    const [open, setOpen] = useState(false)
    return {
      popoverOpen: open,
      setPopoverOpen: (next: boolean) => setOpen(next),
      unreadCount: 0,
      activeTab: 'notice',
      setActiveTab: () => undefined,
      notice: '',
      announcements: [],
      loading: false,
    }
  },
}))

vi.mock('@/hooks/use-top-nav-links', () => ({
  useTopNavLinks: () => [],
}))

vi.mock('@/components/ui/sidebar', () => ({
  SidebarTrigger: () => <button type='button'>sidebar</button>,
}))

vi.mock('@/components/ui/sheet', () => {
  const Sheet = (props: { open?: boolean; children?: ReactNode }) => (
    <div data-testid='sheet' data-open={String(Boolean(props.open))}>
      {props.children}
    </div>
  )
  const Passthrough = (props: { children?: ReactNode }) => (
    <div>{props.children}</div>
  )
  return {
    Sheet,
    SheetTrigger: (props: { children?: ReactNode }) => (
      <div data-testid='sheet-trigger'>{props.children}</div>
    ),
    SheetContent: (props: { children?: ReactNode }) => (
      <div data-testid='drawer-notifications'>{props.children}</div>
    ),
    SheetHeader: Passthrough,
    SheetFooter: Passthrough,
    SheetTitle: Passthrough,
    SheetDescription: Passthrough,
  }
})

vi.mock('@/context/direction-provider', () => ({
  useDirection: () => ({ resetDir: () => undefined }),
}))

vi.mock('@/context/layout-provider', () => ({
  useLayout: () => ({ resetLayout: () => undefined }),
}))

vi.mock('@/context/theme-customization-provider', () => ({
  useThemeCustomization: () => ({
    defaults: { preset: 'default' },
    customization: { preset: 'default' },
    setPreset: () => undefined,
    resetCustomization: () => undefined,
  }),
}))

vi.mock('@/context/theme-provider', () => ({
  useTheme: () => ({ resetTheme: () => undefined }),
}))

vi.mock('@/components/ui/sidebar', () => ({
  SidebarTrigger: () => <button type='button'>sidebar</button>,
  useSidebar: () => ({ setOpen: () => undefined }),
}))

vi.mock('@/components/layout/components/header', () => ({
  Header: (props: { children?: ReactNode }) => (
    <header>{props.children}</header>
  ),
}))

import { AppHeader } from '../components/app-header'

describe('app header actions', () => {
  it('keeps search, notifications, language and the avatar in the phone row', () => {
    render(<AppHeader />)

    expect(screen.getByRole('button', { name: 'search' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'profile' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'language' })).toBeVisible()
    // The bell is important enough to stay in the row at every width; only the
    // theme palette collapses into the compact phone button.
    const bell = screen.getByRole('button', { name: 'notifications' })
    expect(bell).toBeVisible()
    expect(bell.className).not.toMatch(/hidden/)
    // The theme drawer only holds appearance settings now; the bell no longer
    // hides inside it.
    expect(screen.getByTestId('sheet')).not.toHaveTextContent('notifications')
    const mobileSettings = screen.getByLabelText('Open theme settings')
    expect(mobileSettings).toHaveClass('sm:hidden')
  })

  it('opens the notification panel from the single header bell', async () => {
    const user = userEvent.setup()
    render(<AppHeader />)

    const bell = screen.getByRole('button', { name: 'notifications' })
    expect(bell).toHaveAttribute('data-expanded', 'false')

    await user.click(bell)

    await waitFor(() => expect(bell).toHaveAttribute('data-expanded', 'true'))
  })

  it('opens the theme drawer from the mobile settings button', async () => {
    const user = userEvent.setup()
    render(<AppHeader />)

    const sheet = screen.getByTestId('sheet')
    expect(sheet).toHaveAttribute('data-open', 'false')

    await user.click(screen.getByLabelText('Open theme settings'))

    await waitFor(() => expect(sheet).toHaveAttribute('data-open', 'true'))
  })
})
