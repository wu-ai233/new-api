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
along with this program. If not, see <http://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { PricingCurrency } from '@/features/model-pricing/currency'
import { cn } from '@/lib/utils'

import {
  createPriceAdjustment,
  describeAdjustment,
  getAdjustmentAmountText,
  getCurrencyAdjustment,
  KEEP_PRICE_ADJUSTMENT,
  type PriceAdjustment,
} from './upstream-price-adjustment'

/**
 * Editable price adjustment shared by the batch toolbar, the per-row menu and
 * the per-model dialog. The administrator types an amount (percent mode reads
 * "3" as a 3% change) and presses the direction; nothing is applied until a
 * button is pressed, so partial input never overwrites the applied result.
 */
export function PriceAdjustmentEditor(props: {
  value: PriceAdjustment
  onChange: (value: PriceAdjustment) => void
  currency?: PricingCurrency | null
  disabled?: boolean
  className?: string
  /** Accessible name for the amount input; defaults to "Adjustment amount". */
  amountLabel?: string
  /**
   * Mode the batch editor reads the amount in. Without it the editor follows
   * `value.percent`, which is what the per-row editors use.
   */
  percent?: boolean
  /** Lets a controlled parent change the mode without applying a row value. */
  onPercentToggle?: (percent: boolean) => void
}) {
  const { t } = useTranslation()
  // Without an applied adjustment the editor starts in percent mode, which is
  // what an administrator usually means by "7" (a 7% change).
  const [percent, setPercent] = useState(
    props.percent ?? (props.value.mode === 'keep' ? true : props.value.percent)
  )
  const [seededPercent, setSeededPercent] = useState(props.percent)
  if (props.percent !== undefined && props.percent !== seededPercent) {
    setSeededPercent(props.percent)
    setPercent(props.percent)
  }
  const [text, setText] = useState(() => getAdjustmentAmountText(props.value))
  // Re-seed only when the amount applied elsewhere changes (e.g. the exchange
  // rate preset); typing and switching mode keep what is in the field.
  const [seededAmount, setSeededAmount] = useState(props.value.amount)
  if (seededAmount !== props.value.amount) {
    setSeededAmount(props.value.amount)
    setText(getAdjustmentAmountText(props.value))
  }
  const rate = getCurrencyAdjustment(props.currency ?? null, percent)
  // Typing is only committed by pressing a direction: the text stays local so a
  // half-typed number never overwrites what is already applied on the row.
  const typed = Number(text)
  const typedAmount =
    text.trim() !== '' && Number.isFinite(typed) && typed >= 0 ? typed : null
  const apply = (mode: 'multiply' | 'divide') =>
    props.onChange(
      createPriceAdjustment({
        mode,
        amount: typedAmount ?? (percent ? 1 : props.value.amount || 1),
        percent,
      })
    )
  const togglePercent = () => {
    const next = !percent
    setPercent(next)
    if (props.onPercentToggle) {
      props.onPercentToggle(next)
    } else {
      // Re-read the amount with the new unit so a "7×" does not silently become
      // a "7%" on the row before the administrator presses a direction.
      props.onChange({
        ...props.value,
        percent: next,
        amount: typedAmount ?? props.value.amount,
      })
    }
  }
  return (
    <div
      className={cn('flex flex-col gap-2', props.className)}
      // The row menu treats printable keys as type-ahead for its items, which
      // would swallow the digits typed into this editor.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') event.stopPropagation()
      }}
    >
      <div className='flex flex-wrap items-center gap-1'>
        <Input
          inputMode='decimal'
          className='h-8 w-20 tabular-nums'
          aria-label={props.amountLabel ?? t('Adjustment amount')}
          value={text}
          disabled={props.disabled}
          onChange={(event) =>
            setText(event.target.value.replaceAll(/[^\d.]/g, ''))
          }
        />
        <span className='text-muted-foreground w-4 text-center text-xs'>
          {percent ? '%' : '×'}
        </span>
        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={props.disabled}
          aria-label={t('Raise the price')}
          title={t('Raise the price')}
          aria-pressed={props.value.mode === 'multiply'}
          onClick={() => apply('multiply')}
        >
          <span aria-hidden='true'>+</span>
          {percent ? '%' : ''}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={props.disabled}
          aria-label={t('Lower the price')}
          title={t('Lower the price')}
          aria-pressed={props.value.mode === 'divide'}
          onClick={() => apply('divide')}
        >
          <span aria-hidden='true'>−</span>
          {percent ? '%' : ''}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          disabled={props.disabled}
          aria-pressed={percent}
          aria-label={t('Percentage adjustment')}
          title={t('Percentage adjustment')}
          onClick={togglePercent}
        >
          %
        </Button>
      </div>
      {rate !== null && (
        <div className='flex flex-wrap items-center gap-1'>
          <span className='text-muted-foreground text-xs'>
            {t('Exchange rate')}
          </span>
          <Button
            type='button'
            size='sm'
            variant='ghost'
            className='tabular-nums'
            disabled={props.disabled}
            onClick={() =>
              props.onChange(
                createPriceAdjustment({
                  mode: 'multiply',
                  amount: rate,
                  percent,
                })
              )
            }
          >
            {percent
              ? `+${Math.round(rate * 100) / 100}%`
              : `× ${Math.round(rate * 10000) / 10000}`}
          </Button>
          <Button
            type='button'
            size='sm'
            variant='ghost'
            className='tabular-nums'
            disabled={props.disabled}
            onClick={() =>
              props.onChange(
                createPriceAdjustment({
                  mode: 'divide',
                  amount: rate,
                  percent,
                })
              )
            }
          >
            {percent
              ? `−${Math.round(rate * 100) / 100}%`
              : `÷ ${Math.round(rate * 10000) / 10000}`}
          </Button>
        </div>
      )}
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-muted-foreground text-xs' role='status'>
          {props.value.mode === 'keep'
            ? t('Keep source price')
            : t('Current adjustment: {{adjustment}}', {
                adjustment: describeAdjustment(props.value),
              })}
        </span>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          aria-pressed={props.value.mode === 'keep'}
          disabled={props.disabled}
          onClick={() => props.onChange(KEEP_PRICE_ADJUSTMENT)}
        >
          {t('Keep source price')}
        </Button>
      </div>
    </div>
  )
}
