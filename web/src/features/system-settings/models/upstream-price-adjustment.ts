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
import {
  isValidPricingCurrency,
  type PricingCurrency,
} from '@/features/model-pricing/currency'
import { compileBillingExpression } from '@/features/pricing/lib/billing-expression/parser'
import {
  expressionDependencies,
  type ExpressionNode,
} from '@/features/pricing/lib/billing-expression/types'
import {
  parseVisualBillingDocument,
  serializeVisualBillingDocument,
} from '@/features/pricing/lib/billing-expression/visual'

import type { PricingSyncValues } from '../types'
import { formatPricingNumber } from './pricing-format'

/**
 * How a source price becomes the site price. `keep` leaves it untouched; the
 * other modes pair an amount with a `percent` flag meaning "change by this many
 * percent" instead of "multiply by this amount".
 */
export type PriceAdjustment = {
  mode: 'keep' | 'multiply' | 'divide'
  amount: number
  percent: boolean
}

export type AdjustedSyncPrice =
  | { values: PricingSyncValues; error?: never }
  | { values?: never; error: string }

/** Applies no change; the source quote is used as written. */
export const KEEP_PRICE_ADJUSTMENT: PriceAdjustment = {
  mode: 'keep',
  amount: 1,
  percent: false,
}

/**
 * Default amount typed into the adjustment editor, in percent mode it reads as
 * a 1% change.
 */
export const DEFAULT_PRICE_ADJUSTMENT = {
  mode: 'multiply',
  amount: 1,
  percent: true,
} as const satisfies PriceAdjustment

const PERCENT_SUFFIX = /%\s*$/

/**
 * Parses what an administrator typed. A trailing "%" marks a percentage
 * change; a leading "+"/"-" is accepted as the direction, so "+3%" raises and
 * "-3%" lowers. `amount` is always non-negative.
 */
export function parseAdjustmentAmount(text: string): {
  amount: number | null
  percent: boolean
  direction: 'multiply' | 'divide'
} {
  const trimmed = text.trim()
  const percent = PERCENT_SUFFIX.test(trimmed)
  const digits = trimmed.replace(PERCENT_SUFFIX, '').trim()
  const direction = digits.startsWith('-') ? 'divide' : 'multiply'
  const unsigned = digits.replace(/^[+-]/, '')
  const amount = Number(unsigned)
  const valid =
    unsigned !== '' &&
    /^[\d.]+$/.test(unsigned) &&
    Number.isFinite(amount) &&
    amount >= 0
  return { amount: valid ? amount : null, percent, direction }
}

/** Builds an adjustment from a typed amount, direction and percent flag. */
export function createPriceAdjustment(input: {
  mode: PriceAdjustment['mode']
  amount: number
  percent: boolean
}): PriceAdjustment {
  if (input.mode === 'keep') return KEEP_PRICE_ADJUSTMENT
  return {
    mode: input.mode,
    amount: Math.abs(input.amount),
    percent: input.percent,
  }
}

/** Whether the adjustment changes any price. */
export function isPriceAdjustmentApplied(adjustment: PriceAdjustment): boolean {
  if (adjustment.mode === 'keep') return false
  return getAdjustmentFactor(adjustment) !== 1
}

/**
 * The factor source prices are multiplied by. A percentage amount of p raises
 * the price by p% (factor 1 + p/100); dividing by a percentage lowers it by the
 * same share.
 */
export function getAdjustmentFactor(adjustment: PriceAdjustment): number {
  if (adjustment.mode === 'keep') return 1
  const base = adjustment.percent
    ? (100 + adjustment.amount) / 100
    : adjustment.amount
  if (adjustment.mode === 'multiply') return base
  const decrease = adjustment.percent
    ? (100 - adjustment.amount) / 100
    : 1 / base
  return decrease
}

/** Short label of what an adjustment does, e.g. `+3%`, `-3%`, `×7` or `÷7`. */
export function describeAdjustment(adjustment: PriceAdjustment): string {
  const amount = formatPricingNumber(adjustment.amount)
  if (adjustment.percent) {
    return `${adjustment.mode === 'divide' ? '-' : '+'}${amount}%`
  }
  return `${adjustment.mode === 'divide' ? '÷' : '×'}${amount}`
}

/** The amount shown in the editor's input field. */
export function getAdjustmentAmountText(adjustment: PriceAdjustment): string {
  return formatPricingNumber(adjustment.amount)
}

/** The rate a site uses when it has no pricing currency of its own. */
export const DEFAULT_ADJUSTMENT_RATE = 1

