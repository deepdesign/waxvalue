'use client'

import Image from 'next/image'
import {
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from '@heroicons/react/24/outline'
import { PriceSuggestion } from '@/contexts/InventoryContext'
import { formatCurrency } from '@/lib/utils'
import { ApplyButton, PriceControl } from '@/components/PriceControls'
import styles from './SuggestionList.module.css'

type SortKey = 'priceDelta' | 'priceDeltaReverse' | 'currentPriceHigh' | 'currentPriceLow' | 'artist' | 'condition' | 'copiesForSale'

interface Sort {
  key: string | null
  direction: 'asc' | 'desc'
}

interface SuggestionListProps {
  /** The rows loaded so far */
  suggestions: PriceSuggestion[]
  /** How many rows there are once all are loaded */
  totalCount: number
  /** How many each press of "Load more" adds */
  batchSize: number
  onLoadMore: () => void
  selectedItems: Set<number>
  appliedItems: Set<number>
  applyingItems: Set<number>
  invalidPriceIds: Set<number>
  adjustingListingId: number | null
  sort: Sort
  onSortChange: (sort: { key: SortKey; direction: 'asc' | 'desc' }) => void
  /** A column heading was pressed: sort by it, or reverse it */
  onSortColumn: (key: SortKey) => void
  onSelect: (listingId: number) => void
  onSelectAll: (selected: boolean) => void
  onAdjust: (listingId: number, adjustment: number) => void
  onSetPrice: (listingId: number, price: number) => void
  onInvalidPrice: () => void
  onPriceValidity: (listingId: number, valid: boolean) => void
  onApply: (listingId: number) => void
  onUndo: (listingId: number) => void
  /** Space above and below each row, from the density setting */
  rowPadding: string
}

const sortOptions: { value: `${SortKey}:${'asc' | 'desc'}`; label: string }[] = [
  { value: 'priceDelta:desc', label: 'Biggest increase' },
  { value: 'priceDelta:asc', label: 'Biggest decrease' },
  { value: 'currentPriceHigh:desc', label: 'Highest price' },
  { value: 'currentPriceHigh:asc', label: 'Lowest price' },
  { value: 'artist:asc', label: 'Artist A–Z' },
  { value: 'artist:desc', label: 'Artist Z–A' },
  { value: 'condition:asc', label: 'Best condition' },
  { value: 'condition:desc', label: 'Worst condition' },
  { value: 'copiesForSale:desc', label: 'Most for sale' },
  { value: 'copiesForSale:asc', label: 'Fewest for sale' },
]

/** Some sort keys are different names for the same order */
function sortValue({ key, direction }: Sort) {
  if (key === 'priceDeltaReverse') return `priceDelta:${direction === 'asc' ? 'desc' : 'asc'}`
  if (key === 'currentPriceLow') return `currentPriceHigh:${direction}`
  return `${key}:${direction}`
}

const fallbackImage = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" fill="#f3f4f6"/><circle cx="22" cy="22" r="11" fill="#9ca3af"/><circle cx="22" cy="22" r="3" fill="#f3f4f6"/></svg>'
)}`

const columnHeading = 'text-xs font-medium uppercase tracking-wider text-gray-700 dark:text-gray-300'
// Shown above each figure when narrow; the column headings take over when wide
const figureLabel = `${styles.label} block text-sm text-gray-500 dark:text-gray-400`
/** Current price minus suggested, signed in front of the currency symbol */
function Delta({ suggestion }: { suggestion: PriceSuggestion }) {
  const { currentPrice, suggestedPrice, currency } = suggestion
  const delta = Math.round((currentPrice - suggestedPrice) * 100) / 100
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : ''
  // Same colours as the desktop table
  const colour =
    delta < 0
      ? 'text-red-600 dark:text-red-400'
      : delta > 0
        ? 'text-green-700 dark:text-green-400'
        : 'text-gray-500 dark:text-gray-400'

  return (
    <span className={`block text-sm font-medium leading-5 tabular-nums ${colour}`}>
      {sign}
      {formatCurrency(Math.abs(delta), currency)}
    </span>
  )
}

/** One short line, such as "VG+ / VG · 12 for sale" (media, then sleeve) */
function Facts({ suggestion }: { suggestion: PriceSuggestion }) {
  const grades = suggestion.condition
    .split(', ')
    .filter(Boolean)
    .map(part => part.replace(/^(Media|Sleeve): /, ''))
  const copies = suggestion.copiesForSale

  return (
    <p className="flex flex-wrap gap-x-1.5 text-sm leading-5 text-gray-500 dark:text-gray-400">
      <span className="break-words" title={suggestion.condition}>
        <span aria-hidden="true">{grades.join(' / ')}</span>
        <span className="sr-only">{suggestion.condition}</span>
      </span>
      {copies != null && (
        <>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap" title="Copies of this release for sale on Discogs, including yours">
            {copies} for sale
          </span>
        </>
      )}
    </p>
  )
}

/** A sortable column heading; the arrow shows only on the column in use */
function SortHeading({
  label,
  active,
  direction,
  alignRight = false,
  className,
  onClick,
}: {
  label: string
  active: boolean
  direction: 'asc' | 'desc'
  alignRight?: boolean
  className: string
  onClick: () => void
}) {
  const Arrow = direction === 'asc' ? ChevronUpIcon : ChevronDownIcon
  // Ahead of a right-aligned label, so the label still ends where its figures do
  const arrow = active && <Arrow className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
  const order = direction === 'asc' ? 'ascending' : 'descending'

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Sort by ${label.toLowerCase()}${active ? `, currently ${order}` : ''}`}
      className={`${className} ${columnHeading} h-11 items-center gap-1 rounded hover:text-gray-900 dark:hover:text-gray-100 ${
        alignRight ? 'justify-end' : 'justify-start'
      }`}
    >
      {alignRight && arrow}
      {label}
      {!alignRight && arrow}
    </button>
  )
}

