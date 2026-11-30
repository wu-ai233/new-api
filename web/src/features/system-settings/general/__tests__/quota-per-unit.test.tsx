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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { PricingSection } from '../pricing-section'

function Fixture() {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      <div ref={setContainer} />
      <SettingsPageProvider actionsContainer={container}>
        <PricingSection
          defaultValues={{
            QuotaPerUnit: 500000,
            USDExchangeRate: 1,
            DisplayInCurrencyEnabled: true,
            DisplayTokenStatEnabled: true,
            general_setting: {
              quota_display_type: 'CNY',
              custom_currency_symbol: '¤',
              custom_currency_exchange_rate: 1,
            },
          }}
        />
      </SettingsPageProvider>
    </>
  )
}

async function renderSettings() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({ component: Fixture }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

function setBillingCurrency(billingCurrency: 'USD' | 'CNY') {
  useSystemConfigStore.getState().setConfig({
    currency: {
      ...DEFAULT_CURRENCY_CONFIG,
      billingCurrency,
      quotaDisplayType: 'CNY',
    },
  })
}

beforeEach(() => {
  vi.spyOn(api, 'put').mockResolvedValue({ data: { success: true } })
})

afterEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  vi.restoreAllMocks()
})

test('a CNY-billing site exposes quota per unit as an editable field', async () => {
  setBillingCurrency('CNY')
  await renderSettings()

  const input = await screen.findByRole('spinbutton', {
    name: 'Quota per 1 CNY',
  })
  expect(input).toBeEnabled()
  expect(input).toHaveValue(500000)
})

test('a CNY-billing site previews how much quota one yuan credits', async () => {
  setBillingCurrency('CNY')
  await renderSettings()

  await screen.findByRole('spinbutton', { name: 'Quota per 1 CNY' })
  expect(
    screen.getByText(/1 CNY = 500,000 quota, so a 10 CNY top-up credits 5,000,000 quota/)
  ).toBeInTheDocument()
})

test('editing quota per unit on a CNY site saves the new value', async () => {
  const user = userEvent.setup()
  setBillingCurrency('CNY')
  await renderSettings()

  const input = (await screen.findByRole('spinbutton', {
    name: 'Quota per 1 CNY',
  })) as HTMLInputElement
  // Selecting the field's value and typing replaces it wholesale; appending
  // after a partial clear would save digits from both values.
  input.focus()
  input.select()
  await user.keyboard('1000000')
  await user.tab()
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))

  await waitFor(() => {
    expect(api.put).toHaveBeenCalledWith('/api/option/', {
      key: 'QuotaPerUnit',
      value: '1000000',
    })
  })
})

test('a USD site keeps quota per unit hidden at the default value', async () => {
  await renderSettings()

  await screen.findByRole('combobox', { name: 'Display Mode' })
  expect(
    screen.queryByRole('spinbutton', { name: 'Quota Per Unit' })
  ).not.toBeInTheDocument()
})
