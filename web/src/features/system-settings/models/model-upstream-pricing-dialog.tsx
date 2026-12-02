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
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
  getSyncExpressionPricing,
  getSyncPriceLines,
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

  const modelPricing: PricingSyncModels[string] | undefined =
    fetchMutation.data?.prices[props.modelName]
  const sources = useMemo(
    () => Object.keys(modelPricing?.upstreams ?? {}),
    [modelPricing]
  )
  const source = channelIdState.selectedSource
  const activeSource =
    source && sources.includes(source) ? source : (sources[0] ?? '')

  const handleFetch = useCallback(() => {
    const channel = channels.find(
      (item) => String(item.id) === channelIdState.channelId
    )
    if (!channel) return
    fetchMutation.mutate(channel)
  }, [channels, channelIdState.channelId, fetchMutation])

  const handleApply = useCallback(() => {
    const values = modelPricing?.upstreams[activeSource]
    if (!values) return
    props.onApply(values)
    props.onOpenChange(false)
  }, [modelPricing, activeSource, props])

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
              onValueChange={(value) => channelIdState.setChannelId(value ?? '')}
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

        {modelPricing &&
          sources.map((item, index) => (
            <div
              key={item}
              className='flex items-start gap-3 rounded-md border p-3'
            >
              <Checkbox
                id={`upstream-source-${index}`}
                checked={activeSource === item}
                onCheckedChange={() => channelIdState.setSelectedSource(item)}
                className='mt-0.5'
              />
              <label
                htmlFor={`upstream-source-${index}`}
                className='min-w-0 flex-1 cursor-pointer'
              >
                <p className='mb-1 text-sm font-medium'>{item}</p>
                <SourcePriceLines
                  values={modelPricing.upstreams[item]}
                  t={t}
                  currency={dialogCurrency}
                />
              </label>
            </div>
          ))}
      </div>
    </Dialog>
  )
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

function SourcePriceLines(props: {
  values: PricingSyncValues
  t: (key: string, options?: Record<string, unknown>) => string
  currency?: PricingCurrency
}) {
  const expression =
    typeof props.values.billing_expr === 'string'
      ? props.values.billing_expr
      : ''
  const expressionPricing = expression
    ? getSyncExpressionPricing(expression, props.t, props.currency)
    : null

  if (expressionPricing) {
    return (
      <div className='flex flex-col gap-1 text-xs'>
        <span className='text-muted-foreground'>
          {props.t('Billing expression')}
        </span>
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
      </div>
    )
  }

  const lines = getSyncPriceLines(
    props.values,
    props.t,
    props.currency,
    formatEditorAmount
  )
  if (!lines.length) {
    return (
      <span className='text-muted-foreground text-xs'>
        {props.t('No pricing fields returned')}
      </span>
    )
  }
  return (
    <div className='flex flex-wrap gap-x-3 gap-y-0.5 text-xs'>
      {lines.map((line) => (
        <span key={line.label}>
          {line.label}: {line.value}
        </span>
      ))}
    </div>
  )
}
