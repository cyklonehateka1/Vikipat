import React, { useRef, useState } from 'react';
import { FileText, Loader2, Upload, X } from 'lucide-react';
import { toast } from './toast';

type Props = {
  label: string;
  hint?: string;
  accept: string;
  maxMB?: number;
  value?: { url: string; name: string } | null;
  uploading?: boolean;
  onFile: (file: File) => void;
  onClear?: () => void;
};

const isImage = (name: string) => /\.(png|jpe?g|webp|gif|svg)$/i.test(name);
const safe = (url: string) => (/^https?:\/\//i.test(url) ? url : undefined);

/** One upload control for the whole admin app: drop a file, click to browse, see what is attached. */
export function FileDrop({ label, hint, accept, maxMB = 50, value, uploading, onFile, onClear }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = (file?: File) => {
    if (!file) return;
    if (file.size > maxMB * 1024 * 1024) { toast(`${file.name} is larger than ${maxMB} MB`); return; }
    onFile(file);
  };
  return (
    <div className="fd">
      <span className="fd-label">{label}</span>
      <input ref={input} type="file" hidden accept={accept} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; pick(f); }} />
      {uploading ? (
        <div className="fd-card"><Loader2 className="fd-spin" size={18} /><span className="fd-name">Uploading…</span></div>
      ) : value ? (
        <div className="fd-card">
          {isImage(value.name) && safe(value.url) ? <img className="fd-thumb" src={safe(value.url)} alt="" /> : <span className="fd-icon"><FileText size={18} /></span>}
          <a className="fd-name" href={safe(value.url)} target="_blank" rel="noreferrer">{value.name}</a>
          <button type="button" className="fd-btn" onClick={() => input.current?.click()}>Replace</button>
          {onClear && <button type="button" className="fd-x" aria-label="Remove file" onClick={onClear}><X size={14} /></button>}
        </div>
      ) : (
        <button
          type="button"
          className={'fd-drop' + (over ? ' over' : '')}
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}
        >
          <Upload size={20} />
          <strong>Drop a file here or click to browse</strong>
          {hint && <small>{hint}</small>}
        </button>
      )}
    </div>
  );
}
