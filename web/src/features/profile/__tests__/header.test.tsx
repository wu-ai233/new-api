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
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { profile } from './fixtures'
import { ProfileHeader } from '../components/profile-header'

const translate = vi.hoisted(() => vi.fn())

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate }),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; children: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

function renderHeader(overrides: Partial<typeof profile>) {
  translate.mockImplementation((key: string) =>
    key === 'Default group' ? '默认' : key
  )
  render(
    <ProfileHeader profile={{ ...profile, ...overrides }} loading={false} />
  )
  return screen.getByText(/^@alice$/).closest('.flex-wrap') as HTMLElement
}

afterEach(() => translate.mockReset())

describe('profile header group label', () => {
  it('translates a built-in group name instead of showing the raw key', () => {
    const header = renderHeader({})
    expect(translate).toHaveBeenCalledWith('Default group')
    expect(header).toHaveTextContent('默认')
    expect(header).not.toHaveTextContent('default')
  })

  it('keeps a custom group name exactly as configured', () => {
    const header = renderHeader({ group: 'team_alpha' })
    expect(header).toHaveTextContent('team_alpha')
    expect(translate).not.toHaveBeenCalledWith(expect.stringContaining('team'))
  })
})
