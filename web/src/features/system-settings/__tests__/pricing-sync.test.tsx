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
  act,
  cleanup,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { USD_PRICING_CURRENCY } from '@/features/model-pricing/currency'
import {
  pricingOptions,
  applyPriceSyncSelections,
  pricingValuesByModel,
} from '@/features/model-pricing/pricing'
import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import {
  adjustSyncPrice,
  parseAdjustmentAmount,
} from '../models/upstream-price-adjustment'
import { SyncPriceCell } from '../models/upstream-price-cells'
import { UpstreamRatioSync } from '../models/upstream-ratio-sync'
import {
  getSyncExpressionPricing,
  getSyncPriceLines,
  type PricingSourceSelections,
} from '../models/upstream-ratio-sync-helpers'
import { UpstreamRatioSyncTable } from '../models/upstream-ratio-sync-table'
import type { PricingSyncModels } from '../types'

const expression = 'tier("base", p * 2 + cr * 0 + c * 8)'
const differences = {
  m: {
    model_ratio: {
      current: 0.5,
      upstreams: { upstream: 1 },
      confidence: { upstream: true },
    },
    completion_ratio: {
      current: 2,
      upstreams: { upstream: 4 },
      confidence: { upstream: true },
    },
  },
}
const prices: PricingSyncModels = {
  m: {
    current: { model_ratio: 0.5, completion_ratio: 2, billing_mode: 'ratio' },
    upstreams: {
      upstream: {
        model_ratio: 1,
        completion_ratio: 4,
        cache_ratio: 0,
        billing_mode: 'ratio',
      },
    },
  },
}
function TableFixture(props: { prices: PricingSyncModels }) {
  const [selectedSources, setSelectedSources] =
    useState<PricingSourceSelections>({})
  return (
    <UpstreamRatioSyncTable
      prices={props.prices}
      differences={differences}
      selectedSources={selectedSources}
      isDisabled={false}
      isSyncing={false}
      onSelectPrices={(selections) =>
        setSelectedSources((previous) => ({
          ...previous,
          ...Object.fromEntries(
            selections.map((selection) => [selection.model, selection.source])
          ),
        }))
      }
      onUnselectPrices={(models) =>
        setSelectedSources((previous) =>
          Object.fromEntries(
            Object.entries(previous).filter(
              ([model]) => !models.includes(model)
            )
          )
        )
      }
    />
  )
}
afterEach(() => {
  cleanup()
  useSystemConfigStore
    .getState()
    .setConfig({ currency: DEFAULT_CURRENCY_CONFIG })
})

