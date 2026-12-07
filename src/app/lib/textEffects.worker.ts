import { applyTextEffects } from './textEffects';
import { friendlyError } from './friendlyError';

self.onmessage = event => {
  try {
    const { data, width, height, effects, assets, scale } = event.data;
    const output = applyTextEffects(data, width, height, effects, assets, scale);
    self.postMessage({ data: output }, { transfer: [output.buffer] });
  } catch (error) {
    self.postMessage({ error: friendlyError(error, 'This text effect couldn’t be shown. Try a different effect or font.') });
  }
};
