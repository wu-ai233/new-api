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
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { getSitePricingCurrency } from '@/features/model-pricing/currency'
import { DynamicPricingBreakdown } from '@/features/pricing/components/dynamic-pricing-breakdown'
import { ModelPriceCell } from '@/features/pricing/components/model-price-cell'
import { isDynamicPricingModel } from '@/features/pricing/lib/dynamic-price'
import {
  buildPreviewRows,
  createInitialLaneState,
  formatEditableAmount,
  type ImportedLaneBase,
  type LaneKey,
} from '@/features/system-settings/models/model-pricing-core'
import {
  ModelPricingEditorPanel,
  type ModelPricingEditorPanelHandle,
} from '@/features/system-settings/models/model-pricing-sheet'
import { ModelUpstreamPricingDialog } from '@/features/system-settings/models/model-upstream-pricing-dialog'
import { formatPricingNumber } from '@/features/system-settings/models/pricing-format'
import type { PricingSyncValues } from '@/features/system-settings/types'
import { safeJsonParse } from '@/features/system-settings/utils/json-parser'
import { handleServerError } from '@/lib/handle-server-error'
import { usePricingPreferencesStore } from '@/stores/pricing-preferences-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  useCanEditModelPricing,
  useModelPricing,
  useSaveModelPricing,
  type ModelPricingEntry,
} from './api'
import { USD_PRICING_CURRENCY } from './currency'
import {
  applyPriceSyncSelections,
  modelPricingDisplay,
  PRICING_KEYS,
  pricingFromDraft,
  pricingRow,
  type PricingOptions,
} from './pricing'

/** Reads an upstream dataset as base prices for the editor. Upstream amounts
 *  share the source's currency, so they are used directly instead of being
 *  re-derived from the locally stored ratios. */
function importedLaneBaseFromSyncValues(
  values: Record<string, number | string>
): ImportedLaneBase {
  const amount = (field: string): string => {
    const value = values[field]
    if (typeof value === 'number' && Number.isFinite(value)) {
      return formatPricingNumber(value)
    }
    if (typeof value === 'string') return formatEditableAmount(value)
    return ''
  }
  const input =
    typeof values.model_ratio === 'number' ? values.model_ratio : null
  const ratioLane = (field: string): string => {
    const ratio = values[field]
    if (input === null || typeof ratio !== 'number') return ''
    return formatPricingNumber(input * ratio)
  }
  const promptPrice = amount('model_ratio')
  const prices: Record<LaneKey, string> = {
    completion: ratioLane('completion_ratio'),
    cache: ratioLane('cache_ratio'),
    createCache: ratioLane('create_cache_ratio'),
    image: ratioLane('image_ratio'),
    audioInput: ratioLane('audio_ratio'),
    audioOutput: ratioLane('audio_completion_ratio'),
  }
  return {
    promptPrice,
    prices,
    enabled: {
      completion: Boolean(prices.completion),
      cache: Boolean(prices.cache),
      createCache: Boolean(prices.createCache),
      image: Boolean(prices.image),
      audioInput: Boolean(prices.audioInput),
      audioOutput: Boolean(prices.audioOutput),
    },
  }
}

