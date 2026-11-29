'use client'

import { useState, useEffect, useMemo, useRef, forwardRef, useImperativeHandle, useCallback, memo } from 'react'
import Image from 'next/image'
import {
  XMarkIcon,
  EyeIcon,
  EyeSlashIcon,
  MagnifyingGlassIcon,
  FunnelIcon,
  PencilIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  DocumentMagnifyingGlassIcon,
  ClockIcon,
} from '@heroicons/react/24/outline'
import { PriceSuggestion, FilterState } from '@/types'
import { FilterState as TableFilterState } from './FiltersBar'
import { ApiClient, RepriceResponse, RepriceItemResult, Decision } from '@/lib/apiClient'
import { Button } from '@/components/ui/Button'
import { formatCurrency } from '@/lib/utils'
import { loadUserSettings, rowPadding, UserSettings } from '@/lib/userSettings'
import toast from 'react-hot-toast'
import { useInventory } from '@/contexts/InventoryContext'
import { VinylFactsCard } from '@/components/VinylFactsCard'
import { ApplyButton, PriceControl } from '@/components/PriceControls'
import { SuggestionList } from '@/components/SuggestionList'
import { TablePagination } from '@/components/TablePagination'
import { BulkBar } from '@/components/BulkBar'
import { priceStatus } from '@/lib/pricing'

// Spaced out, as the website limits how many requests it accepts
const SCAN_RECONNECT_DELAY_MS = 8000
const MAX_SCAN_RECONNECTS = 30

// Quick clicks on the price arrows would otherwise fill the screen with messages
const MAX_PRICE_ADJUST_TOASTS = 3
const priceAdjustToastIds: string[] = []

// One save per listing after a short pause, as the website limits how many requests it accepts
const PRICE_SAVE_DELAY_MS = 1500
const priceSaveTimers = new Map<number, ReturnType<typeof setTimeout>>()

