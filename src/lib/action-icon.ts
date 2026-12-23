const ACTION_ICONS = {
  marker: 'M6 21V4c4-4 8 4 14 0v10c-6 4-10-4-14 0',
  repeat: 'M17 2l4 4-4 4M21 6H7a4 4 0 0 0-4 4v1m4 11-4-4 4-4m-4 4h14a4 4 0 0 0 4-4v-1',
  timer: 'M9 2h6m-3 0v3m6 2 2-2M12 13l3-3m5 3a8 8 0 1 1-16 0 8 8 0 1 1 16 0Z',
  jump: 'M3 10a9 9 0 1 0 3-5L3 8m0-5v5h5m4-1v5l3 2',
  frameBack: 'M5 5v14m14-1-10-6 10-6z',
  frameForward: 'M19 5v14M5 6l10 6-10 6z',
  camera:
    'M5 6h3l2-3h4l2 3h3a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Zm11 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  waveform: 'M2 10v4m4-8v12m4-15v18m4-13v8m4-11v14m4-9v4',
  muted: 'M3 9h4l5-4v14l-5-4H3zM17 10l5 5m0-5-5 5',
  layout:
    'M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4m-6 0H5a2 2 0 0 1-2-2v-4m5-6h8v6H8z',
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