describe('pricing synchronization', () => {
  it('shows every dollar price inline, including explicit zero cache and audio prices', () => {
    render(<TableFixture prices={prices} />)
    expect(screen.queryAllByText('Model ratio')).toHaveLength(0)
    expect(screen.getAllByText('$2')).toHaveLength(2)
    expect(screen.getByText('$8')).toBeVisible()
    expect(screen.getByText('$0')).toBeVisible()
    expect(screen.getByText('Cache Read')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: /details/i })
    ).not.toBeInTheDocument()
    expect(
      getSyncPriceLines(
        {
          model_ratio: 2,
          audio_ratio: 3,
          audio_completion_ratio: 4,
          image_ratio: 0,
        },
        (key) => key,
        USD_PRICING_CURRENCY,
        (value) => `$${value}`
      )
    ).toEqual([
      { label: 'Input', value: '$4' },
      { label: 'Image input', value: '$0' },
      { label: 'Audio input', value: '$12' },
      { label: 'Audio output', value: '$48' },
    ])
  })

  it('parses expression prices inline while copying the unchanged source expression', async () => {
    render(
      <TableFixture
        prices={{
          m: {
            current: {},
            upstreams: {
              upstream: {
                billing_mode: 'tiered_expr',
                billing_expr: expression,
              },
            },
          },
        }}
      />
    )
    expect(screen.queryByText(expression)).not.toBeInTheDocument()
    expect(screen.getByText('$2')).toBeVisible()
    expect(screen.getByText('$8')).toBeVisible()
    expect(screen.getByText('$0')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Copy billing expression' })
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: /details/i })
    ).not.toBeInTheDocument()
    const user = userEvent.setup()
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await user.click(
      screen.getByRole('button', { name: 'Copy billing expression' })
    )
    expect(copy).toHaveBeenCalledWith(expression)
  })

  it('shows every parsed tier and falls back to the full expression when pricing cannot be parsed safely', () => {
    const tiered =
      'len <= 272000 ? tier("0_272k", p * 2 + cr * 0.2 + cc * 2.5 + cc12h * 5 + c * 12) : tier("272k_plus", p * 4 + cr * 0.4 + cc * 5 + cc12h * 10 + c * 18)'
    const custom = 'tier("custom", p * 2 + c * 8) * max(1, param("factor"))'
    render(
      <TableFixture
        prices={{
          tiered: {
            current: {},
            upstreams: {
              upstream: { billing_mode: 'tiered_expr', billing_expr: tiered },
            },
          },
          custom: {
            current: {},
            upstreams: {
              upstream: { billing_mode: 'tiered_expr', billing_expr: custom },
            },
          },
        }}
      />
    )
    expect(screen.queryByText(tiered)).not.toBeInTheDocument()
    expect(screen.getByText('Full input length <= 272,000')).toBeVisible()
    expect(screen.getByText('272k_plus')).toBeVisible()
    expect(screen.getAllByText('Cache Write (12h)')).toHaveLength(2)
    expect(
      screen.getAllByRole('definition').map((cell) => cell.textContent)
    ).toEqual([
      '$2',
      '$12',
      '$0.2',
      '$2.5',
      '$5',
      '$4',
      '$18',
      '$0.4',
      '$5',
      '$10',
    ])
    expect(screen.getByText(custom)).toBeVisible()
  })

  it('shows an explicit zero price only in the tier that defines it', () => {
    const parsed = getSyncExpressionPricing(
      'len <= 100 ? tier("short", p * 2 + c * 8 + cr * 0) : tier("long", p * 4 + c * 12)',
      (key) => key
    )
    expect(
      parsed?.tiers.map((tier) =>
        tier.lines.filter((line) => line.label === 'Cache Read')
      )
    ).toEqual([[{ label: 'Cache Read', value: '$0' }], []])
  })

  it('updates the tier threshold when the interface language changes', async () => {
    const billingExpr =
      'len <= 272000 ? tier("short", p * 1) : tier("long", p * 2)'
    render(
      <SyncPriceCell
        values={{ billing_mode: 'tiered_expr', billing_expr: billingExpr }}
      />
    )
    const thresholds = {
      en: '272,000',
      zhCN: '272,000',
      zhTW: '272,000',
      fr: '272\u202f000',
      ja: '272,000',
      ru: '272\u00a0000',
      vi: '272.000',
      'invalid locale': (272000).toLocaleString(),
    }
    try {
      for (const [language, threshold] of Object.entries(thresholds)) {
        await act(() => i18next.changeLanguage(language))
        expect(screen.getByText(/^Full input length/).textContent).toBe(
          `Full input length <= ${threshold}`
        )
      }
    } finally {
      await act(() => i18next.changeLanguage('en'))
    }
  })

  it.each([
    'tier("invalid", p * 1e309 + c * 8)',
    'tier("base", p * 2) * (header("speed") == "fast" ? 1e309 : 1)',
    'len <= 100 ? tier("token", p * 2) : tier("request", fixed(0.1))',
    'tier("base", p * 2 + c * 8) * image_count',
  ])(
    'keeps the source when it cannot be quoted per million tokens: %s',
    (source) => {
      expect(getSyncExpressionPricing(source, (key) => key)).toBeNull()
    }
  )

  it('shows a mobile comparison list and preserves source-wide selection', async () => {
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...original(query),
      matches: query === '(max-width: 640px)',
    }))
    render(<TableFixture prices={prices} />)
    const user = userEvent.setup()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText('m')).toBeVisible()
    await user.click(
      screen.getByRole('checkbox', { name: 'Select all prices from upstream' })
    )
    const source = screen.getByRole('checkbox', {
      name: 'Select price for m from upstream',
    })
    expect(source).toBeChecked()
    source.focus()
    await user.keyboard(' ')
    expect(source).not.toBeChecked()
    expect(source).toHaveFocus()
  })

  it('selects one complete source per model and keeps filtered-out selections', async () => {
    const candidates: PricingSyncModels = {
      ...prices,
      z: {
        current: { model_ratio: 1, billing_mode: 'ratio' },
        upstreams: { upstream: { model_price: 0, billing_mode: 'ratio' } },
      },
    }
    candidates.m = {
      ...candidates.m,
      upstreams: {
        ...candidates.m.upstreams,
        alternative: { billing_mode: 'tiered_expr', billing_expr: expression },
      },
    }
    render(<TableFixture prices={candidates} />)
    const user = userEvent.setup()
    const first = screen.getByRole('checkbox', {
      name: 'Select price for m from upstream',
    })
    await user.click(first)
    await user.click(
      screen.getByRole('checkbox', {
        name: 'Select price for m from alternative',
      })
    )
    expect(first).not.toBeChecked()
    expect(
      screen.getByRole('checkbox', {
        name: 'Select price for m from alternative',
      })
    ).toBeChecked()
    await user.click(
      screen.getByRole('checkbox', { name: 'Select all prices from upstream' })
    )
    expect(first).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Select price for z from upstream' })
    ).toBeChecked()
    await user.type(screen.getByRole('textbox', { name: 'Search models' }), 'm')
    await waitFor(() =>
      expect(
        screen.queryByRole('checkbox', {
          name: 'Select price for z from upstream',
        })
      ).not.toBeInTheDocument()
    )
    await user.click(
      screen.getByRole('checkbox', { name: 'Select all prices from upstream' })
    )
    await user.clear(screen.getByRole('textbox', { name: 'Search models' }))
    expect(
      await screen.findByRole('checkbox', {
        name: 'Select price for z from upstream',
      })
    ).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: 'Select price for m from upstream' })
    ).not.toBeChecked()
  })

  it('replaces the selected pricing bundle without mixing legacy fields into expressions', () => {
    const options = pricingOptions({
      ModelRatio: '{"m":1,"untouched":2}',
      CompletionRatio: '{"m":2}',
      CacheRatio: '{"m":0.5}',
    })
    const applied = applyPriceSyncSelections(options, {
      m: {
        billing_mode: 'tiered_expr',
        billing_expr: expression,
        model_ratio: 9,
        model_price: 1,
      },
    })
    expect(pricingValuesByModel(applied).get('m')).toEqual({
      'billing_setting.billing_mode': 'tiered_expr',
      'billing_setting.billing_expr': expression,
    })
    expect(pricingValuesByModel(applied).get('untouched')).toEqual({
      ModelRatio: 2,
    })
    const legacy = applyPriceSyncSelections(applied, {
      m: { model_ratio: 1, completion_ratio: 4, cache_ratio: 0 },
    })
    expect(pricingValuesByModel(legacy).get('m')).toEqual({
      'billing_setting.billing_mode': 'ratio',
      ModelRatio: 1,
      CompletionRatio: 4,
      CacheRatio: 0,
    })
  })

  it('previews the expression, rejects a stale save and reloads before applying without residual ratio differences', async () => {
    let version = 'v1'
    const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/ratio_sync/channels') {
        return {
          data: {
            success: true,
            data: [
              {
                id: 7,
                name: 'Upstream',
                base_url: 'https://example.test',
                type: 1,
                status: 1,
              },
            ],
          },
        }
      }
      return {
        data: {
          success: true,
          data: {
            entries: [
              {
                model_name: 'm',
                version,
                configured: { ModelRatio: 1, CompletionRatio: 2 },
                effective: { ModelRatio: 1, CompletionRatio: 2 },
              },
            ],
            empty_version: 'empty',
            options: pricingOptions({
              ModelRatio: '{"m":1,"untouched":2}',
              CompletionRatio: '{"m":2}',
            }),
          },
        },
      }
    })
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: {
          differences: {
            m: {
              billing_expr: {
                current: null,
                upstreams: { 'Upstream(7)': expression },
                confidence: { 'Upstream(7)': true },
              },
            },
          },
          prices: {
            m: {
              current: {
                model_ratio: 1,
                completion_ratio: 2,
                billing_mode: 'ratio',
              },
              upstreams: {
                'Upstream(7)': {
                  billing_mode: 'tiered_expr',
                  billing_expr: expression,
                },
              },
            },
          },
          test_results: [{ name: 'Upstream(7)', status: 'success' }],
        },
      },
    })
    const patch = vi
      .spyOn(api, 'patch')
      .mockResolvedValueOnce({
        data: {
          success: false,
          message: 'Model pricing changed; reload before saving',
        },
      })
      .mockResolvedValue({ data: { success: true } })
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    render(
      <QueryClientProvider client={client}>
        <UpstreamRatioSync />
      </QueryClientProvider>
    )
    const user = userEvent.setup()
    await user.click(
      screen.getByRole('button', { name: 'Select price sources' })
    )
    await user.click(
      await screen.findByRole('checkbox', { name: 'Select Upstream' })
    )
    await user.click(screen.getByRole('button', { name: 'Confirm Selection' }))
    await user.click(
      await screen.findByRole('checkbox', {
        name: 'Select price for m from Upstream(7)',
      })
    )
    expect(screen.getByText('1 selected models')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(screen.getByRole('button', { name: 'Apply Sync' })).toBeDisabled()
    await user.click(
      screen.getByRole('checkbox', {
        name: 'Select price for m from Upstream(7)',
      })
    )
    await user.click(screen.getByRole('button', { name: 'Apply Sync' }))
    const preview = screen.getByRole('alertdialog', {
      name: 'Preview price changes',
    })
    expect(within(preview).getByText(/Expression pricing/)).toHaveTextContent(
      'Input: $2'
    )
    expect(within(preview).getByText(/Expression pricing/)).toHaveTextContent(
      'Output: $8'
    )
    expect(within(preview).queryByText(expression)).not.toBeInTheDocument()
    expect(patch).not.toHaveBeenCalled()
    await user.click(
      within(preview).getByRole('button', { name: 'Confirm Changes' })
    )
    expect(
      await screen.findByText('Model pricing changed; reload before saving')
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Confirm Changes' })
    ).toBeDisabled()
    version = 'v2'
    await user.click(screen.getByRole('button', { name: 'Reload pricing' }))
    await user.click(screen.getByRole('button', { name: 'Confirm Selection' }))
    await user.click(
      await screen.findByRole('checkbox', {
        name: 'Select price for m from Upstream(7)',
      })
    )
    await user.click(screen.getByRole('button', { name: 'Apply Sync' }))
    await user.click(screen.getByRole('button', { name: 'Confirm Changes' }))
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    )
    expect(
      await screen.findByText('No upstream price differences found')
    ).toBeVisible()
    expect(patch).toHaveBeenLastCalledWith('/api/option/model_pricing', {
      changes: [
        {
          model_name: 'm',
          expected_version: 'v2',
          pricing: {
            'billing_setting.billing_mode': 'tiered_expr',
            'billing_setting.billing_expr': expression,
          },
        },
      ],
    })
    expect(post).toHaveBeenCalledTimes(2)
    expect(
      get.mock.calls.filter(([url]) => url === '/api/option/model_pricing')
        .length
    ).toBeGreaterThanOrEqual(2)
  })
})

