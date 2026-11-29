export interface UserSettings {
  itemsPerPage: number
  defaultSort: string
  viewDensity?: 'compact' | 'comfortable' | 'spacious'
  autoAnalyzeOnLogin?: boolean
  minPriceChangeThreshold?: number
  showOnlyUnderpriced?: boolean
}

const DEFAULT_SETTINGS: UserSettings = {
  itemsPerPage: 50,
  defaultSort: 'priceDelta',
  viewDensity: 'comfortable',
  autoAnalyzeOnLogin: true, // Currently we always run analysis on login
  minPriceChangeThreshold: 1,
  showOnlyUnderpriced: false
}

export const loadUserSettings = (): UserSettings => {
  if (typeof window === 'undefined') {
    return DEFAULT_SETTINGS
  }

  try {
    const savedSettings = localStorage.getItem('waxvalue_user_settings')
    if (savedSettings) {
      const parsed = JSON.parse(savedSettings)
      return { ...DEFAULT_SETTINGS, ...parsed }
    }
  } catch (error) {
    console.error('Failed to load user settings:', error)
  }

  return DEFAULT_SETTINGS
}

export const saveUserSettings = (settings: UserSettings): void => {
  if (typeof window === 'undefined') {
    return
  }

  try {
    localStorage.setItem('waxvalue_user_settings', JSON.stringify(settings))
  } catch (error) {
    console.error('Failed to save user settings:', error)
  }
}

type SortKey =
  | 'priceDelta'
  | 'priceDeltaReverse'
  | 'currentPriceHigh'
  | 'currentPriceLow'
  | 'artist'
  | 'condition'
  | 'status'

/** The table order that a "Default sorting" choice stands for */
export function sortFromSetting(value: string): { key: SortKey | null; direction: 'asc' | 'desc' } {
  if (!value) return { key: null, direction: 'asc' }
  const ascending = ['currentPriceLow', 'artist', 'condition', 'status']
  return { key: value as SortKey, direction: ascending.includes(value) ? 'asc' : 'desc' }
}

/** Space above and below each row for a "Table density" choice */
export function rowPadding(density: UserSettings['viewDensity']): string {
  if (density === 'compact') return '12px'
  if (density === 'spacious') return '24px'
  return '16px'
}
