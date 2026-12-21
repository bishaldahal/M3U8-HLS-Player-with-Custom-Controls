// Keep the original key and permanent opt-out value for existing users.
const REVIEW_KEY = 'reviewPromptSeen';
const DISMISSED = '1';
const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

export function canShowReviewPrompt(): boolean {
  try {
    const value = localStorage.getItem(REVIEW_KEY);
    return value !== DISMISSED && Number(value) <= Date.now();
  } catch {
    return false;
  }
}

function savePreference(value: string): boolean {
  try {
    // A review link may have been opened in another tab while the prompt was visible.
    if (localStorage.getItem(REVIEW_KEY) === DISMISSED) return false;
    localStorage.setItem(REVIEW_KEY, value);
    return true;
  } catch {
    return false;
  }
}

export function snoozeReviewPrompt(): boolean {
  return savePreference(String(Date.now() + TWO_WEEKS_MS));
}

export function dismissReviewPrompt(): void {
  savePreference(DISMISSED);
}
