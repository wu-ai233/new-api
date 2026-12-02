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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { ModelPricingPanel } from '../model-pricing-panel'

const clients: QueryClient[] = []

const pricingEnvelope = {
  success: true,
  data: {
    entries: [
      {
        model_name: 'deepseek-v4',
        version: 'v1',
        configured: {},
        effective: {},
      },
    ],
    options: {},
    empty_version: 'empty',
  },
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({
    auth: {
      ...useAuthStore.getState().auth,
      user: { id: 1, username: 'admin', role: ROLE.SUPER_ADMIN, group: '' },
    },
  })
  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === '/api/option/model_pricing') {
      return { data: pricingEnvelope }
    }
    if (url === '/api/ratio_sync/channels') {
      return {
        data: {
          success: true,
          message: '',
          data: [
            { id: 7, name: 'relay', base_url: 'https://relay', endpoint: '' },
          ],
        },
      }
    }
    return { data: { success: true, data: [] } }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  clients.splice(0).forEach((client) => client.clear())
  localStorage.clear()
})

function upstreamCard(source: string): HTMLElement {
  const card = screen.getByText(source).closest('[data-upstream-card]')
  if (!(card instanceof HTMLElement)) throw new Error(`No card for ${source}`)
  return card
}

function renderPanel() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  return render(
    <QueryClientProvider client={client}>
      <ModelPricingPanel modelName='deepseek-v4' />
    </QueryClientProvider>
  )
}

it('writes the chosen upstream dataset into the editor and saves it', async () => {
  const post = vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
    if (url === '/api/ratio_sync/channels') {
      return {
        data: {
          success: true,
          message: '',
          data: [
            { id: 7, name: 'relay', base_url: 'https://relay', endpoint: '' },
          ],
        },
      }
    }
    if (url === '/api/ratio_sync/fetch') {
      return {
        data: {
          success: true,
          message: '',
          data: {
            differences: {},
            prices: {
              'deepseek-v4': {
                current: {},
                upstreams: { 'relay /api/pricing': { model_price: 3.5 } },
              },
            },
            test_results: [{ name: 'relay /api/pricing', status: 'success' }],
          },
        },
      }
    }
    return { data: { success: true, data: {} } }
  })
  const patch = vi
    .spyOn(api, 'patch')
    .mockResolvedValue({ data: { success: true } })
  const user = userEvent.setup()
  renderPanel()

  await user.click(
    await screen.findByRole('button', { name: 'Fetch upstream pricing' })
  )
  await user.click(screen.getByRole('button', { name: 'Fetch' }))
  await screen.findByText('relay /api/pricing')
  await user.click(
    screen.getByRole('button', { name: 'Apply selected pricing' })
  )

  // The imported fixed price now fills the editor, so the administrator can
  // save it through the normal path.
  await waitFor(() =>
    expect(screen.getByPlaceholderText('0.01')).toHaveValue('3.5')
  )
  await user.click(screen.getByRole('button', { name: 'Save model prices' }))

  await waitFor(() => expect(patch).toHaveBeenCalled())
  const payload = patch.mock.calls[0][1] as {
    changes: { pricing: Record<string, unknown> }[]
  }
  expect(payload.changes[0].pricing.ModelPrice).toBe(3.5)
  expect(post).toHaveBeenCalled()
})

