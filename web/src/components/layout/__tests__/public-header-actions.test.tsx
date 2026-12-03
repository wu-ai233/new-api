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
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PublicHeader } from '../components/public-header'

vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => <button type='button'>language</button>,
}))

vi.mock('@/components/notification-popover', () => ({
  NotificationPopover: () => <button type='button'>notifications</button>,
}))

vi.mock('@/components/theme-switch', () => ({
  ThemeSwitch: () => <button type='button'>theme</button>,
}))

vi.mock('@/components/profile-dropdown', () => ({
  ProfileDropdown: () => <button type='button'>profile</button>,
}))

vi.mock('@/components/layout/components/system-brand', () => ({
  SystemBrand: () => null,
}))

vi.mock('@/features/system-update/system-update-action', () => ({
  SystemUpdateAction: () => null,
}))

vi.mock('@/hooks/use-notifications', () => ({
  useNotifications: () => ({
    popoverOpen: false,
    setPopoverOpen: () => undefined,
    unreadCount: 0,
    activeTab: 'notice',
    setActiveTab: () => undefined,
    notice: null,
    announcements: [],
    loading: false,
  }),
}))

vi.mock('@/hooks/use-top-nav-links', () => ({
  useTopNavLinks: () => [],
}))

vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({
    systemName: 'New API',
    logo: '',
    loading: false,
    logoLoaded: false,
  }),
}))

// Signing in is what makes the header render an avatar, so the test flips it.
const authState = vi.hoisted(() => ({ user: null as { id: number } | null }))

vi.mock('@/stores/auth-store', () => ({
  useAuthStore: () => ({ auth: { user: authState.user } }),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; children?: React.ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
  useNavigate: () => () => undefined,
  useRouterState: () => ({ location: { pathname: '/' } }),
}))

function mobileActions() {
  return screen.getByRole('button', { name: 'Toggle navigation menu' })
    .parentElement as HTMLElement
}

describe('public header mobile actions', () => {
  it('keeps language, theme and notifications reachable beside the menu button', () => {
    render(<PublicHeader />)

    const actions = mobileActions()
    expect(actions).toHaveTextContent('language')
    expect(actions).toHaveTextContent('theme')
    expect(actions).toHaveTextContent('notifications')
  })

  it('keeps the avatar out of the desktop row twice by hiding the mobile row on lg', () => {
    authState.user = { id: 1 }
    try {
      render(<PublicHeader />)

      const avatars = screen.getAllByRole('button', { name: 'profile' })
      expect(avatars).toHaveLength(2)
      // The mobile cluster of compact actions is hidden from lg up, so a
      // desktop view shows exactly one avatar even though both are mounted.
      const mobileCluster = mobileActions().querySelector('.lg\\:hidden')
      expect(mobileCluster).not.toBeNull()
      expect((mobileCluster as HTMLElement).className).toContain('lg:hidden')
      const avatarsInHiddenCluster = avatars.filter((avatar) =>
        (mobileCluster as HTMLElement).contains(avatar)
      )
      expect(avatarsInHiddenCluster).toHaveLength(1)
    } finally {
      authState.user = null
    }
  })

  it('honours the switches that hide each public header action', () => {
    render(
      <PublicHeader showLanguageSwitcher={false} showNotifications={false} />
    )

    const actions = mobileActions()
    expect(actions).not.toHaveTextContent('language')
    expect(actions).not.toHaveTextContent('notifications')
    expect(actions).toHaveTextContent('theme')
  })
})
