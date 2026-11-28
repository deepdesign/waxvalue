'use client'

import { useEffect, useRef, useState, KeyboardEvent } from 'react'
import { formatCurrency } from '@/lib/utils'

interface EditableSuggestedPriceProps {
  value: number
  currency?: string
  onCommit: (newPrice: number) => void
  onInvalid: () => void
  /** Told as soon as the typed text stops or starts being a usable price */
  onValidityChange: (valid: boolean) => void
  disabled?: boolean
}

/** Accepts "12", "12.5", "12,50" or "1,250.00". Returns null for anything else or zero. */
export function parsePrice(text: string): number | null {
  const trimmed = text.trim()
  // A single comma followed by one or two digits is a decimal comma
  const cleaned = /^\d*,\d{1,2}$/.test(trimmed)
    ? trimmed.replace(',', '.')
    : trimmed.replace(/,(?=\d{3}(\D|$))/g, '')
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(cleaned)) return null
  const price = Math.round(Number(cleaned) * 100) / 100
  return price > 0 ? price : null
}

const underline = 'decoration-dotted underline-offset-4'

export function EditableSuggestedPrice({
  value,
  currency = 'USD',
  onCommit,
  onInvalid,
  onValidityChange,
  disabled = false,
}: EditableSuggestedPriceProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // Set once Enter, Escape or blur has closed an edit, so it is not handled twice
  const finishedRef = useRef(false)
  const invalidRef = useRef(false)
  const reportRef = useRef(onValidityChange)
  reportRef.current = onValidityChange
  const isEditing = draft !== null
  const isInvalid = draft !== null && parsePrice(draft) === null

  const decimals = currency.toUpperCase() === 'JPY' ? 0 : 2
  const formatted = formatCurrency(value, currency)
  const symbol = formatted.replace(/[\d.,\s-]+$/, '')

  const report = (valid: boolean) => {
    if (invalidRef.current !== valid) return
    invalidRef.current = !valid
    reportRef.current(valid)
  }

  const close = () => {
    finishedRef.current = true
    setDraft(null)
    report(true)
  }

  // Put the cursor at the end of the value as soon as the field appears
  useEffect(() => {
    const input = inputRef.current
    if (!isEditing || !input) return
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  }, [isEditing])

  // If the price changes some other way (an arrow, a new scan), drop the half-typed text
  useEffect(() => {
    finishedRef.current = true
    setDraft(null)
    if (invalidRef.current) {
      invalidRef.current = false
      reportRef.current(true)
    }
  }, [value, disabled])

  // A row that disappears must not stay blocked
  useEffect(
    () => () => {
      if (invalidRef.current) reportRef.current(true)
    },
    []
  )

  const startEditing = () => {
    finishedRef.current = false
    setDraft(value.toFixed(decimals))
  }

  const change = (text: string) => {
    setDraft(text)
    report(parsePrice(text) !== null)
  }

  // An invalid price stays in the field, flagged, until it is corrected or cancelled
  const save = () => {
    if (finishedRef.current || draft === null) return
    if (draft === value.toFixed(decimals)) return close()

    const price = parsePrice(draft)
    if (price === null) {
      report(false)
      onInvalid()
      return
    }
    close()
    if (price !== value) onCommit(price)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      save()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={startEditing}
        disabled={disabled}
        className={`cursor-text text-sm font-medium text-gray-900 dark:text-gray-100 hover:underline focus-visible:underline disabled:cursor-default disabled:no-underline decoration-gray-400 dark:decoration-gray-500 ${underline}`}
        aria-label={`Suggested price ${formatted}. Edit`}
      >
        {formatted}
      </button>
    )
  }

  const colour = isInvalid
    ? 'text-red-600 dark:text-red-400 decoration-red-500'
    : 'text-gray-900 dark:text-gray-100 decoration-gray-400 dark:decoration-gray-500'

  return (
    <span className={`inline-flex items-baseline justify-end text-sm font-medium ${colour}`}>
      <span>{symbol}</span>
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={draft}
        onChange={(event) => change(event.target.value)}
        onBlur={save}
        onKeyDown={handleKeyDown}
        aria-label="Suggested price"
        aria-invalid={isInvalid}
        title={isInvalid ? 'Enter a price above zero, or press Escape to cancel' : undefined}
        className={`m-0 min-h-0 border-0 bg-transparent dark:bg-transparent p-0 text-sm font-medium leading-5 tabular-nums underline focus:outline-none focus:ring-0 ${underline} ${colour}`}
        style={{ width: `${Math.max(draft.length, 1) + 0.5}ch` }}
      />
    </span>
  )
}
