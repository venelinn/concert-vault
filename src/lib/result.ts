// Shared result type for server actions (contracts/server-interface.md).
// `error` is a message key under the `Errors` namespace of messages/en.json, with optional values,
// so the UI can show readable, translated text (frontend-rules → Text & Translations).

export type ErrorKey = string

export type Ok<T extends object = object> = { ok: true } & T
export type Err = { ok: false; error: ErrorKey; values?: Record<string, string | number> }
export type Result<T extends object = object> = Ok<T> | Err

export function ok<T extends object>(data?: T): Ok<T> {
  return { ok: true, ...(data ?? ({} as T)) }
}

export function err(error: ErrorKey, values?: Record<string, string | number>): Err {
  return values ? { ok: false, error, values } : { ok: false, error }
}
