export const GUEST_AUTH_DISMISSED_KEY = 'nataj_guest_auth_dismissed';

export function markGuestAuthDismissed() {
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(GUEST_AUTH_DISMISSED_KEY, '1');
  }
}

export function isGuestAuthDismissed(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return window.sessionStorage.getItem(GUEST_AUTH_DISMISSED_KEY) === '1';
}
