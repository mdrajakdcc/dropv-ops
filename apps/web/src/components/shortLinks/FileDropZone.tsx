import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import { formatFileSize, MAX_SHORT_LINK_FILE_BYTES } from './types';

type Props = {
  disabled?: boolean;
  onFiles: (files: File[]) => void;
};

export function FileDropZone({ disabled, onFiles }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  function takeFiles(list: FileList | null) {
    if (!list?.length) return;
    onFiles(Array.from(list));
  }

  function onDrag(e: DragEvent, over: boolean) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setDragOver(over);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (disabled) return;
    takeFiles(e.dataTransfer.files);
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    takeFiles(e.target.files);
    e.target.value = '';
  }

  return (
    <section
      className={`sl-drop${dragOver ? ' is-over' : ''}${disabled ? ' is-disabled' : ''}`}
      onDragEnter={(e) => onDrag(e, true)}
      onDragOver={(e) => onDrag(e, true)}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) onDrag(e, false);
      }}
      onDrop={onDrop}
    >
      <input
        ref={inputRef}
        type="file"
        className="sl-drop-input"
        disabled={disabled}
        onChange={onPick}
      />
      <button
        type="button"
        className="sl-drop-btn"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        <span className="sl-drop-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none">
            <path
              d="M12 16V4m0 0 4.5 4.5M12 4 7.5 8.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M5 16.5v1.8A1.7 1.7 0 0 0 6.7 20h10.6a1.7 1.7 0 0 0 1.7-1.7v-1.8"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </span>
        <span className="sl-drop-copy">
          <strong>{dragOver ? 'Drop file to upload' : 'Drag and drop a file here'}</strong>
          <span className="sl-drop-browse">or click to browse</span>
          <span className="muted">
            One file, up to {formatFileSize(MAX_SHORT_LINK_FILE_BYTES)}. Generates a short URL and QR
            that downloads the file.
          </span>
        </span>
      </button>
    </section>
  );
}
