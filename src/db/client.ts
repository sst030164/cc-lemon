/** Worker への RPC クライアント */
declare const __FOODS_VERSION__: string;

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const { id, result, error } = e.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (error) p.reject(new Error(error));
      else p.resolve(result);
    };
  }
  return worker;
}

export function call<T = unknown>(op: string, ...args: unknown[]): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, op, args });
  });
}

export function initDb(): Promise<{ persistent: boolean; foodCount: number }> {
  const url = new URL('foods.sqlite.gz', document.baseURI).href;
  return call('init', url, __FOODS_VERSION__);
}
