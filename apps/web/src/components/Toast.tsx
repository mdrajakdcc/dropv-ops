import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export type ToastType = 'error' | 'success';

export type ToastInput = {
  type: ToastType;
  message: string;
  title?: string;
  duration?: number;
};

type ToastItem = ToastInput & {
  id: string;
  leaving?: boolean;
};

type ToastApi = {
  push: (input: ToastInput) => string;
  dismiss: (id: string) => void;
  error: (message: string, opts?: Omit<ToastInput, 'type' | 'message'>) => string;
  success: (message: string, opts?: Omit<ToastInput, 'type' | 'message'>) => string;
};

const DEFAULT_DURATION = 4500;
const EXIT_MS = 200;

const defaultTitles: Record<ToastType, string> = {
  error: 'Something went wrong',
  success: 'Done',
};

let bridge: ToastApi | null = null;

export const toast: ToastApi = {
  push(input) {
    if (!bridge) {
      console.warn('[toast] ToastProvider is not mounted');
      return '';
    }
    return bridge.push(input);
  },
  dismiss(id) {
    bridge?.dismiss(id);
  },
  error(message, opts) {
    return toast.push({ type: 'error', message, ...opts });
  },
  success(message, opts) {
    return toast.push({ type: 'success', message, ...opts });
  },
};

const ToastContext = createContext<ToastApi | null>(null);

function nextId() {
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const duration = item.duration ?? DEFAULT_DURATION;
  const remaining = useRef(duration);
  const startedAt = useRef(Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const arm = useCallback(() => {
    clear();
    if (remaining.current <= 0) {
      onDismiss(item.id);
      return;
    }
    startedAt.current = Date.now();
    timer.current = setTimeout(() => onDismiss(item.id), remaining.current);
  }, [clear, item.id, onDismiss]);

  useEffect(() => {
    arm();
    return clear;
  }, [arm, clear]);

  function pause() {
    clear();
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
  }

  function resume() {
    arm();
  }

  const title = item.title ?? defaultTitles[item.type];
  const icon = item.type === 'error' ? '!' : '✓';

  return (
    <div
      className={`toast toast-${item.type}${item.leaving ? ' toast-leaving' : ''}`}
      role="status"
      aria-live="polite"
      onMouseEnter={pause}
      onMouseLeave={resume}
    >
      <span className="toast-accent" aria-hidden />
      <span className="toast-icon" aria-hidden>
        {icon}
      </span>
      <div className="toast-body">
        <p className="toast-title">{title}</p>
        <p className="toast-message">{item.message}</p>
      </div>
      <button
        type="button"
        className="toast-close"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(item.id)}
      >
        ×
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const exitTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((t) => t.id === id);
      if (!target || target.leaving) return prev;
      return prev.map((t) => (t.id === id ? { ...t, leaving: true } : t));
    });
    const existing = exitTimers.current.get(id);
    if (existing) clearTimeout(existing);
    const t = setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
      exitTimers.current.delete(id);
    }, EXIT_MS);
    exitTimers.current.set(id, t);
  }, []);

  const push = useCallback(
    (input: ToastInput) => {
      const id = nextId();
      setItems((prev) => [...prev, { ...input, id }]);
      return id;
    },
    []
  );

  const api = useMemo<ToastApi>(
    () => ({
      push,
      dismiss,
      error(message, opts) {
        return push({ type: 'error', message, ...opts });
      },
      success(message, opts) {
        return push({ type: 'success', message, ...opts });
      },
    }),
    [push, dismiss]
  );

  useEffect(() => {
    bridge = api;
    return () => {
      if (bridge === api) bridge = null;
      for (const t of exitTimers.current.values()) clearTimeout(t);
      exitTimers.current.clear();
    };
  }, [api]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-viewport" aria-label="Notifications">
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
