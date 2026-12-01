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
import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { WaffoSettingsSection } from '../waffo-settings-section'

const defaults: ComponentProps<typeof WaffoSettingsSection>['values'] = {
  WaffoEnabled: true,
  WaffoApiKey: '',
  WaffoPrivateKey: '',
  WaffoPublicCert: '',
  WaffoSandboxPublicCert: '',
  WaffoSandboxApiKey: '',
  WaffoSandboxPrivateKey: '',
  WaffoSandbox: false,
  WaffoMerchantId: 'merchant',
  WaffoCurrency: 'USD',
  WaffoUnitPrice: 1,
  WaffoMinTopUp: 1,
  WaffoNotifyUrl: '',
  WaffoReturnUrl: '',
  WaffoPayMethods: '[]',
}

beforeEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

afterEach(() => {
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
})

describe('WaffoSettingsSection unit price label', () => {
  it('labels the unit price with CNY on a CNY-billing site', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        billingCurrency: 'CNY',
        quotaDisplayType: 'CNY',
      },
    })

    render(
      <WaffoSettingsSection
        values={defaults}
        onValueChange={() => {}}
        payMethods={[]}
        onPayMethodsChange={() => {}}
      />
    )

    expect(screen.getByText('Unit price (CNY)')).toBeInTheDocument()
  })

  it('labels the unit price with USD on a USD-billing site', () => {
    render(
      <WaffoSettingsSection
        values={defaults}
        onValueChange={() => {}}
        payMethods={[]}
        onPayMethodsChange={() => {}}
      />
    )

    expect(screen.getByText('Unit price (USD)')).toBeInTheDocument()
  })
})
