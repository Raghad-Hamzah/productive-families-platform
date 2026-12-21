const GUEST_FAVORITES_KEY = 'nataj_guest_favorites';

export function getGuestFavoriteIds(): number[] {
  try {
    const raw = localStorage.getItem(GUEST_FAVORITES_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map((item) => Number(item))
      .filter((num) => Number.isInteger(num) && num > 0);
  } catch {
    return [];
  }
}

export function setGuestFavoriteIds(ids: number[]): void {
  try {
    const unique = Array.from(
      new Set(ids.filter((id) => Number.isInteger(id) && id > 0)),
    );
    if (unique.length === 0) {
      localStorage.removeItem(GUEST_FAVORITES_KEY);
      return;
    }
    localStorage.setItem(GUEST_FAVORITES_KEY, JSON.stringify(unique));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function toggleGuestFavoriteId(productId: number): {
  ids: number[];
  isFavorited: boolean;
} {
  const current = getGuestFavoriteIds();
  const exists = current.includes(productId);
  const next = exists
    ? current.filter((id) => id !== productId)
    : [productId, ...current];
  setGuestFavoriteIds(next);
  return { ids: next, isFavorited: !exists };
}

export function removeGuestFavoriteId(productId: number): number[] {
  const next = getGuestFavoriteIds().filter((id) => id !== productId);
  setGuestFavoriteIds(next);
  return next;
}

export function clearGuestFavorites(): void {
  try {
    localStorage.removeItem(GUEST_FAVORITES_KEY);
  } catch {
    // Ignore
  }
}
