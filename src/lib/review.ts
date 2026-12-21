import { ext, reviewDestination } from './browser';
import { getStorage } from './storage';

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_REVIEW_KEY = 'firstReviewAt';
const REMINDER_KEY = 'reviewPromptSeen';
const DISMISSED = '1';

// Only the install event sets this deadline. The background worker cannot use localStorage.
export function startReviewWaitingPeriod(): Promise<void> {
  return getStorage().set({ [FIRST_REVIEW_KEY]: Date.now() + 7 * DAY_MS });
}

// Older versions stored '1' for permanent dismissal. A missing date means no wait.
function reminderAt(): number | null {
  const saved = localStorage.getItem(REMINDER_KEY);
  if (saved === null) return 0;
  const date = Number(saved);
  return saved === DISMISSED || !Number.isFinite(date) ? null : date;
}

/** Return the earliest allowed prompt time, or null when prompts are disabled. */
export async function nextReviewAt(): Promise<number | null> {
  try {
    const reminder = reminderAt();
    if (reminder === null) return null;
    const data = await getStorage().get([FIRST_REVIEW_KEY]);
    // Existing installations have no install deadline.
    const first = data[FIRST_REVIEW_KEY] ?? 0;
    return typeof first === 'number' && Number.isFinite(first) ? Math.max(first, reminder) : null;
  } catch {
    return null;
  }
}

export function reserveReviewPrompt(eligibleAt: number): boolean {
  if (Date.now() < eligibleAt) return false;
  return setReminder('shown');
}

export function snoozeReviewPrompt(): boolean {
  return setReminder('declined');
}

function setReminder(reason: 'shown' | 'declined'): boolean {
  try {
    // Another player or Settings may have changed the preference since this tab opened.
    const reminder = reminderAt();
    const now = Date.now();
    if (reminder === null || (reason === 'shown' && reminder > now)) return false;
    localStorage.setItem(REMINDER_KEY, String(now + 14 * DAY_MS));
    return true;
  } catch {
    return false;
  }
}

export function dismissReviewPrompt(): void {
  try {
    localStorage.setItem(REMINDER_KEY, DISMISSED);
  } catch {
    // Storage failure must not prevent opening the review link.
  }
}

export function setupReviewLink(link: HTMLAnchorElement): boolean {
  const destination = reviewDestination(ext.runtime.id, navigator.userAgent);
  if (!destination) return false;
  link.href = destination.url;
  const label = `Leave a review on ${destination.store}`;
  if (link.textContent.trim()) {
    link.title = label;
    link.setAttribute('aria-label', label);
  } else {
    link.textContent = label;
  }
  link.addEventListener('click', dismissReviewPrompt, { once: true });
  return true;
}
