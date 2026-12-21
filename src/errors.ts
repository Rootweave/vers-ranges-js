/** Thrown for an invalid VERS string, an invalid version, or an unsupported operation. */
export class VersError extends Error {
  constructor (message: string) {
    super(message)
    this.name = 'VersError'
  }
}
