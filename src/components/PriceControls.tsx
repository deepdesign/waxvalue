'use client'

import { ArrowUturnLeftIcon, CheckIcon, MinusIcon, PlusIcon } from '@heroicons/react/24/outline'
import { ChevronDownIcon, ChevronUpIcon } from '@heroicons/react/20/solid'
import { formatCurrency } from '@/lib/utils'
import { EditableSuggestedPrice } from '@/components/EditableSuggestedPrice'

/*
 * The suggested price control and the Apply button, shared by the desktop table
 * and the phone and tablet list. The price control has two forms: "boxed", a
 * full-width control for phones, and "compact", chevrons either side of a value
 * that sits on a table row's first line.
 */

interface PricedItem {
  listingId: number
  currentPrice: number
  suggestedPrice: number
  originalPrice?: number
  currency: string
  title?: string
}

/** For controls inside a clipping or tightly bordered box: draws the focus outline inside */
export const focusRingInset = 'focus-visible:!-outline-offset-2'

// Finger-sized buttons inside the boxed control
const boxedButton = `flex h-full w-11 flex-shrink-0 items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-gray-100 ${focusRingInset}`

// A 32px square, in place of the global 44px minimum, so it clears the row's line
const compactButton = `-my-1.5 flex h-8 w-8 min-h-[32px] min-w-[32px] flex-shrink-0 items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-gray-100`

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  )
}

/** The suggested price with its step buttons, or "Applied" once it has been sent */
export function PriceControl({
  item,
  variant = 'compact',
  isApplied,
  onAdjust,
  onSetPrice,
  onInvalidPrice,
  onPriceValidity,
}: {
  item: PricedItem
  variant?: 'boxed' | 'compact'
  isApplied: boolean
  onAdjust: (listingId: number, adjustment: number) => void
  onSetPrice: (listingId: number, price: number) => void
  onInvalidPrice: () => void
  onPriceValidity: (listingId: number, valid: boolean) => void
}) {
  const id = item.listingId
  const name = item.title || `listing ${id}`

  if (isApplied) {
    return (
      <p
        className={`${variant === 'boxed' ? 'h-11' : 'h-8'} flex items-center justify-center gap-1.5 rounded-lg bg-green-100 dark:bg-green-900/30 text-sm font-medium text-green-700 dark:text-green-300`}
      >
        <CheckIcon className="h-4 w-4" aria-hidden="true" />
        Applied
      </p>
    )
  }

  const boxed = variant === 'boxed'
  const DecreaseIcon = boxed ? MinusIcon : ChevronDownIcon
  const IncreaseIcon = boxed ? PlusIcon : ChevronUpIcon
  const iconSize = boxed ? 'h-4 w-4' : 'h-5 w-5'

  return (
    // Compact: the value sits on the row's first line of text, and the arrows'
    // square targets reach a little above and below it
    <div
      className={
        boxed
          ? 'flex h-11 items-stretch overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800'
          : '-mt-1 flex h-5 items-center'
      }
    >
      <button
        type="button"
        onClick={() => onAdjust(id, -1)}
        aria-label={`Decrease suggested price of ${name} by 1`}
        title="Decrease by 1"
        className={boxed ? `${boxedButton} border-r border-gray-200 dark:border-gray-700` : compactButton}
      >
        <DecreaseIcon className={iconSize} aria-hidden="true" />
      </button>
      <div className="flex min-w-0 flex-1 items-center justify-center tabular-nums">
        <EditableSuggestedPrice
          value={item.suggestedPrice}
          currency={item.currency}
          onCommit={price => onSetPrice(id, price)}
          onInvalid={onInvalidPrice}
          onValidityChange={valid => onPriceValidity(id, valid)}
          className={boxed ? 'h-full !rounded-none' : '-my-1.5 h-8'}
        />
      </div>
      <button
        type="button"
        onClick={() => onAdjust(id, 1)}
        aria-label={`Increase suggested price of ${name} by 1`}
        title="Increase by 1"
        className={boxed ? `${boxedButton} border-l border-gray-200 dark:border-gray-700` : compactButton}
      >
        <IncreaseIcon className={iconSize} aria-hidden="true" />
      </button>
    </div>
  )
}

/** Apply, which becomes Undo in the same place and size once the price is sent */
export function ApplyButton({
  item,
  isApplied,
  isApplying,
  selectionActive,
  isInvalid,
  onApply,
  onUndo,
}: {
  item: PricedItem
  isApplied: boolean
  isApplying: boolean
  /** While rows are ticked, prices are applied together from the bar above */
  selectionActive: boolean
  isInvalid: boolean
  onApply: (listingId: number) => void
  onUndo: (listingId: number) => void
}) {
  const id = item.listingId
  const name = item.title || `listing ${id}`

  if (isApplied) {
    return (
      <button
        type="button"
        onClick={() => onUndo(id)}
        disabled={isApplying}
        aria-label={`Undo and restore the previous price of ${name}`}
        title={`Undo: restore ${formatCurrency(item.originalPrice ?? item.currentPrice, item.currency)}`}
        className={`flex h-8 min-h-[32px] w-full items-center justify-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50`}
      >
        {isApplying ? (
          <Spinner />
        ) : (
          <>
            <ArrowUturnLeftIcon className="h-4 w-4" aria-hidden="true" />
            Undo
          </>
        )}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onApply(id)}
      disabled={isApplying || selectionActive || isInvalid}
      aria-label={`Apply suggested price to ${name}`}
      title="Apply suggested price to Discogs listing"
      // Outlined, so a screen full of rows does not compete with the one main action
      className={`flex h-8 min-h-[32px] w-full items-center justify-center rounded-lg border text-sm font-medium disabled:cursor-not-allowed ${
        selectionActive
          ? 'border-gray-300 dark:border-gray-700 text-gray-500'
          : 'border-primary-600 text-primary-700 hover:bg-primary-50 disabled:opacity-60 dark:border-primary-400 dark:text-primary-300 dark:hover:bg-primary-900/30'
      }`}
    >
      {isApplying ? <Spinner /> : 'Apply'}
    </button>
  )
}
