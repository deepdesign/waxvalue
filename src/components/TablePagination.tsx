'use client'

import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'

/*
 * The desktop table's footer, following the Tailwind UI pagination pattern:
 * a result count, then page numbers joined into one control with arrow ends.
 */

interface TablePaginationProps {
  page: number
  totalPages: number
  pageSize: number
  totalItems: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}

const pageSizes = [50, 100, 150, 200, 250]

/** Up to seven slots, always showing the first, last and current pages */
function pageSlots(page: number, total: number): (number | 'gap-before' | 'gap-after')[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  if (total <= 7) return range(1, total)
  if (page <= 4) return [...range(1, 5), 'gap-after', total]
  if (page >= total - 3) return [1, 'gap-before', ...range(total - 4, total)]
  return [1, 'gap-before', ...range(page - 1, page + 1), 'gap-after', total]
}

const slot = 'relative inline-flex h-9 min-w-[36px] items-center justify-center text-sm font-semibold'
const outline = 'ring-1 ring-inset ring-gray-300 dark:ring-gray-700'
const interactive =
  'hover:bg-gray-100 dark:hover:bg-white/5 focus:z-20'
const arrow = `${slot} ${outline} ${interactive} px-2 text-gray-500 dark:text-gray-400 disabled:opacity-50 disabled:hover:bg-transparent`

export function TablePagination({
  page,
  totalPages,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) {
  const first = (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, totalItems)

  return (
    <div className="hidden xl:flex items-center justify-between gap-6 border-t border-gray-200 dark:border-gray-700 py-4">
      <p className="text-sm text-gray-700 dark:text-gray-400">
        Showing <span className="font-medium text-gray-900 dark:text-gray-100">{first}</span> to{' '}
        <span className="font-medium text-gray-900 dark:text-gray-100">{last}</span> of{' '}
        <span className="font-medium text-gray-900 dark:text-gray-100">{totalItems}</span> results
      </p>

      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2">
          <label htmlFor="itemsPerPage" className="text-sm text-gray-700 dark:text-gray-400">
            Per page
          </label>
          <div className="relative">
            <select
              id="itemsPerPage"
              value={pageSize}
              onChange={event => onPageSizeChange(Number(event.target.value))}
              className="h-9 appearance-none rounded-md border-0 bg-transparent dark:bg-transparent py-0 pl-3 pr-9 text-sm font-semibold text-gray-900 dark:text-gray-200 shadow-sm ring-1 ring-inset ring-gray-500 dark:ring-gray-500"
            >
              {pageSizes.map(size => (
                <option key={size} value={size} className="bg-white dark:bg-gray-800">
                  {size}
                </option>
              ))}
            </select>
            <ChevronDownIcon
              className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
          </div>
        </div>

        <nav aria-label="Pagination" className="isolate inline-flex -space-x-px rounded-md shadow-sm">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className={`${arrow} rounded-l-md`}
          >
            <span className="sr-only">Previous page</span>
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </button>

          {pageSlots(page, totalPages).map(item =>
            typeof item !== 'number' ? (
              <span key={item} className={`${slot} ${outline} px-4 text-gray-700 dark:text-gray-400`}>
                …
              </span>
            ) : item === page ? (
              <button
                key={item}
                type="button"
                aria-current="page"
                aria-label={`Page ${item}`}
                className={`${slot} z-10 bg-primary-600 px-4 text-white`}
              >
                {item}
              </button>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                aria-label={`Go to page ${item}`}
                className={`${slot} ${outline} ${interactive} px-4 text-gray-900 dark:text-gray-200`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className={`${arrow} rounded-r-md`}
          >
            <span className="sr-only">Next page</span>
            <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  )
}