it('shows a source failure instead of a no-differences result and retries the selected source', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/ratio_sync/channels') {
      return {
        data: {
          success: true,
          data: [
            {
              id: 7,
              name: 'Upstream',
              base_url: 'https://example.test',
              type: 1,
              status: 1,
            },
          ],
        },
      }
    }
    return {
      data: {
        success: true,
        data: {
          entries: [],
          empty_version: 'empty',
          options: pricingOptions({}),
        },
      },
    }
  })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValueOnce({
      data: { success: false, message: 'Source unavailable' },
    })
    .mockResolvedValue({
      data: {
        success: true,
        data: {
          prices: {},
          differences: {},
          test_results: [{ name: 'Upstream(7)', status: 'success' }],
        },
      },
    })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <UpstreamRatioSync />
    </QueryClientProvider>
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Select price sources' }))
  await user.click(
    await screen.findByRole('checkbox', { name: 'Select Upstream' })
  )
  await user.click(screen.getByRole('button', { name: 'Confirm Selection' }))
  expect(await screen.findByText('Source unavailable')).toBeVisible()
  expect(
    screen.queryByText('No upstream price differences found')
  ).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Apply Sync' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(
    await screen.findByText('No upstream price differences found')
  ).toBeVisible()
  expect(post).toHaveBeenCalledTimes(2)
  expect(post.mock.calls[0]).toEqual(post.mock.calls[1])
})

