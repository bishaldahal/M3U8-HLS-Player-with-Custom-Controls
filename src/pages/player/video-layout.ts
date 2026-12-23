import type { Notify, StreamVideoElement } from './types';

export function setupLayout(
  video: StreamVideoElement,
  controller: HTMLElement,
  dialog: HTMLDialogElement,
  notify: Notify,
) {
  const media = video.nativeEl ?? video;
  const viewport = controller.querySelector<HTMLElement>('.gesture-layer')!;
  const fit = dialog.querySelector<HTMLSelectElement>('#video-fit')!;
  const rotation = dialog.querySelector<HTMLSelectElement>('#video-rotation')!;
  const crop = dialog.querySelector<HTMLSelectElement>('#crop-ratio')!;
  const zoom = dialog.querySelector<HTMLInputElement>('#video-zoom')!;
  const horizontal = dialog.querySelector<HTMLInputElement>('#pan-x')!;
  const vertical = dialog.querySelector<HTMLInputElement>('#pan-y')!;

  const summary = dialog.querySelector<HTMLElement>('#layout-summary')!;
  const cropRow = dialog.querySelector<HTMLElement>('#crop-row')!;
  const panX = dialog.querySelector<HTMLElement>('#pan-x-value')!;
  const panY = dialog.querySelector<HTMLElement>('#pan-y-value')!;
  const zoomValue = dialog.querySelector<HTMLOutputElement>('#zoom-value')!;

  function sizingLabel() {
    const mode = fit.selectedOptions[0].label;
    return fit.value === 'crop' ? mode + ' ' + crop.selectedOptions[0].label : mode;
  }

  function update() {
    const angle = Number(rotation.value);
    const sideways = angle === 90 || angle === 270;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    let mediaWidth = sideways ? height : width;
    let mediaHeight = sideways ? width : height;
    const cropping = fit.value === 'crop';
    cropRow.hidden = !cropping;
    if (cropping) {
      const ratio = Number(crop.value);
      mediaWidth = Math.min(mediaWidth, mediaHeight * ratio);
      mediaHeight = mediaWidth / ratio;
    }

    // Resize the media box before rotating. Controls and the gesture layer stay upright.
    const x = (width - mediaWidth) / 2 + (horizontal.valueAsNumber * width) / 100;
    const y = (height - mediaHeight) / 2 + (vertical.valueAsNumber * height) / 100;
    video.style.width = mediaWidth + 'px';
    video.style.height = mediaHeight + 'px';
    media.style.objectFit = cropping ? 'cover' : fit.value;
    video.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${zoom.valueAsNumber / 100})`;
    const values = [sizingLabel()];
    if (angle) values.push(angle + '°');
    if (zoom.value !== '100') values.push(zoom.value + '%');
    summary.textContent = values.join(' · ');
    zoomValue.value = zoom.value + '%';
    panX.textContent = horizontal.value + '%';
    panY.textContent = vertical.value + '%';
  }

  for (const control of [fit, rotation, crop, zoom, horizontal, vertical]) {
    control.addEventListener('input', update);
  }
  dialog.querySelector('#layout-reset')!.addEventListener('click', () => {
    for (const select of [fit, rotation, crop]) select.selectedIndex = 0;
    for (const slider of [zoom, horizontal, vertical]) slider.value = slider.defaultValue;
    update();
    notify('Layout reset to fit at 100% zoom.', 'layout');
  });
  new ResizeObserver(update).observe(viewport);

  return function cycleVideoSizing() {
    fit.selectedIndex = (fit.selectedIndex + 1) % fit.options.length;
    update();
    notify(`Video sizing · ${sizingLabel()}`, 'layout', 'info');
  };
}

export async function captureFrame(video: StreamVideoElement) {
  const media = video.nativeEl ?? video;
  if (!media.videoWidth || media.readyState < 2)
    throw new Error('Wait for a frame, then try again.');
  if (media.mediaKeys) throw new Error('Frame capture is unavailable for protected video.');
  const canvas = document.createElement('canvas');
  canvas.width = media.videoWidth;
  canvas.height = media.videoHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Frame capture is unavailable.');
  context.drawImage(media, 0, 0);
  const name = `frame-${media.currentTime.toFixed(3)}s.png`;
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!image) throw new Error('Try saving a different frame.');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(image);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  return name;
}