it('keeps an imported upstream ratio editable as a concrete base price', async () => {
  vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
    if (url !== '/api/ratio_sync/fetch') {
      return { data: { success: true, data: {} } }
    }
    return {
      data: {
        success: true,
        message: '',
        data: {
          differences: {},
          prices: {
            'deepseek-v4': {
              current: {},
              upstreams: {
                'relay /api/ratio_config': {
                  model_ratio: 1.5,
                  completion_ratio: 2,
                  cache_ratio: 0.5,
                },
              },
            },
          },
          test_results: [
            { name: 'relay /api/ratio_config', status: 'success' },
          ],
        },
      },
    }
  })
  const patch = vi
    .spyOn(api, 'patch')
    .mockResolvedValue({ data: { success: true } })
  const user = userEvent.setup()
  renderPanel()

  await user.click(
    await screen.findByRole('button', { name: 'Fetch upstream pricing' })
  )
  await user.click(screen.getByRole('button', { name: 'Fetch' }))
  await screen.findByText('relay /api/ratio_config')
  await user.click(
    screen.getByRole('button', { name: 'Apply selected pricing' })
  )

  expect(await screen.findByLabelText('Input price')).toBeVisible()
  expect(screen.getByLabelText('Input price')).toHaveValue('1.5')
  const completionFields = screen.getAllByLabelText('Completion price')
  expect(
    completionFields.some((field) => (field as HTMLInputElement).value === '3')
  ).toBe(true)

  // Editing the imported price is a normal form change, and saving applies the
  // edited amount rather than the raw upstream ratio.
  const input = screen.getByLabelText('Input price')
  await user.clear(input)
  await user.type(input, '2.25')
  await user.click(screen.getByRole('button', { name: 'Save model prices' }))

  await waitFor(() => expect(patch).toHaveBeenCalled())
  const payload = patch.mock.calls[0][1] as {
    changes: { pricing: Record<string, unknown> }[]
  }
  expect(payload.changes[0].pricing.ModelRatio).toBeCloseTo(1.125)
})

it('applies an editable multiplier to imported prices and keeps manual edits', async () => {
  vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
    if (url !== '/api/ratio_sync/fetch') {
      return { data: { success: true, data: {} } }
    }
    return {
      data: {
        success: true,
        message: '',
        data: {
          differences: {},
          prices: {
            'deepseek-v4': {
              current: {},
              upstreams: {
                'relay /api/ratio_config': {
                  model_ratio: 1.5,
                  completion_ratio: 2,
                },
                'relay /api/pricing': { model_price: 3.5 },
              },
            },
          },
          test_results: [
            { name: 'relay /api/ratio_config', status: 'success' },
            { name: 'relay /api/pricing', status: 'success' },
          ],
        },
      },
    }
  })
  const patch = vi
    .spyOn(api, 'patch')
    .mockResolvedValue({ data: { success: true } })
  const user = userEvent.setup()
  renderPanel()

  await user.click(
    await screen.findByRole('button', { name: 'Fetch upstream pricing' })
  )
  await user.click(screen.getByRole('button', { name: 'Fetch' }))
  await screen.findByText('relay /api/pricing')

  // Every price starts at the upstream quote, which matches the default
  // multiplier of 1 for a site without its own pricing currency.
  expect(screen.getByText('Per-request')).toBeVisible()
  const multiplier = screen.getByLabelText('Multiplier')
  await user.clear(multiplier)
  await user.type(multiplier, '2')
  await user.click(
    screen.getByRole('button', { name: 'Apply multiplier (× 2)' })
  )

  // A hand-edited amount survives a later multiplier pass, while untouched
  // sources still follow the multiplier.
  const input = screen.getByLabelText('Upstream price Input')
  await user.clear(input)
  await user.type(input, '5{Enter}')
  await user.clear(multiplier)
  await user.type(multiplier, '3')
  await user.click(
    screen.getByRole('button', { name: 'Apply multiplier (× 3)' })
  )
  // The fixed price keeps its hand edit of 5 and only follows the last
  // multiplier pass, so it ends at 5 x 2 x 3 divided by the 3x correction.
  expect(upstreamCard('relay /api/pricing')).toHaveTextContent('$10.5')
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Apply selected pricing',
    })
  )

  expect(
    await screen.findByRole('textbox', { name: 'Input price' })
  ).toHaveValue('4.5')
  await user.click(screen.getByRole('button', { name: 'Save model prices' }))
  await waitFor(() => expect(patch).toHaveBeenCalled())
  const payload = patch.mock.calls[0][1] as {
    changes: { pricing: Record<string, unknown> }[]
  }
  expect(payload.changes[0].pricing.ModelRatio).toBeCloseTo(4.5)
})
