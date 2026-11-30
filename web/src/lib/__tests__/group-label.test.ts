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
import { describe, expect, it } from 'vitest'

import { getKnownGroupLabelKey } from '../group-label'

describe('getKnownGroupLabelKey', () => {
  it('maps the built-in default group to a translated label', () => {
    expect(getKnownGroupLabelKey('default')).toBe('Default group')
  })

  it('trims surrounding whitespace before matching', () => {
    expect(getKnownGroupLabelKey('  default  ')).toBe('Default group')
  })

  it('returns null for a custom group so its own name stays visible', () => {
    expect(getKnownGroupLabelKey('my-custom-group')).toBeNull()
  })

  it('returns null for a missing or blank group', () => {
    expect(getKnownGroupLabelKey(null)).toBeNull()
    expect(getKnownGroupLabelKey('   ')).toBeNull()
  })
})
