const ACTION_ICONS = {
  close: 'M6 6l12 12M18 6 6 18',
  pin: 'M14 3 21 10l-2 2-2-1-5 5v3l-7-7h3l5-5-1-2zM8.5 15.5 3 21',
  rename: 'M15 5l4 4M4 16 17.5 2.5a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2L8 20l-5 1z',
  delete: 'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
  play: 'M4 3.45c0-1.07 1.16-1.74 2.09-1.2l7.58 4.55a1.4 1.4 0 0 1 0 2.4l-7.58 4.55A1.39 1.39 0 0 1 4 12.55Z',
} as const;

export type ActionIconName = keyof typeof ACTION_ICONS;

export function actionIcon(name: ActionIconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', name === 'play' ? '0 0 16 16' : '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ACTION_ICONS[name]);
  if (name === 'play') {
    path.setAttribute('fill', 'currentColor');
  } else {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  svg.appendChild(path);
  return svg;
}
