/** Thrown only internally by the data-path helpers; `applyPatch` always
 *  catches it and converts it into a `{ ok: false }` result. It must never
 *  escape the package's public API. */
export class DataPathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataPathError";
  }
}
