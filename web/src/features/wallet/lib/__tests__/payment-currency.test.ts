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
import { expect, test } from 'vitest'

import { formatPaymentCurrency } from '../format'

test.each([
  [1, '¥', '¥1'],
  [7.3, '¥', '¥7.3'],
  [0.5, '¥', '¥0.5'],
  [99.99, '$', '$99.99'],
  [1234.5, '$', '$1,234.5'],
])(
  'a payment amount of %s is shown with the %s symbol',
  (amount, symbol, expected) => {
    expect(formatPaymentCurrency(amount, symbol)).toBe(expected)
  }
)

test('an unparsable payment amount stays a placeholder without a symbol', () => {
  expect(formatPaymentCurrency('not-a-number', '¥')).toBe('-')
})
