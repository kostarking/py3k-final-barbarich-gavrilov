SESSION_CATEGORIES = frozenset({'театр', 'кино', 'детям'})
AGE_RATINGS = (0, 6, 10, 12, 14, 16, 18)
DEFAULT_AGE_RATING = 14


def uses_sessions(category: str) -> bool:
    return category.strip().casefold() in SESSION_CATEGORIES
