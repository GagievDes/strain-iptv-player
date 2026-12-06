/// <reference types="vite/client" />

import type { StreamCastApi } from '../electron/preload'

declare global {
  interface Window {
    streamcast?: StreamCastApi
  }
}

export {}