it('preserves upstream expression text so a repeated comparison remains unchanged', () => {
  const source =
    'tier("base", p * 2 + c * 8) * (header("service-tier") == "fast" ? 2 : 1)'
  const after = applyPriceSyncSelections(pricingOptions({}), {
    model: { billing_mode: 'tiered_expr', billing_expr: source },
  })
  expect(
    pricingValuesByModel(after).get('model')?.['billing_setting.billing_expr']
  ).toBe(source)
})

describe('sync price adjustments', () => {
  const keep = { mode: 'keep', amount: 1, percent: false } as const
  const divideBy = (amount: number) =>
    ({ mode: 'divide', amount, percent: false }) as const
  const multiplyBy = (amount: number) =>
    ({ mode: 'multiply', amount, percent: false }) as const

  it('keeps source prices by default and scales only the base amount of legacy prices', () => {
    const source = {
      model_ratio: 3.5,
      completion_ratio: 4,
      cache_ratio: 0,
      audio_ratio: 2,
      audio_completion_ratio: 3,
    }
    expect(adjustSyncPrice(source, keep)).toEqual({ values: source })
    expect(adjustSyncPrice(source, divideBy(7))).toEqual({
      values: { ...source, model_ratio: 0.5 },
    })
    expect(adjustSyncPrice(source, multiplyBy(7))).toEqual({
      values: { ...source, model_ratio: 24.5 },
    })
    expect(source.model_ratio).toBe(3.5)
    expect(adjustSyncPrice({ model_price: 0 }, divideBy(7))).toEqual({
      values: { model_price: 0 },
    })
  })

  it('raises and lowers a price by a percentage instead of multiplying by a factor', () => {
    const source = { model_price: 100 }
    expect(
      adjustSyncPrice(source, { mode: 'multiply', amount: 3, percent: true })
    ).toEqual({ values: { model_price: 103 } })
    expect(
      adjustSyncPrice(source, { mode: 'divide', amount: 3, percent: true })
    ).toEqual({ values: { model_price: 97 } })
    expect(
      adjustSyncPrice(source, { mode: 'multiply', amount: 100, percent: true })
    ).toEqual({ values: { model_price: 200 } })
    expect(
      adjustSyncPrice(source, { mode: 'divide', amount: 0, percent: true })
    ).toEqual({ values: source })
  })

  it('parses a typed amount with an optional percent sign and a leading sign as the direction', () => {
    expect(parseAdjustmentAmount('3')).toEqual({
      amount: 3,
      percent: false,
      direction: 'multiply',
    })
    expect(parseAdjustmentAmount('3%')).toEqual({
      amount: 3,
      percent: true,
      direction: 'multiply',
    })
    expect(parseAdjustmentAmount('-3%')).toEqual({
      amount: 3,
      percent: true,
      direction: 'divide',
    })
    expect(parseAdjustmentAmount('+3%')).toEqual({
      amount: 3,
      percent: true,
      direction: 'multiply',
    })
    expect(parseAdjustmentAmount('')).toEqual({
      amount: null,
      percent: false,
      direction: 'multiply',
    })
    expect(parseAdjustmentAmount('abc').amount).toBeNull()
  })

  it('preserves tier thresholds, explicit zero prices, version prefixes and request multipliers', () => {
    const source =
      'v1:(len <= 128000 ? tier("short", p * 7 + c * 21 + cr * 0) : tier("long", fixed(0.7))) * (header("speed") == "fast" ? 3 : 1)'
    expect(
      adjustSyncPrice(
        { billing_mode: 'tiered_expr', billing_expr: source },
        divideBy(7)
      )
    ).toEqual({
      values: {
        billing_mode: 'tiered_expr',
        billing_expr:
          'v1:(len <= 128000 ? tier("short", p * 1 + c * 3 + cr * 0) : tier("long", fixed(0.09999999999999999))) * (header("speed") == "fast" ? 3 : 1)',
      },
    })
  })

  it('rejects unsupported expressions and overflow without changing source prices', () => {
    for (const amount of [0, Number.NaN, Infinity]) {
      expect(
        adjustSyncPrice({ model_price: 1 }, divideBy(amount))
      ).toHaveProperty('error')
    }
    for (const expr of [
      'max(p * 7, 10)',
      'tier("x", p * 7) + 5',
      'tier("x", p * 7) * max(1, param("factor"))',
    ]) {
      expect(
        adjustSyncPrice(
          { billing_mode: 'tiered_expr', billing_expr: expr },
          divideBy(7)
        )
      ).toHaveProperty('error')
    }
    expect(
      adjustSyncPrice({ model_price: Number.MAX_VALUE }, multiplyBy(7))
    ).toHaveProperty('error')
    expect(
      adjustSyncPrice({ model_price: Number.MIN_VALUE }, divideBy(7))
    ).toHaveProperty('error')
  })
})

