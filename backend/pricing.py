"""Matching a listing to the right Discogs price suggestion."""

import logging
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)


def get_listing_currency(listing: Dict[str, Any]) -> Optional[str]:
    """Discogs puts a listing's currency inside its price: {"value": 30, "currency": "AUD"}."""
    price = listing.get("price")
    if isinstance(price, dict) and price.get("currency"):
        return price["currency"]
    return listing.get("currency")


def match_price_suggestion(
    price_suggestions: Dict[str, Any],
    condition: str,
    listing_currency: Optional[str] = None,
) -> Tuple[Optional[float], Optional[str]]:
    """
    Return (price, grade) for exactly the listing's media grade, or (None, None).

    Grade names overlap ("Very Good" is part of "Very Good Plus (VG+)"), so only a
    whole-name match is safe. A listing with no matching grade, or a suggestion in
    another currency, is left without a suggestion rather than priced on a guess.
    """
    wanted = (condition or "").strip().lower()
    if not wanted:
        return None, None

    for grade, data in price_suggestions.items():
        if grade.strip().lower() != wanted:
            continue
        if not isinstance(data, dict) or data.get("value") is None:
            return None, None
        currency = data.get("currency")
        if currency and listing_currency and currency != listing_currency:
            logger.warning(
                "Skipping suggestion in %s for a listing priced in %s", currency, listing_currency
            )
            return None, None
        return float(data["value"]), grade

    return None, None


def price_status(current_price: float, suggested_price: float) -> str:
    """The same 10% bands as the scan."""
    if suggested_price > current_price * 1.1:
        return "underpriced"
    if suggested_price < current_price * 0.9:
        return "overpriced"
    return "fairly_priced"


def record_applied_prices(
    suggestions: List[Dict[str, Any]], applied: Dict[int, float]
) -> List[Dict[str, Any]]:
    """
    Return the saved suggestions with the prices just sent to Discogs, so reloading
    the dashboard does not show the old ones.
    """
    return [
        {
            **item,
            "currentPrice": applied[item.get("listingId")],
            "status": price_status(applied[item.get("listingId")], item["suggestedPrice"]),
        }
        if item.get("listingId") in applied
        else item
        for item in suggestions
    ]


def get_copies_for_sale(client: Any, release_id: int, cache: Dict[int, Optional[int]]) -> Optional[int]:
    """
    How many copies of a release are listed on Discogs, including the user's own.

    Returns None when Discogs does not say. A failed request is not cached and never
    stops the scan.
    """
    if release_id not in cache:
        try:
            count = client.get_marketplace_stats(release_id).get("num_for_sale")
            cache[release_id] = None if count is None else int(count)
        except Exception as error:
            logger.warning("Could not get copies for sale for release %s: %s", release_id, error)
            return None
    return cache[release_id]
