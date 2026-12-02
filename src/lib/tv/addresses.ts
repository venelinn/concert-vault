// Addresses the owner types on the TV (spec 002 research T14): the Mac's non-internal IPv4 addresses.

import { networkInterfaces, type NetworkInterfaceInfo } from "node:os"

export function lanAddresses(port: number, interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): string[] {
  const out = new Set<string>()
  for (const list of Object.values(interfaces)) {
    for (const i of list ?? []) {
      // Link-local (169.254.x.x) addresses are what a Mac falls back to without a network: not reachable.
      if (i.family === "IPv4" && !i.internal && !i.address.startsWith("169.254.")) out.add(`${i.address}:${port}`)
    }
  }
  return [...out]
}