function saveSuggestedPrice(listingId: number, newSuggestedPrice: number) {
  clearTimeout(priceSaveTimers.get(listingId))
  priceSaveTimers.set(listingId, setTimeout(() => {
    priceSaveTimers.delete(listingId)
    const sessionId = localStorage.getItem('waxvalue_session_id')
    if (!sessionId) return
    fetch(`/api/backend/inventory/adjust-suggested-price?session_id=${sessionId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listingId, newSuggestedPrice }),
    }).catch(err => {
      // The price on screen has changed; only keeping it after a reload failed
      console.warn('Failed to save price adjustment:', err)
    })
  }, PRICE_SAVE_DELAY_MS))
}

function showPriceAdjustToast(message: string) {
  priceAdjustToastIds.push(toast.success(message))
  while (priceAdjustToastIds.length > MAX_PRICE_ADJUST_TOASTS) {
    // remove() skips the exit animation, so a fourth message never lingers
    toast.remove(priceAdjustToastIds.shift())
  }
}

interface InventoryReviewTableProps {
  filters?: TableFilterState
  onFiltersChange?: (filters: TableFilterState) => void
}

export interface InventoryReviewTableRef {
  simulate: () => void
  isLoading: boolean
}

export const InventoryReviewTable = memo(forwardRef<InventoryReviewTableRef, InventoryReviewTableProps>(
  ({ filters: _filters, onFiltersChange }, ref) => {
  // Use global inventory state from context (persists across navigation)
  const { 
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
    setFilters
  } = useInventory()
  
  // Local component state
  const [repriceResults, setRepriceResults] = useState<RepriceItemResult[]>([])
  const [selectedItems, setSelectedItems] = useState<Set<number>>(new Set())
  const [processingProgress, setProcessingProgress] = useState(() => {
    // Restore progress from localStorage on mount
    try {
      const saved = localStorage.getItem('waxvalue_analysis_progress')
      if (saved) {
        const progress = JSON.parse(saved)
        if (progress.isRunning) {
          return {
            current: progress.current || 0,
            total: progress.total || 0,
            startTime: progress.startTime || Date.now(),
            estimatedTimeRemaining: 0,
            isImporting: true
          }
        }
      }
    } catch (e) {
      console.error('Failed to restore progress:', e)
    }
    return {
    current: 0,
    total: 0,
    startTime: 0,
    estimatedTimeRemaining: 0,
    isImporting: false
    }
  })
  const [hasProcessedInitial, setHasProcessedInitial] = useState(false)
  const [lastRunDate, setLastRunDate] = useState<string | null>(null)
  const [isCountingInventory, setIsCountingInventory] = useState(false)
  const [userSettings, setUserSettings] = useState<UserSettings>(loadUserSettings())
  const [adjustingListingId, setAdjustingListingId] = useState<number | null>(null)

  // Function to fetch inventory count
  const fetchInventoryCount = async () => {
    try {
      setIsCountingInventory(true)
      const sessionId = localStorage.getItem('waxvalue_session_id')
      if (!sessionId) return
      
      const response = await fetch(`/api/backend/inventory/count?session_id=${sessionId}`)
      if (response.ok) {
        const data = await response.json()
        setInventoryCount(data.totalForSale || 0)
        setActualTotalItems(data.totalForSale || 0)
      }
    } catch (error) {
      console.error('Failed to fetch inventory count:', error)
    } finally {
      setIsCountingInventory(false)
    }
  }

  // Function to fetch last run date
  const fetchLastRunDate = async () => {
    try {
      const sessionId = localStorage.getItem('waxvalue_session_id')
      if (!sessionId) return
      
      const response = await fetch(`/api/backend/dashboard/summary?session_id=${sessionId}`)
      if (response.ok) {
        const data = await response.json()
        setLastRunDate(data.lastRunDate)
      }
    } catch (error) {
      // Silently fail - this is not a critical feature
      // The dashboard will still work without the last run date
    }
  }

  // Function to update progress tracking
  const updateProgress = (current: number, total: number) => {
    const now = Date.now()
    const elapsed = now - processingProgress.startTime
    const rate = current / (elapsed / 1000) // items per second
    
    // Save progress to localStorage for background monitoring
    const progressData = {
      isRunning: current < total,
      current,
      total,
      startTime: processingProgress.startTime
    }
    localStorage.setItem('waxvalue_analysis_progress', JSON.stringify(progressData))
    const remaining = total - current
    const estimatedTimeRemaining = rate > 0 ? (remaining / rate) * 1000 : 0

    setProcessingProgress(prev => ({
      ...prev,
      current,
      total,
      estimatedTimeRemaining
    }))
  }

  // Real progress tracking - no simulation needed since we get real data from backend
  const [isApplying, setIsApplying] = useState(false)
  const [applyingItems, setApplyingItems] = useState<Set<number>>(new Set())
  const [appliedItems, setAppliedItems] = useState<Set<number>>(new Set()) // Track successfully applied items (for visual state)
  // Rows whose typed price is not valid yet; they cannot be applied
  const [invalidPriceIds, setInvalidPriceIds] = useState<Set<number>>(new Set())
  const applyTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const setPriceValidity = useCallback((listingId: number, valid: boolean) => {
    setInvalidPriceIds(prev => {
      if (prev.has(listingId) !== valid) return prev
      const next = new Set(prev)
      if (valid) next.delete(listingId)
      else next.add(listingId)
      return next
    })
  }, [])
  const [fadingItems, setFadingItems] = useState<Set<number>>(new Set()) // Track items that are fading out
  const [editingPrice, setEditingPrice] = useState<number | null>(null)
  const [editedPrice, setEditedPrice] = useState<string>('')
  const [factsKey, setFactsKey] = useState(Date.now()) // Force new random facts on each processing
  
  // Use sortConfig from context (persists across navigation)
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(userSettings.itemsPerPage)
  
  // Bulk selection state
  const [isSelectAll, setIsSelectAll] = useState(false)
  // The rows changed by the last bulk apply, for "Undo all"
  const [lastBulk, setLastBulk] = useState<number[]>([])
  const api = new ApiClient({ baseUrl: '/api/backend' })

  useEffect(() => {
    // Check if analysis is still running (restored from localStorage)
    const progressData = localStorage.getItem('waxvalue_analysis_progress')
    const analysisStillRunning = progressData ? JSON.parse(progressData).isRunning : false
    
    // Only fetch suggestions if we haven't initialized yet
    // This prevents unnecessary refetches when navigating back to the dashboard
    if (!hasInitialized) {
      // Don't set loading true here - let fetchSuggestions handle it
      // This prevents flickering when cached data is returned instantly
      if (userSettings.autoAnalyzeOnLogin !== false || analysisStillRunning) {
        fetchSuggestions()
      } else {
        setIsLoading(false)
      }
    } else if (analysisStillRunning) {
      // Analysis is still running from a previous session - restore loading state
      setIsLoading(true)
      // Trigger fetch to get latest progress
      fetchSuggestions()
    } else {
      // We already have data, ensure loading is false and clear any progress
      setIsLoading(false)
      localStorage.removeItem('waxvalue_analysis_progress')
    }
    fetchLastRunDate()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Listen for settings changes
  useEffect(() => {
    const handleStorageChange = () => {
      const newSettings = loadUserSettings()
      setUserSettings(newSettings)
      setItemsPerPage(newSettings.itemsPerPage)
    }

    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      // Clear any ongoing requests when component unmounts
      // Component unmounting - cleaning up streaming requests
    }
  }, [])

  // Reconnecting to a running scan after the connection drops
  const reconnectsRef = useRef(0)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout>>()
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      clearTimeout(reconnectTimerRef.current)
    }
  }, [])

  const fetchSuggestions = async ({ refresh = false } = {}) => {
    // Set once the server is sending the scan, so a later failure means a dropped connection
    let following = false
    let abortController: AbortController | null = null
    
    try {
      setIsLoading(true)
      setFactsKey(Date.now()) // Generate new random facts for this session
      const sessionId = localStorage.getItem('waxvalue_session_id')
      if (!sessionId) {
        setIsLoading(false)
        return
      }
      
      // Check if there's existing progress (rejoining analysis) or starting fresh
      const existingProgress = localStorage.getItem('waxvalue_analysis_progress')
      const isRejoining = existingProgress ? JSON.parse(existingProgress).isRunning : false
      
      if (isRejoining) {
        // Rejoining analysis in progress
        // Keep existing progress, just ensure importing state is set
        setProcessingProgress(prev => ({
          ...prev,
          isImporting: true
        }))
      } else {
        // Starting fresh analysis with progress tracking
        // Set importing state and start progress tracking
        setProcessingProgress({
          current: 0,
          total: 0,
          startTime: Date.now(),
          estimatedTimeRemaining: 0,
          isImporting: true
        })
        
        // Save to localStorage for background monitoring
        const initialProgress = {
          isRunning: true,
          current: 0,
          total: 0,
          startTime: Date.now()
        }
        localStorage.setItem('waxvalue_analysis_progress', JSON.stringify(initialProgress))
      }
      
      // Create abort controller for this request
      abortController = new AbortController()
      
      let response: Response
      try {
        const refreshQuery = refresh ? '&refresh=1' : ''
        response = await fetch(`/api/backend/inventory/suggestions/stream?session_id=${sessionId}${refreshQuery}`, {
          signal: abortController.signal
        })
      } catch (fetchError: any) {
        if (fetchError.name === 'AbortError') {
          // Request was aborted - this is normal when navigating away
          // Stream request aborted (user navigated away)
          return
        }
        throw new Error(`Network error: ${fetchError.message || 'Failed to connect to server'}`)
      }
      
      if (!response.ok) {
        // The website allows only so many requests a minute. Any scan carries on, so ask again shortly
        if (response.status === 429 && reconnectsRef.current < MAX_SCAN_RECONNECTS) {
          if (isMountedRef.current) {
            reconnectsRef.current += 1
            reconnectTimerRef.current = setTimeout(() => fetchSuggestions({ refresh }), SCAN_RECONNECT_DELAY_MS)
          }
          return
        }
        localStorage.removeItem('waxvalue_analysis_progress')
        const errorData = await response.json().catch(() => ({}))
        const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        
        if (response.status === 401) {
          // Session expired or invalid - but only redirect if we're actually in production
          // For local testing, preserve user data even if backend doesn't recognize session
          if (!isLocalhost) {
            // Only clear and redirect in production
            localStorage.removeItem('waxvalue_session_id')
            localStorage.removeItem('waxvalue_user')
            window.location.href = '/auth'
            return
          } else {
            // In local dev, silently handle 401 for UI testing
            // Don't show error or clear data - just stop loading
            console.log('Backend authentication failed (expected in local dev with production session) - UI testing mode')
            setIsLoading(false)
            return
          }
        }
        
        if (response.status === 429) {
          // Rate limiting - handle silently on localhost for UI testing
          if (isLocalhost) {
            console.log('Rate limit hit (429) - silently handled for UI testing mode')
            setIsLoading(false)
            return
          } else {
            toast.error('Too many requests. Please wait a moment and try again.')
            setIsLoading(false)
            return
          }
        }
        
        if (response.status === 500) {
          toast.error('Server error while processing inventory. Please try again or check your Discogs seller settings.')
          setIsLoading(false)
          return
        }
        
        // For other errors on localhost, handle silently for UI testing
        if (isLocalhost) {
          console.log(`HTTP error ${response.status} - silently handled for UI testing mode`)
          setIsLoading(false)
          return
        }
        
        throw new Error(errorData.detail || `HTTP error! status: ${response.status}`)
      }

      // Handle streaming response
      const reader = response.body?.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      const newSuggestions: PriceSuggestion[] = []
      // Set once the server says how the scan ended
      let finished = false
      following = true
      
      if (!reader) {
        throw new Error('No response body reader available')
      }

      try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || '' // Keep incomplete line in buffer
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6))
              
              switch (data.type) {
                case 'total':
                    setProcessingProgress(prev => ({
                      ...prev,
                      total: data.total
                    }))
                  setInventoryCount(data.total)
                  setActualTotalItems(data.total)
                    // Save to localStorage for banner
                    localStorage.setItem('waxvalue_analysis_progress', JSON.stringify({
                      isRunning: true,
                      current: 0,
                      total: data.total,
                      startTime: processingProgress.startTime
                    }))
                  break
                  
                case 'progress':
                    setProcessingProgress(prev => ({
                      ...prev,
                      current: data.current,
                      total: data.total
                    }))
                    // Save to localStorage for banner
                    localStorage.setItem('waxvalue_analysis_progress', JSON.stringify({
                      isRunning: true,
                      current: data.current,
                      total: data.total,
                      startTime: processingProgress.startTime
                    }))
                  break
                  
                case 'suggestion':
                  newSuggestions.push(data.suggestion)
                  break
                  
                case 'complete':
                    // Add originalIndex to maintain stable sort order during user interactions
                    const loadedAt = Date.now()
                    const suggestionsWithIndex = (data.suggestions || []).map((s: any, index: number) => ({
                      ...s,
                      originalIndex: index,
                      loadedAt
                    }))
                    finished = true
                    reconnectsRef.current = 0
                    setSuggestions(suggestionsWithIndex)
                    // New results replace the old rows, so forget what was applied or selected
                    setAppliedItems(new Set())
                    setSelectedItems(new Set())
                    setIsSelectAll(false)
                  setRepriceResults(data.repriceResults || [])
                    setProcessingProgress({
                      current: data.totalItems,
                      total: data.totalItems,
                      startTime: processingProgress.startTime,
                      estimatedTimeRemaining: 0,
                      isImporting: false
                    })
                  setHasProcessedInitial(true)
                  setHasInitialized(true)
                    setIsLoading(false) // Stop loading when analysis completes
                    // Mark that we have data (prevents auto-fetch on refresh and flicker)
                    localStorage.setItem('waxvalue_has_data', 'true')
                  // Clear progress from localStorage as analysis is complete
                  localStorage.removeItem('waxvalue_analysis_progress')
                  // Update last run date after successful data retrieval (with small delay to ensure backend has saved)
                  setTimeout(() => {
                    fetchLastRunDate()
                  }, 500)
                  break
                  
                case 'error':
                    finished = true
                    // Handle "already in progress" gracefully - keep loading state active
                  if (data.error?.includes('already in progress')) {
                      console.info('Analysis already running, will continue polling')
                      // Ensure isImporting stays true to keep loading screen visible
                      setProcessingProgress(prev => ({
                        ...prev,
                        isImporting: true
                      }))
                      // Load any cached suggestions to show partial progress
                    try {
                      const cachedResponse = await fetch(`/api/backend/inventory/suggestions?session_id=${sessionId}`)
                      if (cachedResponse.ok) {
                        const cachedData = await cachedResponse.json()
                          if (cachedData.suggestions && cachedData.suggestions.length > 0) {
                            setSuggestions(cachedData.suggestions)
                        setRepriceResults(cachedData.repriceResults || [])
                            console.info(`Loaded ${cachedData.suggestions.length} cached suggestions while analysis continues`)
                            // Update last run date when cached data is loaded
                            fetchLastRunDate()
                          }
                      }
                    } catch (cacheError) {
                      console.warn('Could not load cached suggestions:', cacheError)
                    }
                      // Keep isLoading true and return to prevent finally block from running
                    return
                  }
                  console.error('Analysis failed:', data.error)
                  toast.error('The analysis failed. Please try again.')
                  setProcessingProgress(prev => ({ ...prev, isImporting: false }))
                  setIsLoading(false)
                  localStorage.removeItem('waxvalue_analysis_progress')
                  break
                  
                case 'status':
                  // Optional: could show status messages
                  break
              }
            } catch (parseError) {
              console.error('Error parsing streaming data:', parseError)
            }
          }
          }
        }
        if (!finished) {
          throw new Error('The analysis stopped before it finished')
        }
      } finally {
        // Clean up the reader
        try {
          reader.releaseLock()
        } catch (e) {
          // Reader might already be released
        }
      }
      
    } catch (error) {
      console.error('Failed to fetch suggestions:', error)
      if (following && reconnectsRef.current < MAX_SCAN_RECONNECTS) {
        // A page that has been left needs no reconnection; returning to it makes a new one
        if (isMountedRef.current) {
          reconnectsRef.current += 1
          reconnectTimerRef.current = setTimeout(() => fetchSuggestions(), SCAN_RECONNECT_DELAY_MS)
        }
        return
      }
      reconnectsRef.current = 0
      toast.error('Failed to load pricing suggestions')
      setProcessingProgress(prev => ({
        ...prev,
        isImporting: false
      }))
      setIsLoading(false)
      localStorage.removeItem('waxvalue_analysis_progress')
    }
    // NOTE: No finally block - isLoading(false) is set explicitly only when analysis completes or fails
    // This prevents the loading screen from closing during polling
  }

  // Scans Discogs again, ignoring the results saved on the server
  const handleSimulateSelection = useCallback(() => {
    localStorage.removeItem('waxvalue_analysis_progress')
    fetchSuggestions({ refresh: true })
  }, [fetchSuggestions]) // eslint-disable-line react-hooks/exhaustive-deps

  // Expose the simulate function to parent component
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({
    simulate: handleSimulateSelection,
    isLoading
  }), [isLoading, handleSimulateSelection])

  // fetchSuggestions function moved to line 239

  // Which rows show, and in what order. Worked out again only for a new sort, filter or set of
  // results, so editing or applying a price never moves a row out from under the pointer.
  const resultsStamp = `${suggestions.length}:${suggestions[0]?.loadedAt ?? ''}`
  const filterKey = JSON.stringify(filters ?? null)
  const [resortCount, setResortCount] = useState(0)
  const workOutRowOrder = () => {
    let filtered = suggestions.filter((suggestion) => {
      if (!filters) return true

      // Show fairly priced filter (hide items within threshold when unchecked)
      if (filters.showFairlyPriced === false) {
        const priceDifference = Math.abs(suggestion.suggestedPrice - suggestion.currentPrice)
        if (priceDifference < (userSettings.minPriceChangeThreshold || 1)) return false
      }

      // Price Direction filter (underpriced, overpriced)
      if (filters.priceDirection && filters.priceDirection !== '') {
        if (filters.priceDirection === 'underpriced' && suggestion.status !== 'underpriced') return false
        if (filters.priceDirection === 'overpriced' && suggestion.status !== 'overpriced') return false
      }

      // Condition filter (M, NM, VG+, etc.)
      if (filters.condition && filters.condition !== '') {
        const suggestionCondition = suggestion.condition || ''
        if (!suggestionCondition.includes(filters.condition)) return false
      }

      // Price range filter (current price range)
      if (filters.priceRange?.min !== null && suggestion.currentPrice < filters.priceRange.min) {
        return false
      }
      if (filters.priceRange?.max !== null && suggestion.currentPrice > filters.priceRange.max) {
        return false
      }

      // Flagged only filter (items with large price differences)
      if (filters.showFlaggedOnly) {
        const priceDifference = Math.abs(suggestion.suggestedPrice - suggestion.currentPrice) / suggestion.currentPrice
        if (priceDifference < 0.25) return false
      }

      return true
    })

    // Apply sorting
    if (sortConfig.key) {
      filtered.sort((a, b) => {
        let aValue, bValue
        
        if (sortConfig.key === 'priceDelta') {
          aValue = a.suggestedPrice - a.currentPrice
          bValue = b.suggestedPrice - b.currentPrice
        } else if (sortConfig.key === 'priceDeltaReverse') {
          aValue = a.currentPrice - a.suggestedPrice
          bValue = b.currentPrice - b.suggestedPrice
        } else if (sortConfig.key === 'currentPriceHigh' || sortConfig.key === 'currentPriceLow') {
          aValue = a.currentPrice
          bValue = b.currentPrice
        } else if (sortConfig.key === 'status') {
          // Sort by status: underpriced first, then overpriced, then fairly_priced
          const statusOrder: { [key: string]: number } = { 'underpriced': 0, 'overpriced': 1, 'fairly_priced': 2 }
          aValue = statusOrder[a.status] ?? 3
          bValue = statusOrder[b.status] ?? 3
        } else if (sortConfig.key === 'artist') {
          aValue = (a.artist?.name || a.artist || '').toString().toLowerCase()
          bValue = (b.artist?.name || b.artist || '').toString().toLowerCase()
        } else if (sortConfig.key === 'copiesForSale') {
          // Unknown counts go to the bottom whichever way the column is sorted
          const unknown = sortConfig.direction === 'asc' ? Infinity : -1
          aValue = a.copiesForSale ?? unknown
          bValue = b.copiesForSale ?? unknown
        } else if (sortConfig.key === 'condition') {
          // By media grade, from Mint down to Poor. Ungraded copies stay at the bottom
          const grades = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P']
          const unknown = sortConfig.direction === 'asc' ? Infinity : -1
          const rank = (condition?: string) => {
            const grade = (condition || '').split(',')[0].replace(/^Media:\s*/, '').trim()
            const index = grades.indexOf(grade)
            return index === -1 ? unknown : index
          }
          aValue = rank(a.condition)
          bValue = rank(b.condition)
        } else {
          // Sort by current price or other numeric fields
          aValue = a[sortConfig.key!]
          bValue = b[sortConfig.key!]
        }
        
        if (aValue < bValue) {
          return sortConfig.direction === 'asc' ? -1 : 1
        }
        if (aValue > bValue) {
          return sortConfig.direction === 'asc' ? 1 : -1
        }
        
        // Use originalIndex as tiebreaker to maintain stable sort order
        const aIndex = (a as any).originalIndex ?? 0
        const bIndex = (b as any).originalIndex ?? 0
        return aIndex - bIndex
      })
    }

    return filtered.map(s => s.listingId)
  }

  // The order on screen. Prices are deliberately left out: see the note above
  const rowOrder = useMemo(
    workOutRowOrder,
    [resultsStamp, filterKey, sortConfig.key, sortConfig.direction, userSettings.minPriceChangeThreshold, resortCount] // eslint-disable-line react-hooks/exhaustive-deps
  )
  // The order the latest prices call for, to know when to offer a re-sort
  const latestOrder = useMemo(
    workOutRowOrder,
    [suggestions, filterKey, sortConfig.key, sortConfig.direction, userSettings.minPriceChangeThreshold] // eslint-disable-line react-hooks/exhaustive-deps
  )
  const isOrderOutOfDate = latestOrder.join() !== rowOrder.join()

  // The rows in that order, with their latest prices
  const filteredAndSortedSuggestions = useMemo(() => {
    const rows = new Map(suggestions.map(s => [s.listingId, s]))
    return rowOrder.flatMap(listingId => rows.get(listingId) ?? [])
  }, [rowOrder, suggestions])

  // Calculate pricing statistics
  const pricingStats = useMemo(() => {
    const overpriced = suggestions.filter(s => s.status === 'overpriced').length
    const underpriced = suggestions.filter(s => s.status === 'underpriced').length
    const fairlyPriced = suggestions.filter(s => s.status === 'fairly_priced').length
    const needsAction = overpriced + underpriced
    
    return { overpriced, underpriced, fairlyPriced, needsAction, total: suggestions.length }
  }, [suggestions])

  // Calculate pagination
  const totalItems = filteredAndSortedSuggestions.length
  const totalPages = Math.ceil(totalItems / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const paginatedSuggestions = filteredAndSortedSuggestions.slice(startIndex, endIndex)
  // Phones and tablets keep the earlier pages on screen and add to them
  const listSuggestions = filteredAndSortedSuggestions.slice(0, endIndex)

  const handleResort = () => {
    setResortCount(count => count + 1)
    // Rows can drop out of a filtered list, leaving fewer pages
    setCurrentPage(page => Math.min(page, Math.max(1, Math.ceil(latestOrder.length / itemsPerPage))))
  }

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [filters, itemsPerPage])

  // Bulk selection handlers
  const handleSelectItem = (listingId: number) => {
    setSelectedItems(prev => {
      const newSet = new Set(prev)
      if (newSet.has(listingId)) {
        newSet.delete(listingId)
      } else {
        newSet.add(listingId)
      }
      return newSet
    })
  }

  const handleSelectAll = () => {
    if (isSelectAll) {
      setSelectedItems(new Set())
      setIsSelectAll(false)
    } else {
      const allIds = new Set(paginatedSuggestions.map(s => s.listingId))
      setSelectedItems(allIds)
      setIsSelectAll(true)
    }
  }

  const handleSetAll = (selected: boolean) => {
    setSelectedItems(selected ? new Set(listSuggestions.map(s => s.listingId)) : new Set())
    setIsSelectAll(selected)
  }

  // Shows rows as applied at once, then records the new current price after a short pause
  const markApplied = (sent: Map<number, number>) => {
    setAppliedItems(prev => new Set([...Array.from(prev), ...Array.from(sent.keys())]))
    setSuggestions(prevSuggestions =>
      prevSuggestions.map(s => {
        const price = sent.get(s.listingId)
        return price === undefined
          ? s
          : { ...s, originalPrice: s.currentPrice, suggestedPrice: price }
      })
    )
    sent.forEach((price, listingId) => {
      applyTimersRef.current.set(listingId, setTimeout(() => {
        setSuggestions(prevSuggestions =>
          prevSuggestions.map(s =>
            s.listingId === listingId ? { ...s, currentPrice: price, status: 'fairly_priced' as const } : s
          )
        )
      }, 2000))
    })
  }

  const undoableIds = lastBulk.filter(id => appliedItems.has(id))

  // Puts back every price from the last bulk apply
  const handleUndoAll = async () => {
    const items = suggestions
      .filter(s => undoableIds.includes(s.listingId) && s.originalPrice !== undefined)
      .map(s => ({ listingId: s.listingId, newPrice: s.originalPrice as number }))
    if (items.length === 0) return

    try {
      setIsApplying(true)
      const result = await api.bulkApplyPrices(items) as any
      const restored = new Map<number, number>(
        items
          .filter(i => (result.results ?? []).some((r: any) => r.success && r.listingId === i.listingId))
          .map(i => [i.listingId, i.newPrice])
      )

      restored.forEach((_, listingId) => clearTimeout(applyTimersRef.current.get(listingId)))
      setAppliedItems(prev => new Set(Array.from(prev).filter(id => !restored.has(id))))
      setSuggestions(prevSuggestions =>
        prevSuggestions.map(s => {
          const price = restored.get(s.listingId)
          return price === undefined
            ? s
            : { ...s, currentPrice: price, originalPrice: undefined, status: priceStatus(price, s.suggestedPrice) }
        })
      )
      setLastBulk(prev => prev.filter(id => !restored.has(id)))

      if (restored.size > 0) toast.success(`Restored ${restored.size} price${restored.size === 1 ? '' : 's'}`)
      if (restored.size < items.length) {
        toast.error(`${items.length - restored.size} prices could not be changed back`)
      }
    } catch (error: any) {
      console.error('Undo all error:', error)
      toast.error(`Couldn't undo: ${error.message || 'the prices were not changed back'}`)
    } finally {
      setIsApplying(false)
    }
  }

  const handleBulkApply = async () => {
    if (selectedItems.size === 0) return
    if (Array.from(selectedItems).some(id => invalidPriceIds.has(id))) {
      toast.error('Fix the invalid price before applying')
      return
    }

    // Send the prices shown on screen. Rows already applied are skipped.
    const items = suggestions
      .filter(s => selectedItems.has(s.listingId) && !appliedItems.has(s.listingId))
      .map(s => ({ listingId: s.listingId, newPrice: s.suggestedPrice }))
    if (items.length === 0) return

    try {
      setIsApplying(true)
      const result = await api.bulkApplyPrices(items) as any

      const succeeded = new Set<number>(
        (result.results ?? []).filter((r: any) => r.success).map((r: any) => r.listingId)
      )
      if (succeeded.size > 0) {
        markApplied(new Map(
          items.filter(i => succeeded.has(i.listingId)).map(i => [i.listingId, i.newPrice])
        ))
        toast.success(`Successfully applied ${succeeded.size} price changes`)
      }

      if (result.errors > 0) {
        console.error('Bulk apply errors:', result.results)
        const failedItems = result.results?.filter((r: any) => !r.success) || []
        const errorMsg = failedItems.length > 0 && failedItems[0].error
          ? failedItems[0].error
          : 'Unknown error'
        toast.error(`${result.errors} items failed to update: ${errorMsg}`)
      }

      setLastBulk(Array.from(succeeded))

      // Clear selection after successful apply
      setSelectedItems(new Set())
      setIsSelectAll(false)

    } catch (error: any) {
      console.error('Bulk apply failed:', error)
      toast.error(error.message || 'Failed to apply price changes')
    } finally {
      setIsApplying(false)
    }
  }

  const handleSort = (key: 'currentPrice' | 'priceDelta' | 'priceDeltaReverse' | 'currentPriceHigh' | 'currentPriceLow' | 'artist' | 'condition' | 'status' | 'copiesForSale') => {
    setSortConfig(prevConfig => {
      if (prevConfig.key === key) {
        // Same column, toggle direction
        return {
          key,
          direction: prevConfig.direction === 'asc' ? 'desc' : 'asc'
        }
      } else {
        // New column, start with ascending
        return {
          key,
          direction: 'asc'
        }
      }
    })
  }

  /** Tells screen readers which column orders the table */
  const ariaSort = (...keys: string[]) => {
    if (!sortConfig.key || !keys.includes(sortConfig.key)) return undefined
    // "priceDelta" orders by suggested minus current, the reverse of the figure shown
    const ascending = (sortConfig.direction === 'asc') !== (sortConfig.key === 'priceDelta')
    return ascending ? 'ascending' : 'descending'
  }

  const setApplyingState = (listingId: number, applying: boolean) => {
    setApplyingItems(prev => {
      const newSet = new Set(prev)
      if (applying) newSet.add(listingId)
      else newSet.delete(listingId)
      return newSet
    })
  }

  const handleApplyIndividual = async (listingId: number) => {
    if (invalidPriceIds.has(listingId)) {
      toast.error('Fix the invalid price before applying')
      return
    }
    try {
      setApplyingState(listingId, true)

      // Find the suggestion to get the suggested price
      const suggestion = suggestions.find(s => s.listingId === listingId)
      if (!suggestion) {
        throw new Error('Suggestion not found')
      }

      await api.applySuggestion(listingId, suggestion.suggestedPrice)
      markApplied(new Map([[listingId, suggestion.suggestedPrice]]))
      toast.success(`Price updated to ${formatCurrency(suggestion.suggestedPrice, suggestion.currency)}`)

    } catch (error: any) {
      console.error('Apply error:', error)
      toast.error(error.message || 'Failed to apply price change')
    } finally {
      setApplyingState(listingId, false)
    }
  }

  // Puts the Discogs listing back to the price it had before Apply
  const handleUndoApply = async (listingId: number) => {
    const suggestion = suggestions.find(s => s.listingId === listingId)
    const previousPrice = suggestion?.originalPrice
    if (!suggestion || previousPrice === undefined) return

    try {
      setApplyingState(listingId, true)
      await api.applySuggestion(listingId, previousPrice)

      clearTimeout(applyTimersRef.current.get(listingId))
      setAppliedItems(prev => {
        const newSet = new Set(prev)
        newSet.delete(listingId)
        return newSet
      })
      setSuggestions(prevSuggestions =>
        prevSuggestions.map(s =>
          s.listingId === listingId
            ? {
                ...s,
                currentPrice: previousPrice,
                originalPrice: undefined,
                status: priceStatus(previousPrice, s.suggestedPrice),
              }
            : s
        )
      )
      toast.success(`Price restored to ${formatCurrency(previousPrice, suggestion.currency)}`)
    } catch (error: any) {
      console.error('Undo error:', error)
      toast.error(`Couldn't undo: ${error.message || 'the price was not changed back'}`)
    } finally {
      setApplyingState(listingId, false)
    }
  }


  // Removed duplicate function - see line 459

  const handleStartEdit = (listingId: number, currentPrice: number) => {
    setEditingPrice(listingId)
    setEditedPrice(currentPrice.toString())
  }

  const handleSaveEdit = async (listingId: number) => {
    try {
      const newPrice = parseFloat(editedPrice)
      if (isNaN(newPrice) || newPrice <= 0) {
        toast.error('Please enter a valid price')
        return
      }

      const response = await fetch('/api/backend/inventory/update-price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listingId, newPrice }),
      })

      if (response.ok) {
        toast.success('Price updated successfully')
        setEditingPrice(null)
        setEditedPrice('')
        fetchSuggestions() // Refresh data
      } else {
        throw new Error('Failed to update price')
      }
    } catch (error) {
      console.error('Update price error:', error)
      toast.error('Failed to update price')
    }
  }

  const handleCancelEdit = () => {
    setEditingPrice(null)
    setEditedPrice('')
  }

  // Arrows pass an adjustment; typing in the price field passes the exact new price
  const handlePriceAdjust = async (listingId: number, adjustment: number, typedPrice?: number) => {
    try {
      const suggestion = suggestions.find(s => s.listingId === listingId)
      if (!suggestion) return

      // Highlights the row being changed
      setAdjustingListingId(listingId)

      const newSuggestedPrice = typedPrice ?? Math.max(0, suggestion.suggestedPrice + adjustment)
      
      // Update the suggestion locally (optimistically)
      setSuggestions(prevSuggestions => 
        prevSuggestions.map(s => 
          s.listingId === listingId 
            ? { ...s, suggestedPrice: newSuggestedPrice }
            : s
        )
      )
      
      // Clear adjusting state after a delay (allows user to make multiple adjustments)
      clearTimeout((window as any).adjustingTimeout)
      ;(window as any).adjustingTimeout = setTimeout(() => {
        setAdjustingListingId(null)
      }, 2000) // Clear after 2 seconds of no adjustments
      
      showPriceAdjustToast(
        typedPrice !== undefined
          ? `Suggested price set to ${formatCurrency(typedPrice, suggestion.currency)}`
          : `Suggested price ${adjustment > 0 ? 'increased' : 'decreased'} by ${formatCurrency(Math.abs(adjustment), suggestion.currency)}`
      )

      saveSuggestedPrice(listingId, newSuggestedPrice)

    } catch (error) {
      console.error('Price adjustment error:', error)
      toast.error('Failed to adjust suggested price')
    }
  }


  // Map condition names to abbreviated codes
  const getConditionCode = (condition: string) => {
    const conditionMap: Record<string, string> = {
      'Mint': 'M',
      'Near Mint': 'NM',
      'Very Good Plus': 'VG+',
      'Very Good': 'VG',
      'Good': 'G',
      'Fair': 'F',
      'Poor': 'P',
    }
    return conditionMap[condition] || condition
  }

  const getConditionBadge = (condition: string) => {
    const styles = {
      Mint: 'badge badge-green',
      'Near Mint': 'badge badge-green',
      'Very Good Plus': 'badge badge-blue',
      'Very Good': 'badge badge-yellow',
      Good: 'badge badge-yellow',
      Fair: 'badge badge-red',
      Poor: 'badge badge-red',
    }
    return <span className={styles[condition as keyof typeof styles] || 'badge'}>{condition}</span>
  }

  const getConditionBadgeCompact = (condition: string) => {
    const styles = {
      Mint: 'badge badge-green',
      'Near Mint': 'badge badge-green',
      'Very Good Plus': 'badge badge-blue',
      'Very Good': 'badge badge-yellow',
      Good: 'badge badge-yellow',
      Fair: 'badge badge-red',
      Poor: 'badge badge-red',
    }
    return <span className={styles[condition as keyof typeof styles] || 'badge'}>{getConditionCode(condition)}</span>
  }


  // Show loading card when actively importing data (analysis running)
  // This ensures users see the fun facts loading screen during analysis
  if (isLoading && processingProgress.isImporting) {
    return (
      <div className="space-y-6">
        {/* Progress sits on the page itself */}
      <div className="py-8 sm:py-12">
        <div className="flex flex-col items-center justify-center text-center max-w-md mx-auto">
          {/* Spinner */}
          <div className="relative mb-6">
            <svg className="wave-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 38.05">
              <path className="wave-line wave-line-1" d="M0.91,15L0.78,15A1,1,0,0,0,0,16v6a1,1,0,1,0,2,0s0,0,0,0V16a1,1,0,0,0-1-1H0.91Z"/>
              <path className="wave-line wave-line-2" d="M6.91,9L6.78,9A1,1,0,0,0,6,10V28a1,1,0,1,0,2,0s0,0,0,0V10A1,1,0,0,0,7,9H6.91Z"/>
              <path className="wave-line wave-line-3" d="M12.91,0L12.78,0A1,1,0,0,0,12,1V37a1,1,0,1,0,2,0s0,0,0,0V1a1,1,0,0,0-1-1H12.91Z"/>
              <path className="wave-line wave-line-4" d="M18.91,10l-0.12,0A1,1,0,0,0,18,11V27a1,1,0,1,0,2,0s0,0,0,0V11a1,1,0,0,0-1-1H18.91Z"/>
              <path className="wave-line wave-line-5" d="M24.91,15l-0.12,0A1,1,0,0,0,24,16v6a1,1,0,0,0,2,0s0,0,0,0V16a1,1,0,0,0-1-1H24.91Z"/>
              <path className="wave-line wave-line-6" d="M30.91,10l-0.12,0A1,1,0,0,0,30,11V27a1,1,0,1,0,2,0s0,0,0,0V11a1,1,0,0,0-1-1H30.91Z"/>
              <path className="wave-line wave-line-7" d="M36.91,0L36.78,0A1,1,0,0,0,36,1V37a1,1,0,1,0,2,0s0,0,0,0V1a1,1,0,0,0-1-1H36.91Z"/>
              <path className="wave-line wave-line-8" d="M42.91,9L42.78,9A1,1,0,0,0,42,10V28a1,1,0,1,0,2,0s0,0,0,0V10a1,1,0,0,0-1-1H42.91Z"/>
              <path className="wave-line wave-line-9" d="M48.91,15l-0.12,0A1,1,0,0,0,48,16v6a1,1,0,1,0,2,0s0,0,0,0V16a1,1,0,0,0-1-1H48.91Z"/>
            </svg>
          </div>
          
          {/* Loading Message */}
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              Analysing your inventory
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
            Pulling data from Discogs and calculating pricing suggestions. 
            <br />
            Due to API rate limits, this may take a few minutes for larger inventories.
          </p>
          
            {/* Progress Indicator with Gradient */}
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 mb-3 overflow-hidden">
            <div 
                className="progress-flow h-3 rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${!isCountingInventory && processingProgress.total > 0 ? Math.min(Math.max((processingProgress.current / processingProgress.total) * 100, 2), 100) : 25}%`
              }}
            ></div>
          </div>
          
          {/* Progress Details */}
          <div className="space-y-1">
            {isCountingInventory ? (
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Counting your inventory items...
              </p>
            ) : processingProgress.isImporting && processingProgress.total > 0 ? (
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Processing {processingProgress.current} of {processingProgress.total} items
              </p>
            ) : processingProgress.total > 0 ? (
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Processing {processingProgress.current} of {processingProgress.total} items
              </p>
            ) : (
              <p className="text-sm text-gray-600 dark:text-gray-400">
                  Analysing your Discogs inventory...
              </p>
            )}
            {processingProgress.estimatedTimeRemaining > 0 && !isCountingInventory && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Estimated time remaining: {Math.ceil(processingProgress.estimatedTimeRemaining / 1000)} seconds
              </p>
            )}
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {isCountingInventory 
                ? 'Getting inventory count from Discogs...'
                : (processingProgress.total > 0 || inventoryCount > 0)
                  ? `Found ${processingProgress.total || inventoryCount} items for sale in your inventory`
                  : 'Fetching inventory data from Discogs...'
              }
            </p>
          </div>
          
        </div>
        </div>

        {/* Vinyl Facts Card */}
        <VinylFactsCard key={factsKey} />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Pricing Suggestions Table - Responsive */}
      <div>
        {/* Header */}
        <div className="py-6 border-b border-gray-200 dark:border-gray-700">
          {/* Last run sits on the subtitle's line, or under it on phones */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-x-4">
            <div>
              <h2 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
                Pricing suggestions
              </h2>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Review and manage suggested price changes for your inventory</p>
            </div>
            {lastRunDate && (
              <div className="flex shrink-0 items-center text-xs leading-5 text-gray-500 dark:text-gray-400">
                <ClockIcon className="h-3.5 w-3.5 mr-1.5" />
                Last run: {new Date(lastRunDate).toLocaleString('en-AU', { 
                  day: '2-digit',
                  month: '2-digit', 
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                  timeZoneName: 'short'
                })}
              </div>
            )}
          </div>
          
          {/* Pricing Summary Statistics */}
          {pricingStats.total > 0 && (
            <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2 sm:gap-4">
              {/* Overpriced */}
              <div className="bg-green-50 dark:bg-green-900/20 min-w-0 break-words rounded-lg p-3 sm:p-4 border border-green-100 dark:border-green-800/30">
                <div className="text-xs font-medium text-green-700 dark:text-green-400 mb-1">Overpriced</div>
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <div className="text-2xl font-bold text-green-600 dark:text-green-400">{pricingStats.overpriced}</div>
                  <div className="text-sm text-green-700 dark:text-green-300">
                    ({pricingStats.total > 0 ? Math.round((pricingStats.overpriced / pricingStats.total) * 100) : 0}%)
                  </div>
                </div>
              </div>
              
              {/* Underpriced */}
              <div className="bg-red-50 dark:bg-red-900/20 min-w-0 break-words rounded-lg p-3 sm:p-4 border border-red-100 dark:border-red-800/30">
                <div className="text-xs font-medium text-red-700 dark:text-red-400 mb-1">Underpriced</div>
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <div className="text-2xl font-bold text-red-600 dark:text-red-400">{pricingStats.underpriced}</div>
                  <div className="text-sm text-red-700 dark:text-red-300">
                    ({pricingStats.total > 0 ? Math.round((pricingStats.underpriced / pricingStats.total) * 100) : 0}%)
                  </div>
                </div>
              </div>
              
              {/* Fairly Priced */}
              <div className="bg-blue-50 dark:bg-blue-900/20 min-w-0 break-words rounded-lg p-3 sm:p-4 border border-blue-100 dark:border-blue-800/30">
                <div className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">Fairly priced</div>
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{pricingStats.fairlyPriced}</div>
                  <div className="text-sm text-blue-700 dark:text-blue-300">
                    ({pricingStats.total > 0 ? Math.round((pricingStats.fairlyPriced / pricingStats.total) * 100) : 0}%)
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        
        {/* Filters Row */}
        <div className="py-4 sm:py-6 border-b border-gray-200 dark:border-gray-700">
            <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-x-4 md:gap-y-1.5 xl:gap-y-3">
              {/* Items count */}
              <div className="order-2 text-sm text-gray-500 dark:text-gray-400 md:order-1 md:mr-auto">
                Showing {filteredAndSortedSuggestions.length} of {actualTotalItems || suggestions.length} items for sale
                {isOrderOutOfDate && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={handleResort}
                      title="Sort and filter again using the latest prices"
                      className="font-medium text-primary-600 dark:text-primary-400 hover:underline"
                    >
                      Re-sort
                    </button>
                  </>
                )}
              </div>
              
              {/* Price Direction Button Group */}
                <div className="order-3 flex flex-wrap md:order-4 md:mr-auto md:inline-flex xl:order-2 xl:mr-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-theme-xs overflow-hidden">
                <button
                  onClick={() => {
                    const newFilters = { ...filters, priceDirection: '' }
                    setFilters(newFilters)
                    onFiltersChange?.(newFilters)
                  }}
                  aria-label="Show all price directions"
                  title="Show all price directions"
                  className={`flex-1 whitespace-nowrap md:flex-none focus-visible:!-outline-offset-2 px-3 sm:px-4 py-2 sm:py-2.5 text-sm font-medium transition-colors ${
                    !filters?.priceDirection
                      ? 'bg-primary-600 text-white'
                      : 'text-gray-700 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/[0.03] hover:text-gray-800 dark:hover:text-gray-200'
                    } sm:rounded-l-lg`}
                >
                  All
                </button>
                <button
                  onClick={() => {
                      const newFilters = { ...filters, priceDirection: 'underpriced' }
                    setFilters(newFilters)
                    onFiltersChange?.(newFilters)
                  }}
                  aria-label="Filter by underpriced items"
                  title="Filter by underpriced items"
                  className={`flex-1 whitespace-nowrap md:flex-none focus-visible:!-outline-offset-2 px-3 sm:px-4 py-2 sm:py-2.5 text-sm font-medium transition-colors sm:border-l border-gray-200 dark:border-gray-700 ${
                      filters?.priceDirection === 'underpriced'
                      ? 'bg-primary-600 text-white'
                      : 'text-gray-700 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/[0.03] hover:text-gray-800 dark:hover:text-gray-200'
                    }`}
                >
                    Underpriced
                </button>
                <button
                  onClick={() => {
                      const newFilters = { ...filters, priceDirection: 'overpriced' }
                    setFilters(newFilters)
                    onFiltersChange?.(newFilters)
                  }}
                  aria-label="Filter by overpriced items"
                  title="Filter by overpriced items"
                  className={`flex-1 whitespace-nowrap md:flex-none focus-visible:!-outline-offset-2 px-3 sm:px-4 py-2 sm:py-2.5 text-sm font-medium transition-colors sm:border-l border-gray-200 dark:border-gray-700 sm:rounded-r-lg ${
                      filters?.priceDirection === 'overpriced'
                      ? 'bg-primary-600 text-white'
                      : 'text-gray-700 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/[0.03] hover:text-gray-800 dark:hover:text-gray-200'
                    }`}
                >
                    Overpriced
                </button>
              </div>

                {/* Show Fairly Priced Checkbox */}
                <div className="order-4 flex items-center md:order-5 xl:order-3">
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={filters?.showFairlyPriced !== false}
                        onChange={(e) => {
                          const newFilters = { ...filters, showFairlyPriced: e.target.checked }
                          setFilters(newFilters)
                          onFiltersChange?.(newFilters)
                        }}
                        aria-label="Show items that are priced within the minimum change threshold. Unchecked to focus on items needing significant price changes."
                        title="Show items that are priced within the minimum change threshold. Unchecked to focus on items needing significant price changes."
                        className="table-checkbox"
                      />
                      <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                        Show fairly priced{' '}
                        <a
                          href="/settings"
                          className="text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 underline"
                          title="Adjust threshold in settings"
                        >
                          ({formatCurrency(userSettings.minPriceChangeThreshold || 1, suggestions[0]?.currency || 'USD')} threshold)
                        </a>
                      </span>
                    </label>
                </div>

              {/* Starts the second line on tablets */}
              <div className="hidden md:order-3 md:block md:basis-full xl:hidden" />

              {/* Refresh analysis */}
                <button
                  onClick={handleSimulateSelection}
                  disabled={isLoading}
                  aria-label="Re-analyse your entire Discogs inventory to get fresh pricing suggestions for all items"
                  title="Re-analyse your entire Discogs inventory to get fresh pricing suggestions for all items"
                  className="order-1 w-full md:order-2 md:w-auto xl:order-4 inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-400 shadow-theme-xs hover:bg-gray-50 dark:hover:bg-gray-700 hover:text-gray-800 dark:hover:text-gray-200 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:focus:ring-primary-400 disabled:opacity-50"
                >
                  <svg
                    className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                    />
                  </svg>
                  {isLoading ? 'Refreshing...' : 'Refresh analysis'}
                </button>
            </div>
        </div>

        {/* Desktop Table */}
        {totalItems > 0 && (
          <div className="w-full hidden xl:block">
          <table style={{ '--row-pad': rowPadding(userSettings.viewDensity) } as React.CSSProperties} className="min-w-full [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-gray-50 dark:[&_thead_th]:bg-gray-900 [&_thead_th]:shadow-[inset_0_-1px_0_#e5e7eb] dark:[&_thead_th]:shadow-[inset_0_-1px_0_#374151] [&_td]:px-4 [&_th]:px-4 [&_td]:align-top [&_th]:whitespace-nowrap [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_tbody_td:first-child]:shadow-[-12px_0_0_var(--tint)] [&_tbody_td:last-child]:shadow-[12px_0_0_var(--tint)] [&_tbody_td]:transition-[box-shadow,color]">
          <thead>
              <tr className="border-gray-200 border-y dark:border-gray-700">
                <th className="w-8 px-3 py-3 text-left">
                  <input
                    type="checkbox"
                    checked={isSelectAll && paginatedSuggestions.length > 0}
                    onChange={handleSelectAll}
                    aria-label="Select all items"
                    title="Select all items"
                    className="table-checkbox"
                  />
                </th>
                <th aria-sort={ariaSort('artist')} className="w-64 px-6 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  <button
                    onClick={() => handleSort('artist')}
                    aria-label={`Sort by release ${sortConfig.key === 'artist' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                    title={`Sort by release ${sortConfig.key === 'artist' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                    className="flex items-center gap-1 hover:text-gray-900 dark:hover:text-gray-100 transition-colors w-full text-left"
                  >
                    RELEASE
                    <svg className={`w-4 h-4 transition-transform ${
                      sortConfig.key === 'artist' && sortConfig.direction === 'asc' ? 'rotate-180' : ''
                    }`} fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                  </button>
                </th>
                <th aria-sort={ariaSort('condition')} className="w-16 px-6 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  <button
                    onClick={() => handleSort('condition')}
                    aria-label={`Sort by condition ${sortConfig.key === 'condition' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                    title={`Sort by condition ${sortConfig.key === 'condition' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                    className="flex items-center gap-1 hover:text-gray-900 dark:hover:text-gray-100 transition-colors w-full text-left"
                  >
                    CONDITION
                    <svg className={`w-3 h-3 transition-transform ${
                      sortConfig.key === 'condition' && sortConfig.direction === 'asc' ? 'rotate-180' : ''
                    }`} fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                  </button>
                </th>
                <th aria-sort={ariaSort('copiesForSale')} className="w-20 px-6 py-3 text-right text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  <div className="flex items-center justify-end">
                    <button
                      onClick={() => handleSort('copiesForSale')}
                      aria-label={`Sort by copies for sale ${sortConfig.key === 'copiesForSale' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                      title="Copies of this release for sale on Discogs, including yours"
                      className="flex items-center gap-1 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
                    >
                      <span>FOR SALE</span>
                      <svg className={`w-4 h-4 transition-transform ${
                        sortConfig.key === 'copiesForSale' && sortConfig.direction === 'asc' ? 'rotate-180' : ''
                      }`} fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                </th>
                <th aria-sort={ariaSort('currentPriceHigh', 'currentPriceLow')} className="w-20 px-6 py-3 text-right text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  <div className="flex items-center justify-end">
                    <button
                      onClick={() => handleSort('currentPriceHigh')}
                      aria-label={`Sort by current price ${(sortConfig.key === 'currentPriceHigh' || sortConfig.key === 'currentPriceLow') ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                      title={`Sort by current price ${(sortConfig.key === 'currentPriceHigh' || sortConfig.key === 'currentPriceLow') ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                      className="flex items-center gap-1 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
                    >
                      <span>CURRENT PRICE</span>
                      <svg className={`w-4 h-4 transition-transform ${
                        (sortConfig.key === 'currentPriceHigh' || sortConfig.key === 'currentPriceLow') && sortConfig.direction === 'asc' ? 'rotate-180' : ''
                      }`} fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                </th>
                <th aria-sort={ariaSort('priceDelta')} className="w-20 px-6 py-3 text-right text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  <div className="flex items-center justify-end">
                    <button
                      onClick={() => handleSort('priceDelta')}
                      aria-label={`Sort by price delta ${sortConfig.key === 'priceDelta' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                      title={`Sort by price delta ${sortConfig.key === 'priceDelta' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                      className="flex items-center gap-1 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
                    >
                      <span>DELTA</span>
                      <svg className={`w-4 h-4 transition-transform ${
                        sortConfig.key === 'priceDelta' && sortConfig.direction === 'asc' ? 'rotate-180' : ''
                      }`} fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                </th>
                <th className="w-20 px-6 py-3 text-center text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  <div className="flex items-center justify-center">
                    <button
                      onClick={() => handleSort('priceDelta')}
                      aria-label={`Sort by suggested price ${sortConfig.key === 'priceDelta' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                      title={`Sort by suggested price ${sortConfig.key === 'priceDelta' ? (sortConfig.direction === 'asc' ? '(ascending)' : '(descending)') : ''}`}
                      className="flex items-center gap-1 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
                    >
                      <span>SUGGESTED PRICE</span>
                      <svg className={`w-4 h-4 transition-transform ${
                        sortConfig.key === 'priceDelta' && sortConfig.direction === 'asc' ? 'rotate-180' : ''
                      }`} fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                </th>
                <th className="w-24 px-6 py-3 text-right text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                  Apply suggested
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
              {paginatedSuggestions.map((suggestion) => {
                const isAdjusting = adjustingListingId === suggestion.listingId
                return (
                  <tr 
                    key={suggestion.listingId} 
                    className={`bg-[var(--tint)] transition-colors ${
                      isAdjusting
                        ? '[--tint:theme(colors.blue.50)] dark:[--tint:theme(colors.blue.900/20%)]'
                        : appliedItems.has(suggestion.listingId)
                        ? '[--tint:theme(colors.green.50/50%)] hover:[--tint:theme(colors.green.100/50%)] dark:[--tint:theme(colors.green.900/10%)] dark:hover:[--tint:theme(colors.green.900/20%)]'
                        : '[--tint:transparent] hover:[--tint:theme(colors.gray.100)] dark:hover:[--tint:theme(colors.gray.800)]'
                    }`}
                  >
                  <td className="w-8 px-3 py-[var(--row-pad)]">
                    <label className="-m-3 flex p-3">
                      <input
                        type="checkbox"
                        checked={selectedItems.has(suggestion.listingId)}
                        onChange={() => handleSelectItem(suggestion.listingId)}
                        aria-label={`Select item ${suggestion.listingId}`}
                        title={`Select item ${suggestion.listingId}`}
                        className="table-checkbox"
                      />
                    </label>
                  </td>
                  <td className="w-64 px-6 py-[var(--row-pad)]">
                    <div className="flex items-start space-x-3">
                      <div className="h-11 w-11 flex-shrink-0">
                        <Image
                          className="h-11 w-11 rounded object-cover border border-gray-200 dark:border-gray-700"
                          src={suggestion.imageUrl || 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDgiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCA0OCA0OCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiBmaWxsPSIjRjNGNEY2Ii8+CjxwYXRoIGQ9Ik0yNCAxNkMyMC42ODYzIDE2IDE4IDE4LjY4NjMgMTggMjJDMjggMjUuMzEzNyAyMC42ODYzIDI4IDE4IDI4QzI4IDMxLjMxMzcgMjAuNjg2MyAzNCAyNCAzNEMyNy4zMTM3IDM0IDMwIDMxLjMxMzcgMzAgMjhDMzAgMjUuMzEzNyAyNy4zMTM3IDI4IDMwIDI4QzMwIDI0LjY4NjMgMjcuMzEzNyAyMiAyNCAyMkMyNy4zMTM3IDIyIDMwIDE5LjMxMzcgMzAgMTZDMzAgMTIuNjg2MyAyNy4zMTM3IDEwIDI0IDEwWiIgZmlsbD0iIzlDQTNBRiIvPgo8L3N2Zz4K'}
                          alt={suggestion.release?.title || 'Album cover'}
                          width={44}
                          height={44}
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDgiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCA0OCA0OCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiBmaWxsPSIjRjNGNEY2Ii8+CjxwYXRoIGQ9Ik0yNCAxNkMyMC42ODYzIDE2IDE4IDE4LjY4NjMgMTggMjJDMjggMjUuMzEzNyAyMC42ODYzIDI4IDE4IDI4QzI4IDMxLjMxMzcgMjAuNjg2MyAzNCAyNCAzNEMyNy4zMTM3IDM0IDMwIDMxLjMxMzcgMzAgMjhDMzAgMjUuMzEzNyAyNy4zMTM3IDI4IDMwIDI4QzMwIDI0LjY4NjMgMjcuMzEzNyAyMiAyNCAyMkMyNy4zMTM3IDIyIDMwIDE5LjMxMzcgMzAgMTZDMzAgMTIuNjg2MyAyNy4zMTM3IDEwIDI0IDEwWiIgZmlsbD0iIzlDQTNBRiIvPgo8L3N2Zz4K';
                          }}
                        />
                      </div>
                      <div className="-mt-1 min-w-[150px] flex-1">
                        <div className="text-sm font-semibold leading-5 text-gray-900 dark:text-gray-100 line-clamp-2">
                          {suggestion.title || 'Unknown Title'}
                        </div>
                        <div className="text-xs font-medium leading-5 text-gray-700 dark:text-gray-300 line-clamp-1">
                          {typeof suggestion.artist === 'object' ? (suggestion.artist as any)?.name : suggestion.artist || 'Unknown Artist'}
                        </div>
                        <div className="text-xs leading-5 text-gray-500 dark:text-gray-400 line-clamp-1">
                          {suggestion.label || 'Unknown Label'}
                        </div>
                        <div className="text-xs leading-5 text-gray-400 dark:text-gray-500">
                          <a
                            href={`https://www.discogs.com/sell/item/${suggestion.listingId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`View item ${suggestion.listingId} on Discogs`}
                            title={`View item ${suggestion.listingId} on Discogs`}
                            className="text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300 font-mono cursor-pointer"
                          >
                            ID: {suggestion.listingId}
                          </a>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="w-16 px-6 pb-[var(--row-pad)] pt-[calc(var(--row-pad)-5px)] whitespace-nowrap">
                    <div className="text-xs">
                      {suggestion.condition.split(', ').map((part, index) => (
                        <div key={index} className="leading-5">
                          {part.includes(':') ? (
                            <>
                              <span className="text-gray-500 dark:text-gray-400">
                                {part.split(':')[0]}:
                              </span>
                              <span className="text-gray-900 dark:text-gray-100">
                                {part.split(':')[1]}
                              </span>
                            </>
                          ) : (
                            <span className="text-gray-900 dark:text-gray-100">
                              {part}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="w-20 px-6 pb-[var(--row-pad)] pt-[calc(var(--row-pad)-4px)] whitespace-nowrap text-sm leading-5 text-gray-900 dark:text-gray-100 text-right tabular-nums">
                    {suggestion.copiesForSale ?? (
                      <span className="text-gray-500 dark:text-gray-400" title="Not known yet. Refresh analysis to fetch it.">–</span>
                    )}
                  </td>
                  <td className="w-20 px-6 pb-[var(--row-pad)] pt-[calc(var(--row-pad)-4px)] whitespace-nowrap text-sm leading-5 text-gray-900 dark:text-gray-100 text-right tabular-nums">
                    <div className="flex flex-col items-end">
                      {appliedItems.has(suggestion.listingId) && suggestion.originalPrice ? (
                        <>
                          <span className="text-green-700 dark:text-green-400 font-medium">
                            {formatCurrency(suggestion.suggestedPrice, suggestion.currency)}
                          </span>
                          <span className="text-gray-500 dark:text-gray-400 line-through text-xs leading-5">
                            <span className="sr-only">was </span>
                            {formatCurrency(suggestion.originalPrice, suggestion.currency)}
                          </span>
                        </>
                      ) : (
                        <div className="font-medium">
                          {formatCurrency(suggestion.currentPrice, suggestion.currency)}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="w-20 px-6 pb-[var(--row-pad)] pt-[calc(var(--row-pad)-4px)] whitespace-nowrap text-sm text-right tabular-nums">
                    <div className={`text-sm font-medium leading-5 ${
                      suggestion.suggestedPrice > suggestion.currentPrice 
                        ? 'text-red-600 dark:text-red-400' // Underpriced = RED (showing negative delta)
                        : suggestion.suggestedPrice < suggestion.currentPrice 
                        ? 'text-green-700 dark:text-green-400' // Overpriced = GREEN (showing positive delta)
                        : 'text-gray-500 dark:text-gray-400'
                    }`}>
                      {(() => {
                        const delta = suggestion.currentPrice - suggestion.suggestedPrice
                        return `${delta >= 0 ? '+' : ''}${formatCurrency(delta, suggestion.currency)}`
                      })()}
                    </div>
                  </td>
                  <td className="w-20 px-6 py-[var(--row-pad)]">
                    <div className="mx-auto w-36">
                      <PriceControl
                        item={suggestion}
                        isApplied={appliedItems.has(suggestion.listingId)}
                        onAdjust={handlePriceAdjust}
                        onSetPrice={(listingId, price) => handlePriceAdjust(listingId, 0, price)}
                        onInvalidPrice={() => toast.error('Please enter a valid price')}
                        onPriceValidity={setPriceValidity}
                      />
                    </div>
                  </td>
                  <td className="w-24 px-6 py-[var(--row-pad)]">
                    <div className="ml-auto w-20">
                      <ApplyButton
                        item={suggestion}
                        isApplied={appliedItems.has(suggestion.listingId)}
                        isApplying={applyingItems.has(suggestion.listingId)}
                        selectionActive={selectedItems.size > 0}
                        isInvalid={invalidPriceIds.has(suggestion.listingId)}
                        onApply={handleApplyIndividual}
                        onUndo={handleUndoApply}
                      />
                    </div>
                  </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        )}
        
        {/* Phone and tablet list */}
        {totalItems > 0 && (
          <div className="xl:hidden">
            <SuggestionList
              suggestions={listSuggestions}
              rowPadding={rowPadding(userSettings.viewDensity)}
              totalCount={totalItems}
              batchSize={itemsPerPage}
              onLoadMore={() => setCurrentPage(page => page + 1)}
              selectedItems={selectedItems}
              appliedItems={appliedItems}
              applyingItems={applyingItems}
              invalidPriceIds={invalidPriceIds}
              adjustingListingId={adjustingListingId}
              sort={sortConfig}
              onSortChange={setSortConfig}
              onSortColumn={handleSort}
              onSelect={handleSelectItem}
              onSelectAll={handleSetAll}
              onAdjust={handlePriceAdjust}
              onSetPrice={(listingId, price) => handlePriceAdjust(listingId, 0, price)}
              onInvalidPrice={() => toast.error('Please enter a valid price')}
              onPriceValidity={setPriceValidity}
              onApply={handleApplyIndividual}
              onUndo={handleUndoApply}
            />
          </div>
        )}

        {/* Page controls for the desktop table */}
        {totalItems > 0 && (
          <TablePagination
            page={currentPage}
            totalPages={totalPages}
            pageSize={itemsPerPage}
            totalItems={totalItems}
            onPageChange={setCurrentPage}
            onPageSizeChange={setItemsPerPage}
          />
        )}

        <BulkBar
          selectedCount={selectedItems.size}
          pendingCount={Array.from(selectedItems).filter(id => !appliedItems.has(id)).length}
          hasInvalidPrice={Array.from(selectedItems).some(id => invalidPriceIds.has(id))}
          isBusy={isApplying}
          undoCount={undoableIds.length}
          onClear={() => {
            setSelectedItems(new Set())
            setIsSelectAll(false)
          }}
          onApply={handleBulkApply}
          onUndoAll={handleUndoAll}
          onDismissUndo={() => setLastBulk([])}
        />

        {totalItems === 0 && (
          <div className="text-center py-12">
            <DocumentMagnifyingGlassIcon className="mx-auto h-12 w-12 text-gray-400 dark:text-gray-500" />
            <h3 className="mt-4 text-lg font-medium text-gray-900 dark:text-gray-100">
              {suggestions.length === 0 ? 'No pricing suggestions yet' : 'No suggestions found'}
            </h3>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
              {suggestions.length === 0
                ? 'Run a pricing analysis to see suggested prices for your Discogs inventory.'
                : 'Try adjusting your filters to see more results.'}
            </p>
            {suggestions.length === 0 && (
              <div className="mt-6">
                <Button 
                  variant="primary" 
                  onClick={handleSimulateSelection}
                  aria-label="Run pricing analysis to get recommendations for your Discogs inventory"
                  title="Run pricing analysis to get recommendations for your Discogs inventory"
                >
                  Run pricing analysis
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}))

InventoryReviewTable.displayName = 'InventoryReviewTable'

