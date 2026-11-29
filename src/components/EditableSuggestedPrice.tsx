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
  /** Sizes the field to fit its surroundings */
  className?: string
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

// Plain at rest, a thin edge under the pointer, a thick one while being edited
const field =
  'flex w-full items-center justify-center rounded-md text-base font-medium leading-5 tabular-nums md:text-sm'

export function EditableSuggestedPrice({
  value,
  currency = 'USD',
  onCommit,
  onInvalid,
  onValidityChange,
  disabled = false,
  className = 'h-8',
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
        // The site gives every button a pointer; this one is a text field
        className={`${field} ${className} !cursor-text border border-transparent text-gray-900 dark:text-gray-100 hover:border-gray-500 disabled:!cursor-default disabled:hover:border-transparent`}
        aria-label={`Suggested price ${formatted}. Edit`}
      >
        {formatted}
      </button>
    )
  }

  const colour = isInvalid
    ? 'border-red-600 text-red-600 dark:border-red-400 dark:text-red-400'
    : 'border-primary-600 text-gray-900 dark:border-primary-400 dark:text-gray-100'

  return (
    <span
      // The site sets a default cursor on every element, so the parts need telling too
      className={`${field} ${className} !cursor-text border-2 [&_*]:!cursor-text ${colour}`}
      onMouseDown={event => {
        // A click beside the digits keeps the cursor in the field
        if (event.target !== inputRef.current) {
          event.preventDefault()
          inputRef.current?.focus()
        }
      }}
    >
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
        // The surrounding edge shows focus, so the input needs no outline of its own
        className="m-0 min-h-0 border-0 bg-transparent p-0 text-base font-medium leading-5 tabular-nums text-inherit focus:ring-0 focus-visible:!outline-none md:text-sm dark:bg-transparent"
        style={{ width: `${Math.max(draft.length, 1) + 0.5}ch` }}
      />
    </span>
  )
}
