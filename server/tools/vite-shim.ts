// The tool handlers were written as Vite dev-server plugins. On the tools server every setting comes from the
// host's environment variables, so loading .env files is not needed.
export const loadEnv = (): Record<string, string> => ({});
export type Plugin = { name: string; configureServer?: (server: unknown) => void };
