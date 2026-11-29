'use client'

import { useRef } from 'react'
import { ArrowUturnLeftIcon, CheckIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { focusRingInset } from '@/components/PriceControls'

/*
 * Stays at the bottom of the screen while rows are ticked, and afterwards offers
 * to undo what was just applied. Applying changes live Discogs prices, so it is
 * confirmed first.
 */

interface BulkBarProps {
  selectedCount: number
  /** Ticked rows that still have a price to send */
  pendingCount: number
  hasInvalidPrice: boolean
  isBusy: boolean
  /** Rows from the last bulk apply that can still be put back */
  undoCount: number
  onClear: () => void
  onApply: () => void
  onUndoAll: () => void
  onDismissUndo: () => void
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

const primary =
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed'
const secondary =
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-gray-500 px-4 text-sm font-medium text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50'

export function BulkBar({
  selectedCount,
  pendingCount,
  hasInvalidPrice,
  isBusy,
  undoCount,
  onClear,
  onApply,
  onUndoAll,
  onDismissUndo,
}: BulkBarProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const selecting = selectedCount > 0

  if (!selecting && undoCount === 0) return null

  return (
    // Above the phone tab bar, and at the foot of the window on large screens
    <div className="sticky bottom-14 z-20 -mx-4 border-t border-primary-600 bg-blue-50 px-4 py-3 sm:-mx-6 sm:px-6 lg:bottom-0 lg:-mx-8 lg:px-8 dark:bg-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div role="status" className="min-w-0">
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
            {selecting ? `${plural(selectedCount, 'item')} selected` : `${plural(undoCount, 'price')} applied`}
          </p>
          {selecting && (
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {hasInvalidPrice ? 'Fix the invalid price before applying.' : 'Row buttons are paused while items are selected.'}
            </p>
          )}
        </div>

        <div className="flex flex-1 justify-end gap-2 sm:flex-none">
          {selecting ? (
            <>
              <button type="button" onClick={onClear} className={secondary}>
                Clear selection
              </button>
              <button
                type="button"
                onClick={() => dialogRef.current?.showModal()}
                disabled={isBusy || hasInvalidPrice || pendingCount === 0}
                className={primary}
              >
                <CheckIcon className="h-4 w-4" aria-hidden="true" />
                {isBusy ? 'Applying…' : 'Apply to selected'}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onUndoAll} disabled={isBusy} className={secondary}>
                <ArrowUturnLeftIcon className="h-4 w-4" aria-hidden="true" />
                {isBusy ? 'Undoing…' : 'Undo all'}
              </button>
              <button
                type="button"
                onClick={onDismissUndo}
                aria-label="Dismiss"
                className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 ${focusRingInset}`}
              >
                <XMarkIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="bulk-confirm-title"
        className="w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-white p-6 text-left shadow-2xl backdrop:bg-gray-900/70 dark:bg-gray-800"
      >
        <h2 id="bulk-confirm-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Apply {plural(pendingCount, 'new price')}?
        </h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          This changes the live prices on your Discogs listings. You can undo it until you reload the page.
        </p>
        <form method="dialog" className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {/* The safe choice comes first for the keyboard */}
          <button type="submit" autoFocus className={secondary}>
            Keep current prices
          </button>
          <button type="submit" onClick={onApply} className={primary}>
            Apply {plural(pendingCount, 'price')}
          </button>
        </form>
      </dialog>
    </div>
  )
}