export function getDefaultAdjustmentMultiplier(
  currency: PricingCurrency | null
): string {
  if (!isValidPricingCurrency(currency)) return String(DEFAULT_ADJUSTMENT_RATE)
  return formatPricingNumber(currency.exchangeRate)
}

/**
 * The exchange rate expressed as an adjustment. In percent mode a rate of 7.2
 * becomes a 620% increase.
 */
export function getCurrencyAdjustment(
  currency: PricingCurrency | null,
  percent: boolean
): number | null {
  if (!isValidPricingCurrency(currency)) return null
  return percent ? (currency.exchangeRate - 1) * 100 : currency.exchangeRate
}

// Always derive from the immutable upstream quote, never from a previous result.
export function adjustSyncPrice(
  values: PricingSyncValues,
  adjustment: PriceAdjustment
): AdjustedSyncPrice {
  if (adjustment.mode === 'keep') return { values }
  const factor = getAdjustmentFactor(adjustment)
  if (!Number.isFinite(factor) || factor <= 0) {
    return { error: 'A multiplier greater than zero is required.' }
  }
  const adjusted = { ...values }
  if (values.billing_mode !== 'tiered_expr') {
    const field =
      typeof values.model_price === 'number' ? 'model_price' : 'model_ratio'
    const amount = values[field]
    if (typeof amount !== 'number') return { error: 'Unset price' }
    const price = scalePriceAmount(amount, factor)
    if (price === null) {
      return { error: 'The adjusted price is outside the supported range.' }
    }
    adjusted[field] = price
    return { values: adjusted }
  }
  const source = values.billing_expr
  if (typeof source !== 'string') return { error: 'Unset price' }
  const compiled = compileBillingExpression(source)
  const unsupported = {
    error:
      'This expression cannot be adjusted automatically. Keep the source price or edit it manually.',
  }
  if (compiled.status !== 'ready') return unsupported
  const stack: ExpressionNode[] = [compiled.ast]
  const patches: { start: number; end: number; text: string }[] = []
  while (stack.length) {
    const node = stack.pop()
    if (!node) break
    if (node.kind === 'conditional') {
      const calls = expressionDependencies(node.condition).functions
      if (calls.has('tier') || calls.has('fixed')) return unsupported
      stack.push(node.yes, node.no)
      continue
    }
    if (node.kind === 'binary' && node.operator === '*') {
      const requestFactor = [node.left, node.right].find(
        (candidate) =>
          (candidate.kind === 'variable' && candidate.name === 'image_count') ||
          compiled.requestRules.some((rule) => rule.node === candidate)
      )
      if (!requestFactor) return unsupported
      stack.push(requestFactor === node.left ? node.right : node.left)
      continue
    }
    if (node.kind !== 'call' || node.name !== 'tier') return unsupported
    // The shared visual adapter validates the entire price leaf. It preserves
    // zero fields and source spans; arbitrary/nonlinear bodies are not guessed.
    const document = parseVisualBillingDocument(
      source.slice(node.start, node.end)
    )
    if (!document || document.root.kind !== 'tier') return unsupported
    const tier = document.root
    if (tier.billingUnit === 'request') {
      const price = scalePriceAmount(Number(tier.fixedPrice), factor)
      if (price === null) {
        return { error: 'The adjusted price is outside the supported range.' }
      }
      tier.fixedPrice = String(price)
    } else {
      for (const entry of tier.prices) {
        const price = scalePriceAmount(Number(entry.value), factor)
        if (price === null) {
          return { error: 'The adjusted price is outside the supported range.' }
        }
        entry.value = String(price)
      }
    }
    const serialized = serializeVisualBillingDocument(document)
    if (!serialized.ok) {
      return { error: 'The adjusted price is outside the supported range.' }
    }
    patches.push({ start: node.start, end: node.end, text: serialized.source })
  }
  let expression = source
  for (const patch of patches.sort((a, b) => b.start - a.start)) {
    expression =
      expression.slice(0, patch.start) +
      patch.text +
      expression.slice(patch.end)
  }
  if (compileBillingExpression(expression).status !== 'ready') {
    return unsupported
  }
  adjusted.billing_expr = expression
  return { values: adjusted }
}

function scalePriceAmount(amount: number, factor: number): number | null {
  const price = amount * factor
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    !Number.isFinite(price) ||
    price < 0 ||
    (amount > 0 && price === 0)
  ) {
    return null
  }
  return price
}