async function renderAdjustmentSync(
  candidates: PricingSyncModels = {
    a: {
      current: {},
      upstreams: {
        'Upstream(7)': { model_price: 7 },
        alternative: { model_price: 14 },
      },
    },
    b: {
      current: {},
      upstreams: {
        'Upstream(7)': {
          model_ratio: 3.5,
          completion_ratio: 4,
          cache_ratio: 0,
        },
      },
    },
    c: { current: {}, upstreams: { 'Upstream(7)': { model_price: 21 } } },
  }
) {
  useSystemConfigStore.getState().setConfig({
    currency: {
      ...DEFAULT_CURRENCY_CONFIG,
      quotaDisplayType: 'CNY',
      usdExchangeRate: 7,
    },
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: {
      success: true,
      data:
        url === '/api/ratio_sync/channels'
          ? [
              {
                id: 7,
                name: 'Upstream',
                base_url: 'https://example.test',
                type: 1,
                status: 1,
              },
            ]
          : {
              entries: [],
              empty_version: 'empty',
              options: pricingOptions({}),
            },
    },
  }))
  vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        prices: candidates,
        differences: {},
        test_results: [{ name: 'Upstream(7)', status: 'success' }],
      },
    },
  })
  const patch = vi
    .spyOn(api, 'patch')
    .mockResolvedValue({ data: { success: true } })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <UpstreamRatioSync />
    </QueryClientProvider>
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Select price sources' }))
  await user.click(
    await screen.findByRole('checkbox', { name: 'Select Upstream' })
  )
  await user.click(screen.getByRole('button', { name: 'Confirm Selection' }))
  await waitFor(() =>
    expect(
      screen.queryByText('Fetching upstream prices...')
    ).not.toBeInTheDocument()
  )
  return { user, patch }
}

