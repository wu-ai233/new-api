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
import { renderHook } from '@testing-library/react'
import i18next from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'

import { useUserDisplay } from '../use-user-display'

function userWithGroup(group: string) {
  return {
    id: 1,
    username: 'alice',
    role: 1,
    group,
  }
}

describe('useUserDisplay group label', () => {
  beforeAll(() => {
    i18next.addResourceBundle('en', 'translation', {
      'Default group': 'Default group',
      User: 'User',
    })
  })

  it('shows the translated label for the built-in default group', () => {
    const { result } = renderHook(() => useUserDisplay(userWithGroup('default')))
    expect(result.current.groupLabel).toBe('Default group')
  })

  it('keeps a custom group name because that key belongs to the administrator', () => {
    const { result } = renderHook(() =>
      useUserDisplay(userWithGroup('my-custom-group'))
    )
    expect(result.current.groupLabel).toBe('my-custom-group')
  })

  it('reports an empty group label when the user has no group', () => {
    const { result } = renderHook(() => useUserDisplay(null))
    expect(result.current.groupLabel).toBe('')
  })
})
