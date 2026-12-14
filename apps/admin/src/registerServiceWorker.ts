export function registerServiceWorker() {
  if (import.meta.env.DEV || (window as { desktop?: unknown }).desktop) return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
