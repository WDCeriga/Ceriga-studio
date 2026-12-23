import { applyImageLooks, type ImageFilterSettings } from './imageFilters';
import { applyImageGrade, type ImageGrade } from '../components/builder/artwork-engine/image/grade';
import { friendlyError } from './friendlyError';

self.onmessage = (event: MessageEvent<{ id: number; data: Uint8ClampedArray; width: number; height: number; settings: ImageFilterSettings; grade?: ImageGrade; original?: Uint8ClampedArray; materialScale?: number }>) => {
  const { id, data, width, height, settings, grade, original, materialScale } = event.data;
  try {
    const pixels = grade ? applyImageGrade(data, width, height, grade) : applyImageLooks(data, width, height, settings, original, materialScale);
    self.postMessage({ id, pixels }, { transfer: [pixels.buffer] });
  } catch (error) {
    self.postMessage({ id, error: friendlyError(error, 'This filter couldn’t be applied to the image. Try a smaller image.') });
  }
};
