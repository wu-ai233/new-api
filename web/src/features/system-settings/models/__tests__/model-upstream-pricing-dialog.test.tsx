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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ModelUpstreamPricingDialog } from '../model-upstream-pricing-dialog'

const getUpstreamChannels = vi.hoisted(() => vi.fn())
const fetchUpstreamRatios = vi.hoisted(() => vi.fn())

vi.mock('@/features/system-settings/api', () => ({
  getUpstreamChannels,
  fetchUpstreamRatios,
}))

let client: QueryClient | undefined

beforeEach(() => {
  getUpstreamChannels.mockResolvedValue({
    success: true,
    message: '',
    data: [
      { id: 7, name: 'relay', base_url: 'https://relay.example', endpoint: '' },
    ],
  })
  fetchUpstreamRatios.mockResolvedValue({
    success: true,
    message: '',
    data: {
      differences: {},
      prices: {
        'deepseek-v4': {
          current: {},
          upstreams: {
            'relay /api/pricing': { model_ratio: 0.5, completion_ratio: 2 },
            'relay /api/ratio_config': {
              billing_expr: 'tier("std", p * 3.65 + c * 10.95)',
            },
          },
        },
      },
      test_results: [
        { name: 'relay /api/pricing', status: 'success' },
        { name: 'relay /api/ratio_config', status: 'success' },
      ],
    },
  })
})

afterEach(() => {
  client?.clear()
  vi.clearAllMocks()
})

function renderDialog(onApply = vi.fn()) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ModelUpstreamPricingDialog
        open
        onOpenChange={() => undefined}
        modelName='deepseek-v4'
        onApply={onApply}
      />
    </QueryClientProvider>
  )
  return { onApply }
}

describe('ModelUpstreamPricingDialog', () => {
  it('requests every price route by leaving the endpoint blank', async () => {
    const user = userEvent.setup()
    renderDialog()

    await waitFor(() => expect(getUpstreamChannels).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Fetch' }))

    await waitFor(() => expect(fetchUpstreamRatios).toHaveBeenCalled())
    expect(fetchUpstreamRatios.mock.calls[0][0].upstreams[0].endpoint).toBe('')
  })

  it('lists every dataset the upstream served for the model', async () => {
    const user = userEvent.setup()
    renderDialog()

    await waitFor(() => expect(getUpstreamChannels).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Fetch' }))

    expect(await screen.findByText('relay /api/pricing')).toBeInTheDocument()
    expect(screen.getByText('relay /api/ratio_config')).toBeInTheDocument()
  })

  it('hands the chosen dataset to the caller', async () => {
    const user = userEvent.setup()
    const { onApply } = renderDialog()

    await waitFor(() => expect(getUpstreamChannels).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Fetch' }))
    await screen.findByText('relay /api/ratio_config')

    await user.click(
      screen.getByRole('checkbox', { name: /relay \/api\/ratio_config/ })
    )
    await user.click(
      screen.getByRole('button', { name: 'Apply selected pricing' })
    )

    expect(onApply).toHaveBeenCalledWith({
      billing_expr: 'tier("std", p * 3.65 + c * 10.95)',
    })
  })

  it('reports a model the upstream does not price at all', async () => {
    const user = userEvent.setup()
    fetchUpstreamRatios.mockResolvedValue({
      success: true,
      message: '',
      data: { differences: {}, prices: {}, test_results: [] },
    })
    renderDialog()

    await waitFor(() => expect(getUpstreamChannels).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Fetch' }))

    expect(
      await screen.findByText(
        'No upstream route returned pricing for this model.'
      )
    ).toBeInTheDocument()
  })

  it('applies the exact amount typed into an upstream price field', async () => {
    const user = userEvent.setup()
    const { onApply } = renderDialog()

    await waitFor(() => expect(getUpstreamChannels).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: 'Fetch' }))
    await user.click(
      screen.getByRole('checkbox', { name: 'relay /api/pricing' })
    )
    const input = await screen.findByLabelText('Upstream price Input')
    // The selected dataset quotes 0.5 per million tokens, shown as its input
    // price of 1.
    expect(input).toHaveValue('1')

    // Typing must not lose the prefix: the box shows the typed amount while it
    // is being entered, because the row keeps its own value as the row's state.
    await user.clear(input)
    await user.type(input, '1.5')
    expect(input).toHaveValue('1.5')

    await user.click(
      screen.getByRole('button', { name: 'Apply selected pricing' })
    )
    expect(onApply).toHaveBeenCalledWith({
      model_ratio: 1.5,
      completion_ratio: 2,
    })
  })
})