export function ModelPricingPanel(props: {
  modelName: string
  onDirtyChange?: (dirty: boolean) => void
  /** Receives the adjusted values for every upstream the dialog is showing. */
  onPreview?: (sources: Record<string, PricingSyncValues>) => void
}) {
  const { t } = useTranslation()
  const currencyConfig = useSystemConfigStore((state) => state.config.currency)
  const currencyPreference = usePricingPreferencesStore(
    (state) => state.currency
  )
  const canEdit = useCanEditModelPricing()
  const query = useModelPricing([props.modelName], Boolean(props.modelName))
  const save = useSaveModelPricing()
  const [entry, setEntry] = useState<ModelPricingEntry | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [upstreamOpen, setUpstreamOpen] = useState(false)
  const [importedBase, setImportedBase] = useState<ImportedLaneBase | null>(
    null
  )
  const editor = useRef<ModelPricingEditorPanelHandle>(null)
  const editData = useMemo(() => {
    if (!entry) return null
    const values = { ...entry.configured }
    if (entry.effective['billing_setting.billing_mode'] === 'tiered_expr') {
      values['billing_setting.billing_mode'] = 'tiered_expr'
      values['billing_setting.billing_expr'] =
        entry.effective['billing_setting.billing_expr']
    }
    return pricingRow(entry.model_name, values)
  }, [entry])

  useEffect(() => {
    const loaded = query.data?.entries.find(
      (item) => item.model_name === props.modelName
    )
    if (loaded && (!entry || entry.model_name !== props.modelName)) {
      setEntry(loaded)
    }
  }, [query.data, entry, props.modelName])

  // Applying an upstream dataset rewrites the editor's source values, so the
  // form shows the imported prices and the administrator still confirms with
  // the normal save button.
  const applyUpstream = (values: Record<string, number | string>) => {
    if (!entry) return
    // Encode the stored values back into option strings so the shared sync
    // conversion can merge the dataset the same way the bulk sync page does.
    const options = Object.fromEntries(
      PRICING_KEYS.map((key) => [
        key,
        JSON.stringify(
          key in entry.configured
            ? { [entry.model_name]: entry.configured[key] }
            : {}
        ),
      ])
    ) as PricingOptions
    const merged = applyPriceSyncSelections(options, {
      [entry.model_name]: values,
    })
    const nextConfigured: Record<string, number | string> = {}
    for (const key of PRICING_KEYS) {
      if (key === 'billing_setting.plugin_billing_expr') continue
      const parsed = safeJsonParse<Record<string, unknown>>(merged[key], {
        fallback: {},
        silent: true,
      })
      if (Object.hasOwn(parsed, entry.model_name)) {
        nextConfigured[key] = parsed[entry.model_name] as number | string
      }
    }
    // The imported amounts become the editor's base prices. Otherwise the
    // form would re-derive them from the local base ratio and the imported
    // numbers would never show up for editing.
    setImportedBase(importedLaneBaseFromSyncValues(values))
    setEntry({
      ...entry,
      configured: nextConfigured,
      effective: { ...entry.effective, ...nextConfigured },
    })
  }

  const persist = async (reset = false) => {
    if (!entry) return
    try {
      const draft = reset ? null : await editor.current?.commitDraft()
      if (!reset && !draft) return
      await save.mutateAsync([
        {
          model_name: entry.model_name,
          expected_version: entry.version,
          pricing: draft ? pricingFromDraft(draft) : {},
          reset,
        },
      ])
      const refreshed = await query.refetch()
      setEntry(
        refreshed.data?.entries.find(
          (item) => item.model_name === props.modelName
        ) ?? null
      )
      setResetOpen(false)
      toast.success(t('Model pricing saved'))
    } catch (error) {
      handleServerError(error)
    }
  }

  if (!canEdit) {
    return (
      <div className='text-muted-foreground p-6 text-sm'>
        {t('Model pricing is managed by a super administrator.')}
      </div>
    )
  }
  if (query.isError) {
    return (
      <ErrorState
        description={query.error.message}
        onRetry={() => void query.refetch()}
      />
    )
  }
  if (!editData || !entry) return <LoadingState />
  const effectivePricing = modelPricingDisplay(entry)
  const siteCurrency = getSitePricingCurrency(currencyConfig)
  const useSiteCurrency =
    siteCurrency !== null &&
    (currencyConfig.billingCurrency === 'CNY' || currencyPreference === 'site')
  const currency = useSiteCurrency ? siteCurrency : USD_PRICING_CURRENCY
  const current = pricingRow(entry.model_name, entry.effective)
  const currentLanes = createInitialLaneState(current)
  const details = buildPreviewRows(
    current,
    current.billingMode ?? 'per-token',
    '',
    '',
    currentLanes.promptPrice,
    currentLanes.prices,
    currentLanes.enabled,
    t,
    currency,
    entry.cache_write_mode,
    entry.billing_details
  ).filter(
    (row) =>
      row.key !== 'inputPrice' &&
      row.key !== 'completion' &&
      row.key !== 'price' &&
      row.value !== t('Empty')
  )

  return (
    <div className='flex min-h-0 min-w-0 flex-1 flex-col gap-3'>
      <ModelPricingEditorPanel
        embedded
        ref={editor}
        editData={editData}
        importedBase={importedBase}
        usageSchema={entry.usage_schema}
        pluginVariants={entry.plugin_variants}
        onDirtyChange={props.onDirtyChange}
        onSave={() => persist()}
        isSaving={save.isPending}
        className='rounded-none border-0'
        scrollHeader={
          <>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='min-w-0 flex-1 break-words'>
                <p className='text-muted-foreground text-xs'>
                  {Object.keys(entry.configured).length
                    ? t('Stored configuration with effective defaults')
                    : t('Using built-in or default pricing')}
                </p>
              </div>
              <div className='flex items-center gap-2'>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => setUpstreamOpen(true)}
                  disabled={save.isPending}
                >
                  {t('Fetch upstream pricing')}
                </Button>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => setResetOpen(true)}
                  disabled={save.isPending}
                >
                  {t('Restore default pricing')}
                </Button>
              </div>
            </div>
            <section
              aria-label={t('Current Billing')}
              className='space-y-3 border-b pb-3'
            >
              <h3 className='text-muted-foreground text-xs'>
                {!effectivePricing.billing_usage_schema &&
                entry.plugin_variants?.length ? (
                  <>{t('Default price')} · </>
                ) : null}
                {t('Current Billing')}
              </h3>
              <div className='max-w-xs'>
                <ModelPriceCell
                  model={effectivePricing}
                  options={{ tokenUnit: 'M' }}
                  showExpression={false}
                />
              </div>
              {isDynamicPricingModel(effectivePricing) ? (
                <DynamicPricingBreakdown
                  modelName={effectivePricing.model_name}
                  compact
                  billingExpr={effectivePricing.billing_expr}
                  usageSchema={effectivePricing.billing_usage_schema}
                />
              ) : (
                effectivePricing.quota_type === 0 &&
                Number.isFinite(effectivePricing.model_ratio) && (
                  <dl className='grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3'>
                    {details.map((row) => (
                      <div key={row.key}>
                        <dt className='text-muted-foreground'>{row.label}</dt>
                        <dd className='mt-1 font-mono tabular-nums'>
                          {row.value}
                          {row.unit !== 'none' && ' / 1M'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )
              )}
            </section>
            {save.isError && (
              <div>
                <p role='alert' className='text-destructive mb-2 text-sm'>
                  {save.error?.message}
                </p>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={async () => {
                    const refreshed = await query.refetch()
                    const loaded = refreshed.data?.entries.find(
                      (item) => item.model_name === props.modelName
                    )
                    if (loaded) {
                      setEntry(loaded)
                      save.reset()
                    }
                  }}
                >
                  {t('Reload pricing')}
                </Button>
              </div>
            )}
          </>
        }
      />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={t('Restore default pricing')}
        desc={t(
          'Remove this model’s custom pricing and use the built-in defaults. A model without a default may become unpriced.'
        )}
        confirmText={t('Restore defaults')}
        isLoading={save.isPending}
        handleConfirm={() => void persist(true)}
      />
      <ModelUpstreamPricingDialog
        open={upstreamOpen}
        onOpenChange={setUpstreamOpen}
        modelName={props.modelName}
        onPreview={props.onPreview}
        onApply={applyUpstream}
      />
    </div>
  )
}
