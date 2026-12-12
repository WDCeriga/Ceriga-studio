// The portal test scripts load components with vite's transformWithEsbuild and only provide `React`,
// not react/jsx-runtime. The app's tsconfig uses the automatic runtime, so force classic JSX here.
export * from 'vite';
import { transformWithEsbuild as transform } from 'vite';
export function transformWithEsbuild(code, filename, options = {}, ...rest) {
  return transform(code, filename, { jsx: 'transform', ...options, tsconfigRaw: { compilerOptions: { jsx: 'react' } } }, ...rest);
}