it('applies a batch adjustment to existing selections, allows row overrides and saves the frozen preview', async () => {
  const { user, patch } = await renderAdjustmentSync()
  await user.click(
    await screen.findByRole('checkbox', {
      name: 'Select price for a from Upstream(7)',
    })
  )
  await user.click(
    screen.getByRole('checkbox', {
      name: 'Select price for b from Upstream(7)',
    })
  )
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for a from Upstream(7)',
    })
  ).toHaveAttribute('title', 'Adjust price')
  // The bulk editor must be usable, not just visible.
  const batchAmount = screen.getByRole('textbox', {
    name: 'Batch adjustment amount',
  })
  await user.clear(batchAmount)
  await user.type(batchAmount, '7')
  // Percent mode is the default, so 7 means +7%.
  await user.click(screen.getByRole('button', { name: 'Raise the price' }))
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for a from Upstream(7)',
    })
  ).toHaveAttribute('title', '+7%')
  await user.click(
    screen.getByRole('checkbox', {
      name: 'Select price for c from Upstream(7)',
    })
  )
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for c from Upstream(7)',
    })
  ).toHaveAttribute('title', 'Adjust price')
  await user.type(screen.getByRole('textbox', { name: 'Search models' }), 'a')
  await waitFor(() =>
    expect(
      screen.queryByRole('button', {
        name: 'Price adjustment for b from Upstream(7)',
      })
    ).not.toBeInTheDocument()
  )
  await user.clear(screen.getByRole('textbox', { name: 'Search models' }))
  expect(
    await screen.findByRole('button', {
      name: 'Price adjustment for b from Upstream(7)',
    })
  ).toHaveAttribute('title', '+7%')
  await user.click(screen.getByRole('button', { name: 'Apply Sync' }))
  const dialog = screen.getByRole('alertdialog', {
    name: 'Preview price changes',
  })
  const rowA = within(dialog).getByText('a').closest('tr')
  expect(rowA).toHaveTextContent('Per-request: $7.49')
  expect(rowA).toHaveTextContent('Per-request: ¥52.43')
  expect(within(dialog).getByText('b').closest('tr')).toHaveTextContent(
    'Input: $7.49'
  )
  expect(within(dialog).getByText('c').closest('tr')).toHaveTextContent(
    'Per-request: $21'
  )
  await act(async () =>
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'CNY',
        usdExchangeRate: 8,
      },
    })
  )
  expect(
    within(dialog).getByText('Current exchange rate: 1 USD = 7 CNY')
  ).toBeVisible()
  await user.click(
    within(dialog).getByRole('button', { name: 'Confirm Changes' })
  )
  await waitFor(() =>
    expect(patch).toHaveBeenCalledWith('/api/option/model_pricing', {
      changes: expect.arrayContaining([
        {
          model_name: 'a',
          expected_version: 'empty',
          pricing: {
            'billing_setting.billing_mode': 'ratio',
            ModelPrice: 7.49,
          },
        },
        {
          model_name: 'b',
          expected_version: 'empty',
          pricing: {
            'billing_setting.billing_mode': 'ratio',
            ModelRatio: 3.745,
            CompletionRatio: 4,
            CacheRatio: 0,
          },
        },
        {
          model_name: 'c',
          expected_version: 'empty',
          pricing: { 'billing_setting.billing_mode': 'ratio', ModelPrice: 21 },
        },
      ]),
    })
  )
  expect(patch.mock.calls[0][1]).toHaveProperty('changes.length', 3)
})

it('does not compound repeated adjustments and resets adjustments when switching sources or clearing selection', async () => {
  const { user } = await renderAdjustmentSync()
  await user.click(
    await screen.findByRole('checkbox', {
      name: 'Select price for a from Upstream(7)',
    })
  )
  const batchAmount = screen.getByRole('textbox', {
    name: 'Batch adjustment amount',
  })
  await user.clear(batchAmount)
  await user.type(batchAmount, '3')
  for (let i = 0; i < 2; i++) {
    await user.click(screen.getByRole('button', { name: 'Lower the price' }))
  }
  await user.click(screen.getByRole('button', { name: 'Apply Sync' }))
  // Lowering by 3% twice still applies -3% once: the adjustment is derived
  // from the source quote instead of compounding.
  expect(
    within(screen.getByRole('alertdialog')).getByText(/Per-request: \$6.79/)
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await user.click(
    screen.getByRole('checkbox', {
      name: 'Select price for a from alternative',
    })
  )
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for a from alternative',
    })
  ).toHaveAttribute('title', 'Adjust price')
  await user.clear(
    screen.getByRole('textbox', { name: 'Batch adjustment amount' })
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Batch adjustment amount' }),
    '7'
  )
  await user.click(screen.getByRole('button', { name: 'Raise the price' }))
  await user.click(screen.getByRole('button', { name: 'Clear selection' }))
  const keepButton = screen.getByRole('button', { name: 'Keep source price' })
  expect(keepButton).toBeDisabled()
  await user.click(
    screen.getByRole('checkbox', {
      name: 'Select price for a from alternative',
    })
  )
  // Highlighted before the draft amount is retyped, because a new selection
  // always starts from the source quote.
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for a from alternative',
    })
  ).toHaveAttribute('title', 'Adjust price')
})

