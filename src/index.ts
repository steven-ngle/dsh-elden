// Host half. The plugin runs entirely in the browser — this file only exists
// so dsh loads the package and then serves the client bundle from `dsh.client`.

export const name = 'elden'

interface HostContext {
  logger(name: string): { info(message: string): void }
}

export function apply(ctx: HostContext): void {
  ctx.logger('elden').info('overlays armed; the client half owns the rest')
}
