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
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import {
  formatBillingCurrencyFromUSD,
  formatCurrencyFromUSD,
  formatQuotaWithCurrency,
  getBillingCurrencySymbol,
  getCurrencyLabel,
} from '@/lib/currency'
import { mapStatusDataToConfig } from '@/lib/status-query'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

/**
 * A CNY-billing site prices directly in CNY: one billing unit equals
 * `quotaPerUnit` quota units and no exchange rate is applied anywhere.
 */

beforeEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

afterEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

describe('CNY billing currency', () => {
  test('maps the deployment billing currency from the status payload', () => {
    const config = mapStatusDataToConfig({ billing_currency: 'CNY' })
    expect(config.currency?.billingCurrency).toBe('CNY')
  })

  test('defaults to USD when the status payload omits the billing currency', () => {
    const config = mapStatusDataToConfig({ system_name: 'site' })
    expect(config.currency?.billingCurrency).toBe('USD')
  })

  test('shows quota in CNY without applying the configured exchange rate', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        billingCurrency: 'CNY',
        quotaDisplayType: 'CNY',
        quotaPerUnit: 1_000_000,
        // A stale rate from an earlier USD deployment must not leak in.
        usdExchangeRate: 7.3,
      },
    })

    expect(formatQuotaWithCurrency(1_000_000)).toBe('¥1')
    expect(formatCurrencyFromUSD(1)).toBe('¥1')
    expect(formatBillingCurrencyFromUSD(2)).toBe('¥2')
    expect(getCurrencyLabel()).toBe('CNY')
  })

  test('keeps billing displays in CNY when the site shows tokens elsewhere', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        billingCurrency: 'CNY',
        quotaDisplayType: 'TOKENS',
        quotaPerUnit: 1_000_000,
      },
    })

    expect(formatBillingCurrencyFromUSD(3)).toBe('¥3')
  })

  test('keeps the display unit tied to CNY when a stored USD mode lingers', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        billingCurrency: 'CNY',
        // A value left over from an earlier USD deployment must not win.
        quotaDisplayType: 'USD',
        quotaPerUnit: 1_000_000,
      },
    })

    expect(getCurrencyLabel()).toBe('CNY')
    expect(formatQuotaWithCurrency(1_000_000)).toBe('¥1')
  })

  test('payment amounts keep the billing symbol even when quota shows tokens', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        billingCurrency: 'CNY',
        quotaDisplayType: 'TOKENS',
        quotaPerUnit: 1_000_000,
      },
    })

    expect(getBillingCurrencySymbol()).toBe('¥')
  })

  test('payment amounts use the dollar symbol on a USD-billing site', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        billingCurrency: 'USD',
        quotaDisplayType: 'USD',
      },
    })

    expect(getBillingCurrencySymbol()).toBe('$')
  })
})
