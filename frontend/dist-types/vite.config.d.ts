/**
 * Dev proxy: in development we forward `/api/*` and `/ws` to the NestJS
 * backend on :3000 so the browser can use same-origin URLs and avoid CORS
 * gymnastics. Production builds are served behind a reverse proxy that
 * does the same routing.
 */
declare const _default: import("vite").UserConfig;
export default _default;
