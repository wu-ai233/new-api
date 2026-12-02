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
import { ArrowLeftRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { DataTableRowActionMenu } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import type { PricingCurrency } from '@/features/model-pricing/currency'

import { PriceAdjustmentEditor } from './price-adjustment-editor'
import {
  DEFAULT_PRICE_ADJUSTMENT,
  describeAdjustment,
  isPriceAdjustmentApplied,
  type PriceAdjustment,
} from './upstream-price-adjustment'

/**
 * Menu-style editor used inside a table row. The trigger shows what is applied
 * so the source cell stays compact, and the menu holds the same editor as the
 * batch toolbar.
 */
export function PriceAdjustmentSelect(props: {
  value: PriceAdjustment | null
  currency: PricingCurrency | null
  label: string
  disabled?: boolean
  onChange: (value: PriceAdjustment) => void
}) {
  const { t } = useTranslation()
  const value = props.value ?? DEFAULT_PRICE_ADJUSTMENT
  const applied = isPriceAdjustmentApplied(value)
  return (
    <DataTableRowActionMenu
      ariaLabel={props.label}
      contentClassName='min-w-72'
      trigger={
        <Button
          variant={applied ? 'secondary' : 'ghost'}
          size={applied ? 'sm' : 'icon-sm'}
          className='shrink-0 tabular-nums'
          disabled={props.disabled}
          title={applied ? describeAdjustment(value) : t('Adjust price')}
        >
          <ArrowLeftRight aria-hidden='true' className='size-4' />
          {applied && <span>{describeAdjustment(value)}</span>}
        </Button>
      }
    >
      <div className='px-1.5 py-1'>
        <PriceAdjustmentEditor
          value={value}
          currency={props.currency}
          amountLabel={props.label}
          disabled={props.disabled}
          onChange={props.onChange}
        />
      </div>
    </DataTableRowActionMenu>
  )
}