/** The price suggestions on phones and tablets, where the full table does not fit */
export function SuggestionList({
  suggestions,
  totalCount,
  batchSize,
  onLoadMore,
  selectedItems,
  appliedItems,
  applyingItems,
  invalidPriceIds,
  adjustingListingId,
  sort,
  onSortChange,
  onSortColumn,
  onSelect,
  onSelectAll,
  onAdjust,
  onSetPrice,
  onInvalidPrice,
  onPriceValidity,
  onApply,
  onUndo,
  rowPadding,
}: SuggestionListProps) {
  const selectedHere = suggestions.filter(s => selectedItems.has(s.listingId)).length
  const allSelected = suggestions.length > 0 && selectedHere === suggestions.length
  const currentSort = sortValue(sort)
  const remaining = Math.max(totalCount - suggestions.length, 0)

  const backToTop = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
  }

  return (
    <div className={styles.list} style={{ '--row-pad': rowPadding } as React.CSSProperties}>
      <div className={`${styles.header} z-10 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 py-2`}>
        <label className={`${styles.check} -m-3 flex p-3`}>
          <input
            type="checkbox"
            checked={allSelected}
            ref={input => {
              if (input) input.indeterminate = selectedHere > 0 && !allSelected
            }}
            onChange={() => onSelectAll(!allSelected)}
            aria-label="Select all items"
            className="table-checkbox"
          />
        </label>

        <span className={`${styles.all} ${columnHeading}`} aria-hidden="true">
          Select all
        </span>

        <div className={`${styles.sort} relative min-w-0`}>
          <select
            value={sortOptions.some(option => option.value === currentSort) ? currentSort : ''}
            onChange={event => {
              const [key, direction] = event.target.value.split(':') as [SortKey, 'asc' | 'desc']
              onSortChange({ key, direction })
            }}
            aria-label="Sort by"
            className="h-11 w-full max-w-full appearance-none rounded-lg border border-gray-500 dark:border-gray-500 bg-white dark:bg-gray-800 py-0 pl-3 pr-9 text-base md:text-sm text-gray-700 dark:text-gray-300"
          >
            {!sortOptions.some(option => option.value === currentSort) && (
              <option value="" disabled>
                Sort by
              </option>
            )}
            {sortOptions.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDownIcon
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500"
            aria-hidden="true"
          />
        </div>

        <SortHeading
          label="Release"
          active={sort.key === 'artist'}
          direction={sort.direction}
          className={styles.releaseHeading}
          onClick={() => onSortColumn('artist')}
        />
        <SortHeading
          label="Current"
          active={sort.key === 'currentPriceHigh' || sort.key === 'currentPriceLow'}
          direction={sort.direction}
          alignRight
          className={styles.currentHeading}
          onClick={() => onSortColumn('currentPriceHigh')}
        />
        <SortHeading
          label="Delta"
          active={sort.key === 'priceDelta' || sort.key === 'priceDeltaReverse'}
          // "priceDelta" orders by suggested minus current, the reverse of the figure shown
          direction={sort.key === 'priceDelta' ? (sort.direction === 'asc' ? 'desc' : 'asc') : sort.direction}
          alignRight
          className={styles.deltaHeading}
          onClick={() => onSortColumn('priceDelta')}
        />
        <span className={`${styles.suggestedHeading} ${columnHeading} text-center`} aria-hidden="true">
          Suggested
        </span>
      </div>

      <ul className="divide-y divide-gray-200 dark:divide-gray-700">
        {suggestions.map(suggestion => {
          const id = suggestion.listingId
          const title = suggestion.title || 'Unknown Title'
          const artist =
            (typeof suggestion.artist === 'object' ? suggestion.artist?.name : (suggestion.artist as unknown as string)) ||
            'Unknown Artist'
          const isApplied = appliedItems.has(id)
          const isApplying = applyingItems.has(id)
          const isSelected = selectedItems.has(id)
          const discogsUrl = `https://www.discogs.com/sell/item/${id}`

          return (
            <li
              key={id}
              // The tint reaches a little past the content, so nothing touches its edge
              className={`${styles.row} relative isolate py-[var(--row-pad)] before:absolute before:inset-y-0 before:-inset-x-3 before:-z-10 before:transition-colors ${
                adjustingListingId === id
                  ? 'before:bg-blue-50 dark:before:bg-blue-900/20'
                  : isApplied
                    ? 'before:bg-green-50 dark:before:bg-green-900/10'
                    : ''
              }`}
            >
              {/* The padding gives a small box a finger-sized target */}
              <label className={`${styles.check} -m-3 flex p-3`}>
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onSelect(id)}
                  aria-label={`Select ${title}`}
                  className="table-checkbox"
                />
              </label>

              {/* A larger target for the same link as the title */}
              <a
                href={discogsUrl}
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={-1}
                aria-hidden="true"
                className={`${styles.thumb} flex h-11 w-11`}
              >
                <Image
                  className="h-11 w-11 rounded border border-gray-200 dark:border-gray-700 object-cover"
                  src={suggestion.imageUrl || fallbackImage}
                  alt=""
                  width={44}
                  height={44}
                  onError={event => {
                    ;(event.target as HTMLImageElement).src = fallbackImage
                  }}
                />
              </a>

              <div className={`${styles.info} min-w-0`}>
                <h3 className="line-clamp-2 break-words text-sm font-semibold leading-5">
                  <a
                    href={discogsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${title}: view listing ${id} on Discogs`}
                    className="rounded text-primary-600 dark:text-primary-400 hover:underline"
                  >
                    {title}
                    <span className="sr-only"> (view listing {id} on Discogs)</span>
                  </a>
                </h3>
                <p className="truncate text-sm leading-5 text-gray-700 dark:text-gray-300">
                  {artist} · {suggestion.label || 'Unknown Label'}
                </p>
                <Facts suggestion={suggestion} />
              </div>

              <div className={styles.figures}>
                <div className={`${styles.current} min-w-0`}>
                  <span className={figureLabel}>Current</span>
                  {isApplied && suggestion.originalPrice ? (
                    <>
                      <span className="block text-sm font-medium leading-5 tabular-nums text-green-700 dark:text-green-400">
                        {formatCurrency(suggestion.suggestedPrice, suggestion.currency)}
                      </span>
                      <span className="block text-xs leading-5 tabular-nums text-gray-500 dark:text-gray-400 line-through">
                        <span className="sr-only">was </span>
                        {formatCurrency(suggestion.originalPrice, suggestion.currency)}
                      </span>
                    </>
                  ) : (
                    <span className="block text-sm font-medium leading-5 tabular-nums text-gray-900 dark:text-gray-100">
                      {formatCurrency(suggestion.currentPrice, suggestion.currency)}
                    </span>
                  )}
                </div>
                <div className={`${styles.delta} min-w-0`}>
                  <span className={figureLabel}>Delta</span>
                  {isApplied ? (
                    <span className="block text-sm leading-5 text-gray-500 dark:text-gray-400">–</span>
                  ) : (
                    <Delta suggestion={suggestion} />
                  )}
                </div>
              </div>

              <div className={styles.actions}>
                <div className={`${styles.suggested} min-w-0`}>
                  <span className={`${figureLabel} mb-1`}>Suggested</span>
                  {/* One form for phones and one for columns; the styles show the right one */}
                  {(['boxed', 'compact'] as const).map(variant => (
                    <div key={variant} className={styles[variant]}>
                      <PriceControl
                        item={suggestion}
                        variant={variant}
                        isApplied={isApplied}
                        onAdjust={onAdjust}
                        onSetPrice={onSetPrice}
                        onInvalidPrice={onInvalidPrice}
                        onPriceValidity={onPriceValidity}
                      />
                    </div>
                  ))}
                </div>

                <div className={`${styles.apply} min-w-0`}>
                  <ApplyButton
                    item={suggestion}
                    isApplied={isApplied}
                    isApplying={isApplying}
                    selectionActive={selectedItems.size > 0}
                    isInvalid={invalidPriceIds.has(id)}
                    onApply={onApply}
                    onUndo={onUndo}
                  />
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      {/* Phones and tablets add to the list rather than paging through it */}
      <div className="flex flex-col items-center gap-3 border-t border-gray-200 dark:border-gray-700 pt-6">
        <p className="text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
          {remaining > 0
            ? `Showing ${suggestions.length} of ${totalCount} items`
            : totalCount === 1
              ? '1 item shown'
              : `All ${totalCount} items shown`}
        </p>
        {remaining > 0 && (
          <>
            <div className="h-1 w-40 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary-600"
                style={{ width: `${(suggestions.length / totalCount) * 100}%` }}
              />
            </div>
            <button
              type="button"
              onClick={onLoadMore}
              className={`flex h-11 w-full items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 sm:max-w-xs`}
            >
              Load {Math.min(batchSize, remaining)} more
            </button>
          </>
        )}
        <button
          type="button"
          onClick={backToTop}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-medium text-primary-600 dark:text-primary-400 hover:underline`}
        >
          <ArrowUpIcon className="h-4 w-4" aria-hidden="true" />
          Back to top
        </button>
      </div>
    </div>
  )
}
