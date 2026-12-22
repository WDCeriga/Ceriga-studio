import { makeFilms, type FilmJob } from './printSeparations';
import { friendlyError } from './friendlyError';

self.onmessage = async (event: MessageEvent<FilmJob>) => {
  try { const files = await makeFilms(event.data); self.postMessage({ files }, { transfer: files.map(file => file.data.buffer as ArrayBuffer) }); }
  catch (error) { self.postMessage({ error: friendlyError(error, 'The print files could not be made. Try a smaller print size.') }); }
};