it('allows matching prices to be selected and adjusted in the mobile list', async () => {
  const original = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...original(query),
    matches: query === '(max-width: 640px)',
  }))
  const { user, patch } = await renderAdjustmentSync({
    same: {
      current: { model_price: 7 },
      upstreams: { 'Upstream(7)': { model_price: 7 } },
    },
  })
  expect(
    screen.queryByRole('checkbox', {
      name: 'Select price for same from Upstream(7)',
    })
  ).not.toBeInTheDocument()
  await user.click(
    screen.getByRole('checkbox', { name: 'Show models with matching prices' })
  )
  await user.click(
    screen.getByRole('checkbox', {
      name: 'Select price for same from Upstream(7)',
    })
  )
  const selector = screen.getByRole('button', {
    name: 'Price adjustment for same from Upstream(7)',
  })
  selector.focus()
  await user.keyboard('{Enter}')
  await user.clear(
    screen.getByRole('textbox', { name: 'Batch adjustment amount' })
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Batch adjustment amount' }),
    '3'
  )
  await user.click(screen.getByRole('button', { name: 'Lower the price' }))
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: 'Apply Sync' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent(
    'Per-request: $6.79'
  )
  await user.click(screen.getByRole('button', { name: 'Confirm Changes' }))
  await waitFor(() => expect(patch).toHaveBeenCalled())
})

it('blocks unsupported expressions until the source price is restored', async () => {
  const { user } = await renderAdjustmentSync({
    custom: {
      current: {},
      upstreams: {
        'Upstream(7)': {
          billing_mode: 'tiered_expr',
          billing_expr: 'max(p * 7, 10)',
        },
      },
    },
  })
  await user.click(
    await screen.findByRole('checkbox', {
      name: 'Select price for custom from Upstream(7)',
    })
  )
  await user.click(
    screen.getByRole('button', {
      name: 'Price adjustment for custom from Upstream(7)',
    })
  )
  // The error only settles once the source price is kept, so look inside the
  // open row menu's editor rather than the batch toolbar.
  const rowEditor = screen.getByRole('textbox', {
    name: 'Price adjustment for custom from Upstream(7)',
  })
  expect(rowEditor).toHaveValue('1')
  const rowMenu = rowEditor.closest('[role="menu"]') as HTMLElement
  await user.click(
    within(rowMenu).getByRole('button', { name: 'Lower the price' })
  )
  await user.keyboard('{Escape}')
  expect(screen.getByRole('alert')).toHaveTextContent(
    'This expression cannot be adjusted automatically.'
  )
  expect(screen.getByRole('button', { name: 'Apply Sync' })).toBeDisabled()
  await user.click(
    screen.getByRole('button', {
      name: 'Price adjustment for custom from Upstream(7)',
    })
  )
  await user.click(
    within(
      screen
        .getByRole('textbox', {
          name: 'Price adjustment for custom from Upstream(7)',
        })
        .closest('[role="menu"]') as HTMLElement
    ).getByRole('button', { name: 'Keep source price' })
  )
  await user.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Apply Sync' })).toBeEnabled()
})

it('applies the site exchange rate from the adjustment editor', async () => {
  const { user } = await renderAdjustmentSync()
  await act(async () =>
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'CUSTOM',
        customCurrencySymbol: '€',
        customCurrencyExchangeRate: 2,
        usdExchangeRate: 7,
      },
    })
  )
  await user.click(
    await screen.findByRole('checkbox', {
      name: 'Select price for a from Upstream(7)',
    })
  )
  const editor = screen.getByRole('button', {
    name: 'Price adjustment for a from Upstream(7)',
  })
  await user.click(editor)
  // Without a selection the batch toolbar is disabled, so the row editor reads
  // the site exchange rate and lowers the source price with it.
  const rowMenu = () =>
    within(
      screen
        .getByRole('textbox', {
          name: 'Price adjustment for a from Upstream(7)',
        })
        .closest('[role="menu"]') as HTMLElement
    )
  // The editor starts in percent mode; the exchange rate shortcut is a factor,
  // so switch to the multiple/divisor reading first.
  await user.click(
    rowMenu().getByRole('button', { name: 'Percentage adjustment' })
  )
  await user.click(rowMenu().getByRole('button', { name: '÷ 2' }))
  await user.keyboard('{Escape}')
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for a from Upstream(7)',
    })
  ).toHaveAttribute('title', '÷2')
  await user.click(screen.getByRole('button', { name: 'Apply Sync' }))
  const dialog = screen.getByRole('alertdialog')
  // The source stays in USD; only the displayed CNY follows the site rate.
  expect(dialog).toHaveTextContent('Per-request: $3.5')
  expect(dialog).toHaveTextContent('Per-request: €7')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  await act(async () =>
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'CUSTOM',
        customCurrencySymbol: '€',
        customCurrencyExchangeRate: 0,
      },
    })
  )
  // An unusable site rate hides the shortcuts instead of offering a no-op.
  await user.click(
    screen.getByRole('button', {
      name: 'Price adjustment for a from Upstream(7)',
    })
  )
  expect(screen.queryByRole('button', { name: '÷ 2' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '× 2' })).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '−600%' })
  ).not.toBeInTheDocument()
  expect(
    rowMenu().getByRole('button', { name: 'Lower the price' })
  ).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Apply Sync' })).toBeEnabled()
})

