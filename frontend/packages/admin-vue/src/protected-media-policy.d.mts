export function isProtectedUpload(url: string, apiBase: string, appOrigin?: string): boolean
export function createMediaCache(dispose: (url: string) => void): {
  clear(): void
  acquire(key: string, loader: () => Promise<string>): { promise: Promise<string>; release(): void }
}
