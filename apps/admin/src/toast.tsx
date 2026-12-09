import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

type Tone = 'error' | 'success';
type Item = { id: number; tone: Tone; text: string };

const listeners = new Set<(item: Item) => void>();
let counter = 0;
let lastText = '';
let lastAt = 0;

/** Shows a message over whatever the person is looking at, so it never needs scrolling to. */
export function toast(text: string, tone: Tone = 'error') {
  const now = Date.now();
  if (text === lastText && now - lastAt < 4000) return;
  lastText = text;
  lastAt = now;
  const item = { id: ++counter, tone, text };
  listeners.forEach((listener) => listener(item));
}

export function ToastHost() {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const listener = (item: Item) => {
      setItems((current) => [...current.slice(-3), item]);
      window.setTimeout(() => setItems((current) => current.filter((x) => x.id !== item.id)), item.tone === 'error' ? 9000 : 4000);
    };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return (
    <div className="app-toast-host" aria-live="assertive">
      {items.map((item) => (
        <div key={item.id} className={`app-toast app-toast-${item.tone}`} role={item.tone === 'error' ? 'alert' : 'status'}>
          <span>{item.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setItems((current) => current.filter((x) => x.id !== item.id))}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
