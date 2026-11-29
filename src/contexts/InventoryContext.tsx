'use client'

import { createContext, useContext, useState, ReactNode } from 'react'
import { loadUserSettings, sortFromSetting } from '@/lib/userSettings'

export interface PriceSuggestion {
  listingId: number
  releaseId: number
  currentPrice: number
  suggestedPrice: number
  originalSuggestedPrice: number
  originalPrice?: number
  currency: string
  basis: string
  status: string
  strategy: string
  condition: string
  /** Copies of the release listed on Discogs, including this one */
  copiesForSale?: number | null
  artist: { name: string }
  title: string
  label: string
  imageUrl?: string
  originalIndex?: number  // For stable sort order
  loadedAt?: number  // When these results arrived
  release?: any
}

interface SortConfig {
  key: 'currentPrice' | 'priceDelta' | 'priceDeltaReverse' | 'currentPriceHigh' | 'currentPriceLow' | 'artist' | 'condition' | 'status' | 'copiesForSale' | null
  direction: 'asc' | 'desc'
}

interface FilterConfig {
  status: string
  priceDirection: string
  condition: string
  priceRange: { min: number | null; max: number | null }
  showFlaggedOnly: boolean
  showFairlyPriced: boolean
}

interface InventoryContextType {
  suggestions: PriceSuggestion[]
  setSuggestions: (suggestions: PriceSuggestion[] | ((prev: PriceSuggestion[]) => PriceSuggestion[])) => void
  isLoading: boolean
  setIsLoading: (loading: boolean) => void
  inventoryCount: number
  setInventoryCount: (count: number) => void
  actualTotalItems: number
  setActualTotalItems: (count: number) => void
  hasInitialized: boolean
  setHasInitialized: (initialized: boolean) => void
  sortConfig: SortConfig
  setSortConfig: (config: SortConfig | ((prev: SortConfig) => SortConfig)) => void
  filters: FilterConfig
  setFilters: (filters: FilterConfig | ((prev: FilterConfig) => FilterConfig)) => void
}

const InventoryContext = createContext<InventoryContextType | undefined>(undefined)

export function InventoryProvider({ children }: { children: ReactNode }) {
  const [suggestions, setSuggestions] = useState<PriceSuggestion[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [inventoryCount, setInventoryCount] = useState(0)
  const [actualTotalItems, setActualTotalItems] = useState(0)
  const [hasInitialized, setHasInitialized] = useState(false)
  const [sortConfig, setSortConfig] = useState<SortConfig>(() => sortFromSetting(loadUserSettings().defaultSort))
  const [filters, setFilters] = useState<FilterConfig>(() => ({
    status: '',
    priceDirection: loadUserSettings().showOnlyUnderpriced ? 'underpriced' : '',
    condition: '',
    priceRange: { min: null, max: null },
    showFlaggedOnly: false,
    showFairlyPriced: true,
  }))

  return (
    <InventoryContext.Provider
      value={{
        suggestions,
        setSuggestions,
        isLoading,
        setIsLoading,
        inventoryCount,
        setInventoryCount,
        actualTotalItems,
        setActualTotalItems,
        hasInitialized,
        setHasInitialized,
        sortConfig,
        setSortConfig,
        filters,
        setFilters,
      }}
    >
      {children}
    </InventoryContext.Provider>
  )
}

export function useInventory() {
  const context = useContext(InventoryContext)
  if (context === undefined) {
    throw new Error('useInventory must be used within an InventoryProvider')
  }
  return context
}

