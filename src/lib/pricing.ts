export type PriceStatus = 'underpriced' | 'overpriced' | 'fairly_priced'

/** Same 10% bands as the backend scan. */
export function priceStatus(currentPrice: number, suggestedPrice: number): PriceStatus {
  if (suggestedPrice > currentPrice * 1.1) return 'underpriced'
  if (suggestedPrice < currentPrice * 0.9) return 'overpriced'
  return 'fairly_priced'
}