it('shows a positive converted price below display precision without labeling it free', () => {
  const adjusted = adjustSyncPrice(
    { model_price: 1e-10 },
    { mode: 'divide', amount: 1e10, percent: false }
  )
  expect(adjusted.values).toBeDefined()
  expect(
    getSyncPriceLines(
      adjusted.values ?? {},
      (key) => key,
      undefined,
      (value) => `$${value}`
    )
  ).toEqual([{ label: 'Per-request', value: '$1.0000000000000001e-20' }])
})

it('shows the adjusted source price in its own cell before any selection', async () => {
  const { user } = await renderAdjustmentSync()
  const button = await screen.findByRole('button', {
    name: 'Price adjustment for a from Upstream(7)',
  })
  expect(button.closest('td')).toHaveTextContent('$7')
  // The row menu edits the source cell directly, so no checkbox is needed.
  await user.click(button)
  const rowMenu = () =>
    within(
      screen
        .getByRole('textbox', {
          name: 'Price adjustment for a from Upstream(7)',
        })
        .closest('[role="menu"]') as HTMLElement
    )
  expect(
    rowMenu().getByRole('button', { name: 'Keep source price' })
  ).toHaveAttribute('aria-pressed', 'true')
  const amount = rowMenu().getByRole('textbox', {
    name: 'Price adjustment for a from Upstream(7)',
  })
  await user.clear(amount)
  await user.type(amount, '7')
  expect(amount).toHaveValue('7')
  await user.click(rowMenu().getByRole('button', { name: 'Lower the price' }))
  await user.keyboard('{Escape}')
  expect(button).toHaveTextContent('-7%')
  expect(button.closest('td')).toHaveTextContent('$6.51')
  expect(screen.getByText('a').closest('td')).not.toHaveTextContent('-7%')
  // Keeping the source price restores the untouched quote.
  await user.click(button)
  await user.click(rowMenu().getByRole('button', { name: 'Keep source price' }))
  await user.keyboard('{Escape}')
  expect(button.closest('td')).toHaveTextContent('$7')
  expect(button).toHaveAttribute('title', 'Adjust price')
})
it('applies a percentage batch adjustment to selected models across filters without affecting later selections', async () => {
  const { user } = await renderAdjustmentSync()
  await user.click(
    await screen.findByRole('checkbox', {
      name: 'Select price for a from Upstream(7)',
    })
  )
  await user.click(
    screen.getByRole('checkbox', {
      name: 'Select price for b from Upstream(7)',
    })
  )
  // Percent mode reads the typed amount as a change, so 3 means 3%.
  const batchAmount = screen.getByRole('textbox', {
    name: 'Batch adjustment amount',
  })
  await user.clear(batchAmount)
  await user.type(batchAmount, '3')
  expect(
    screen.getByRole('button', { name: 'Raise the price' })
  ).toHaveTextContent('%')
  await user.type(screen.getByRole('textbox', { name: 'Search models' }), 'a')
  await waitFor(() =>
    expect(
      screen.queryByRole('checkbox', {
        name: 'Select price for b from Upstream(7)',
      })
    ).not.toBeInTheDocument()
  )
  await user.click(screen.getByRole('button', { name: 'Lower the price' }))
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for a from Upstream(7)',
    })
  ).toHaveAttribute('title', '-3%')
  await user.click(screen.getByRole('button', { name: 'Lower the price' }))
  await user.clear(screen.getByRole('textbox', { name: 'Search models' }))
  expect(
    await screen.findByRole('button', {
      name: 'Price adjustment for b from Upstream(7)',
    })
  ).toHaveAttribute('title', '-3%')
  await user.click(
    screen.getByRole('checkbox', {
      name: 'Select price for c from Upstream(7)',
    })
  )
  expect(
    screen.getByRole('button', {
      name: 'Price adjustment for c from Upstream(7)',
    })
  ).toHaveAttribute('title', 'Adjust price')
  await user.click(screen.getByRole('button', { name: 'Apply Sync' }))
  const dialog = screen.getByRole('alertdialog')
  expect(within(dialog).getByText('a').closest('tr')).toHaveTextContent(
    'Per-request: $6.79'
  )
  expect(within(dialog).getByText('b').closest('tr')).toHaveTextContent(
    'Input: $6.79'
  )
  expect(within(dialog).getByText('c').closest('tr')).toHaveTextContent(
    'Per-request: $21'
  )
})

it('hides the exchange rate shortcuts when the configured rate is invalid', async () => {
  const { user } = await renderAdjustmentSync()
  await user.click(
    await screen.findByRole('checkbox', {
      name: 'Select price for a from Upstream(7)',
    })
  )
  expect(screen.getByRole('button', { name: '+600%' })).toBeInTheDocument()
  await act(async () =>
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        quotaDisplayType: 'CNY',
        usdExchangeRate: 0,
      },
    })
  )
  expect(
    screen.queryByRole('button', { name: '+600%' })
  ).not.toBeInTheDocument()
  // A percentage adjustment does not depend on the rate, so it stays usable.
  expect(screen.getByRole('button', { name: 'Lower the price' })).toBeEnabled()
})
