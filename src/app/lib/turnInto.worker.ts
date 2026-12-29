import { runTurn } from './turnInto';
self.onmessage = event => {
  try { const result = runTurn(event.data.pixels, event.data.job); (self as unknown as Worker).postMessage({ result }, result && 'data' in result ? [result.data.buffer] : []); }
  catch { (self as unknown as Worker).postMessage({ error: true }); }
};
