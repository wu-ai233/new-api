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
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { InputGroup, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  getSitePricingCurrency,
  type PricingCurrency,
} from '@/features/model-pricing/currency'
import { createServerError } from '@/lib/server-error-message'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { fetchUpstreamRatios, getUpstreamChannels } from '../api'
import type {
  PricingSyncModels,
  PricingSyncValues,
  UpstreamChannel,
} from '../types'
import {
  adjustSyncPrice,
  getDefaultAdjustmentMultiplier,
  parseAdjustmentMultiplier,
} from './upstream-price-adjustment'
import {
  getSyncExpressionPricing,
  getSyncPriceKind,
  formatSyncPriceAmount,
} from './upstream-ratio-sync-helpers'

// The editor stores plain numbers, so a source amount that would be rounded
// for display is shown exactly as it will be applied.
function formatEditorAmount(value: number): string {
  return String(value)
}

type ModelUpstreamPricingDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  modelName: string
  onApply: (values: Record<string, number | string>) => void
}

export function ModelUpstreamPricingDialog(
  props: ModelUpstreamPricingDialogProps
) {
  const { t } = useTranslation()
  // Upstream amounts are shown in the currency this site bills in, the same
  // amounts the editor will hold after the dataset is applied.
  const currencyConfig = useSystemConfigStore((state) => state.config.currency)
  const dialogCurrency = getSitePricingCurrency(currencyConfig) ?? undefined

  // Rewrites are derived from the immutable upstream quote plus the current
  // multiplier, and any manual edit pins that dataset so the multiplier no
  // longer overwrites what the administrator typed.
  const [multiplierText, setMultiplierText] = useState(
    getDefaultAdjustmentMultiplier(dialogCurrency ?? null)
  )
  const [edits, setEdits] = useState<Record<string, PricingSyncValues>>({})
  const multiplier = parseAdjustmentMultiplier(multiplierText)
  const multiplierInvalid = !multiplier.valid
  const baseFactor = dialogCurrency?.exchangeRate ?? 1

  const channelsQuery = useQuery({
    queryKey: ['ratio-sync', 'channels'],
    queryFn: getUpstreamChannels,
    enabled: props.open,
  })
  const channels = useMemo(
    () => channelsQuery.data?.data ?? [],
    [channelsQuery.data]
  )
  const channelIdState = useDialogChannelSelection(props.open, channels)
  const { setSelectedSource: setSelectedSourceState } = channelIdState

  const fetchMutation = useMutation({
    mutationFn: async (channel: UpstreamChannel) => {
      const response = await fetchUpstreamRatios({
        timeout: 10,
        include_unchanged: true,
        // An empty endpoint asks the gateway to try every known price route,
        // so the dialog lists every dataset the upstream actually serves.
        upstreams: [
          {
            id: channel.id,
            name: channel.name,
            base_url: channel.base_url,
            endpoint: '',
          },
        ],
      })
      if (!response.success || !response.data) {
        throw createServerError(response, t('Failed to fetch upstream prices'))
      }
      return response.data
    },
    onError: (error: Error) =>
      toast.error(error.message || t('Failed to fetch upstream prices')),
  })

  useEffect(() => {
    if (!props.open) return
    setEdits({})
    setMultiplierText(getDefaultAdjustmentMultiplier(dialogCurrency ?? null))
    // A fresh fetch is a new quote, so the multiplier starts over as well.
  }, [props.open, dialogCurrency, fetchMutation.data])

  const modelPricing: PricingSyncModels[string] | undefined =
    fetchMutation.data?.prices[props.modelName]
  const sources = useMemo(
    () => Object.keys(modelPricing?.upstreams ?? {}),
    [modelPricing]
  )
  const source = channelIdState.selectedSource
  const activeSource =
    source && sources.includes(source) ? source : (sources[0] ?? '')
  const setSelectedSource = setSelectedSourceState

  const handleFetch = () => {
    const channel = channels.find(
      (item) => String(item.id) === channelIdState.channelId
    )
    if (!channel) return
    setEdits({})
    fetchMutation.mutate(channel)
  }

  const handleApply = () => {
    const values = activeSource
      ? (edits[activeSource] ?? modelPricing?.upstreams[activeSource])
      : undefined
    if (!values) return
    props.onApply(values)
    props.onOpenChange(false)
  }

  const errorResults =
    fetchMutation.data?.test_results.filter(
      (result) => result.status === 'error'
    ) ?? []

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Fetch upstream pricing for {{model}}', {
        model: props.modelName,
      })}
      description={t(
        'Every price route the upstream serves is listed. Choose the dataset to use for this model.'
      )}
      footer={
        <div className='flex w-full items-center justify-end gap-2'>
          <Button variant='outline' onClick={() => props.onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={handleApply} disabled={!activeSource}>
            {t('Apply selected pricing')}
          </Button>
        </div>
      }
    >
      <div className='flex flex-col gap-3'>
        <div className='flex items-end gap-2'>
          <div className='flex-1'>
            <Label htmlFor='upstream-channel'>{t('Upstream channel')}</Label>
            <Select
              value={channelIdState.channelId}
              onValueChange={(value) =>
                channelIdState.setChannelId(value ?? '')
              }
            >
              <SelectTrigger id='upstream-channel' className='w-full'>
                <SelectValue placeholder={t('Select a channel')} />
              </SelectTrigger>
              <SelectContent>
                {channels.map((channel) => (
                  <SelectItem key={channel.id} value={String(channel.id)}>
                    {channel.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant='secondary'
            onClick={handleFetch}
            disabled={!channelIdState.channelId || fetchMutation.isPending}
          >
            {fetchMutation.isPending ? t('Fetching…') : t('Fetch')}
          </Button>
        </div>

        {fetchMutation.isError && (
          <Alert variant='destructive'>
            <AlertDescription>{fetchMutation.error.message}</AlertDescription>
          </Alert>
        )}

        {errorResults.length > 0 && (
          <Alert>
            <AlertDescription className='text-xs'>
              {t('Some routes did not answer: {{routes}}', {
                routes: errorResults
                  .map((result) => `${result.name}: ${result.error}`)
                  .join(' · '),
              })}
            </AlertDescription>
          </Alert>
        )}

        {fetchMutation.isSuccess && !modelPricing && (
          <Alert>
            <AlertDescription>
              {t('No upstream route returned pricing for this model.')}
            </AlertDescription>
          </Alert>
        )}

        {modelPricing && (
          <>
            <div className='flex flex-wrap items-center gap-2'>
              <Label htmlFor='upstream-multiplier'>{t('Multiplier')}</Label>
              <InputGroup className='w-32'>
                <InputGroupInput
                  id='upstream-multiplier'
                  inputMode='decimal'
                  placeholder='1'
                  aria-invalid={multiplierInvalid}
                  value={multiplierText}
                  onChange={(event) => setMultiplierText(event.target.value)}
                />
              </InputGroup>
              <div className='flex gap-1'>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={multiplierInvalid}
                  onClick={() =>
                    setEdits(
                      multipliedSources(
                        modelPricing.upstreams,
                        baseFactor * (multiplier.value ?? 1),
                        edits
                      )
                    )
                  }
                >
                  {t('Apply multiplier (× {{rate}})', {
                    rate: String(multiplier.value ?? multiplierText),
                  })}
                </Button>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={multiplierInvalid}
                  onClick={() =>
                    setEdits(
                      multipliedSources(
                        modelPricing.upstreams,
                        baseFactor / (multiplier.value ?? 1),
                        edits
                      )
                    )
                  }
                >
                  {t('Apply multiplier (÷ {{rate}})', {
                    rate: String(multiplier.value ?? multiplierText),
                  })}
                </Button>
                <Button
                  variant='ghost'
                  size='sm'
                  disabled={Object.keys(edits).length === 0}
                  onClick={() => setEdits({})}
                >
                  {t('Reset prices')}
                </Button>
              </div>
              <p className='text-muted-foreground w-full text-xs'>
                {multiplierInvalid
                  ? t('A multiplier greater than zero is required.')
                  : t(
                      'The multiplier rewrites every listed price. Editing a price by hand keeps it as typed.'
                    )}
              </p>
            </div>

            {sources.map((item, index) => {
              const values = edits[item] ?? modelPricing.upstreams[item]
              return (
                <div
                  key={item}
                  data-upstream-card={item}
                  className='flex flex-col gap-2 rounded-md border p-3'
                >
                  <div className='flex items-start gap-3'>
                    <Checkbox
                      id={`upstream-source-${index}`}
                      checked={activeSource === item}
                      aria-label={item}
                      onCheckedChange={() => setSelectedSource(item)}
                      className='mt-0.5'
                    />
                    <label
                      htmlFor={`upstream-source-${index}`}
                      className='min-w-0 flex-1 cursor-pointer'
                    >
                      <span className='block text-sm font-medium'>{item}</span>
                    </label>
                  </div>
                  <SourcePriceEditor
                    values={values}
                    currency={dialogCurrency}
                    onChange={(next) =>
                      setEdits((previous) => ({ ...previous, [item]: next }))
                    }
                  />
                </div>
              )
            })}
          </>
        )}
      </div>
    </Dialog>
  )
}

/** Applies one factor to every source, replacing earlier manual edits so the
 *  result is always the upstream quote multiplied once. */
function multipliedSources(
  upstreams: Record<string, PricingSyncValues>,
  factor: number,
  current: Record<string, PricingSyncValues>
): Record<string, PricingSyncValues> {
  const next: Record<string, PricingSyncValues> = { ...current }
  for (const [source, values] of Object.entries(upstreams)) {
    const adjusted = adjustSyncPrice(values, 'multiply', factor)
    if (adjusted.values) next[source] = adjusted.values
  }
  return next
}

/** Keeps the channel and source choices across openings without leaking them
 *  into the parent table's state. */
function useDialogChannelSelection(open: boolean, channels: UpstreamChannel[]) {
  const [channelId, setChannelIdState] = useState<string>('')
  const [selectedSource, setSelectedSource] = useState<string>('')
  useEffect(() => {
    if (!open) return
    setSelectedSource('')
  }, [open])
  // Start on the first channel that can serve prices so the administrator can
  // fetch immediately instead of choosing from an empty default.
  useEffect(() => {
    if (!open || channelId || !channels.length) return
    const first = channels.find(
      (channel) => channel.base_url.startsWith('http') && channel.id > 0
    )
    if (first) setChannelIdState(String(first.id))
  }, [open, channelId, channels])
  return {
    channelId,
    setChannelId: setChannelIdState,
    selectedSource,
    setSelectedSource,
  }
}

function SourcePriceEditor(props: {
  values: PricingSyncValues
  currency?: PricingCurrency
  onChange: (values: PricingSyncValues) => void
}) {
  const { t } = useTranslation()
  const expression =
    typeof props.values.billing_expr === 'string'
      ? props.values.billing_expr
      : ''
  const expressionPricing = expression
    ? getSyncExpressionPricing(expression, t, props.currency)
    : null

  if (expressionPricing) {
    return (
      <div className='flex flex-col gap-1 text-xs'>
        <span className='text-muted-foreground'>{t('Billing expression')}</span>
        {expressionPricing.tiers.map((tier) => (
          <div key={tier.label} className='flex flex-wrap gap-x-3 gap-y-0.5'>
            <span className='font-medium'>{tier.label}</span>
            {tier.lines.map((line) => (
              <span key={line.label}>
                {line.label}: {line.value}
              </span>
            ))}
          </div>
        ))}
        <SourceExpressionInput
          expression={expression}
          onCommit={(next) =>
            props.onChange({ ...props.values, billing_expr: next })
          }
        />
      </div>
    )
  }

  if (getSyncPriceKind(props.values) === 'request') {
    return (
      <div className='text-xs'>
        <span className='text-muted-foreground'>{t('Per-request')}</span>{' '}
        {formatSyncPriceAmount(
          Number(props.values.model_price),
          props.currency
        )}
        <p className='text-muted-foreground mt-1'>
          {t('Edit this price in the pricing editor after applying it.')}
        </p>
      </div>
    )
  }

  const input = Number(props.values.model_ratio) * 2
  if (!Number.isFinite(input)) {
    return (
      <span className='text-muted-foreground text-xs'>
        {t('No pricing fields returned')}
      </span>
    )
  }
  const setRatio = (field: string, next: number) =>
    props.onChange({ ...props.values, [field]: next })
  return (
    <div className='flex flex-wrap gap-x-4 gap-y-2 text-xs'>
      <SourceAmountField
        label={t('Input')}
        field='model_ratio'
        price={input}
        currency={props.currency}
        onCommit={(price) =>
          setRatio('model_ratio', price / (props.currency?.exchangeRate ?? 1))
        }
      />
      {(['completion', 'cache', 'create_cache', 'image', 'audio'] as const).map(
        (lane) => {
          const ratio = props.values[`${lane}_ratio`]
          if (typeof ratio !== 'number') return null
          const shown =
            lane === 'audio'
              ? input * ratio * Number(props.values.audio_completion_ratio ?? 1)
              : input * ratio
          return (
            <SourceAmountField
              key={lane}
              label={t(laneLabels[lane])}
              field={`${lane}_ratio`}
              price={shown}
              currency={props.currency}
              onCommit={(price) => setRatio(`${lane}_ratio`, price / input)}
            />
          )
        }
      )}
    </div>
  )
}

const laneLabels = {
  completion: 'Completion',
  cache: 'Cache Read',
  create_cache: 'Cache write',
  image: 'Image input',
  audio: 'Audio input',
} as const

/** One upstream amount, shown in the site currency but typed as the source
 *  amount, so the multiplier and manual corrections share one number space. */
function SourceAmountField(props: {
  label: string
  field: string
  price: number
  currency?: PricingCurrency
  onCommit: (storePrice: number) => void
}) {
  const { t } = useTranslation()
  const factor = props.currency?.exchangeRate ?? 1
  const sourcePrice = props.price / factor
  const [text, setText] = useState(() => formatEditorAmount(sourcePrice))
  useEffect(() => {
    setText(formatEditorAmount(sourcePrice))
  }, [sourcePrice])
  const commit = () => {
    const amount = Number(text)
    if (!text.trim() || !Number.isFinite(amount)) {
      setText(formatEditorAmount(sourcePrice))
      return
    }
    props.onCommit(amount * factor)
  }
  return (
    <div className='flex flex-col gap-1'>
      <span className='text-muted-foreground'>{props.label}</span>
      <InputGroup className='w-28'>
        <InputGroupInput
          inputMode='decimal'
          aria-label={`${t('Upstream price')} ${props.label}`}
          data-upstream-field={props.field}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
          }}
        />
      </InputGroup>
      <span className='text-muted-foreground tabular-nums'>
        {formatSyncPriceAmount(props.price, props.currency)}
        {` / ${t('1M token')}`}
      </span>
    </div>
  )
}

function SourceExpressionInput(props: {
  expression: string
  onCommit: (expression: string) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(props.expression)
  useEffect(() => {
    setText(props.expression)
  }, [props.expression])
  return (
    <InputGroup className='mt-1 h-auto'>
      <InputGroupInput
        aria-label={t('Upstream billing expression')}
        data-upstream-field='billing_expr'
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => props.onCommit(text.trim())}
      />
    </InputGroup>
  )
}
