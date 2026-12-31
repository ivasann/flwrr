export function getGardenLevel(words) {
  if (!words || words <= 0) return 0;
  if (words < 120) return 1;
  if (words < 280) return 2;
  return 3;
}

export function gardenMarkSvg(level) {
  if (level === 0) return `<svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="1.2" fill="var(--garden-0)"/></svg>`;
  if (level === 1) return `<svg viewBox="0 0 14 14"><line x1="7" y1="10.5" x2="7" y2="3.8" stroke="var(--garden-1)" stroke-width="1.35" stroke-linecap="round"/></svg>`;
  if (level === 2) return `<svg viewBox="0 0 14 14"><path d="M7 11V5.6M7 7.2C5.2 5.6 4.1 4.6 4.1 3.5M7 7.2C8.8 5.6 9.9 4.6 9.9 3.5" stroke="var(--garden-2)" stroke-width="1.25" fill="none" stroke-linecap="round"/></svg>`;
  return `<svg viewBox="0 0 14 14"><circle cx="7" cy="3.6" r="1.3" fill="var(--garden-3)"/><circle cx="7" cy="10.4" r="1.3" fill="var(--garden-3)"/><circle cx="3.6" cy="7" r="1.3" fill="var(--garden-3)"/><circle cx="10.4" cy="7" r="1.3" fill="var(--garden-3)"/></svg>`;
}
