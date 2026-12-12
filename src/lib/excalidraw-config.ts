export {};
declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH: string;
  }
}
// Must run before the editor module: its fonts are served by this intranet.
window.EXCALIDRAW_ASSET_PATH = new URL(
  import.meta.env.BASE_URL + "excalidraw-assets/",
  window.location.origin,
).href;
