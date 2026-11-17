export function registerServiceWorker() {
  if (import.meta.env.DEV) return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
