import { test } from "node:test"
import assert from "node:assert/strict"
import { allowRequest, isLoopback, isPrivateLan, normalizePath } from "../../src/lib/tv/access.ts"

const lan = "192.168.1.40"
const allow = (remoteAddress: string | undefined, raw: string, tvAccess = true, isServerAction = false) => {
  const p = normalizePath(raw)
  return p !== null && allowRequest({ remoteAddress, pathname: p.pathname, tvAccess, isServerAction })
}

test("loopback addresses in every form", () => {
  for (const a of ["127.0.0.1", "127.8.9.10", "::1", "::ffff:127.0.0.1", "0:0:0:0:0:0:0:1"]) assert.equal(isLoopback(a), true, a)
  for (const a of [lan, "::ffff:192.168.1.40", "fe80::1", "10.0.0.1", "", undefined, "127.0.0.1.evil"]) assert.equal(isLoopback(a), false, String(a))
})

test("the Mac itself reaches everything, whatever the setting", () => {
  assert.equal(allow("127.0.0.1", "/", false), true)
  assert.equal(allow("::1", "/settings/sources", false, true), true)
})

test("from the LAN only the TV API answers, and only with TV access on", () => {
  assert.equal(allow(lan, "/api/tv/v1/info"), true)
  assert.equal(allow(lan, "/api/tv/v1/media/abc?x=1"), true)
  assert.equal(allow(lan, "/api/tv/v1/info", false), false)
  for (const p of ["/", "/settings", "/catalog?q=x", "/art/abc/sm", "/api/export", "/_next/static/x.js", "/api/tv/v2/info", "/api/tv/v1"]) {
    assert.equal(allow(lan, p), false, p)
  }
})

test("home-network addresses only, never public ones", () => {
  for (const a of ["10.0.1.20", "172.16.0.5", "172.31.255.1", "192.168.1.40", "::ffff:192.168.1.40", "fe80::1", "fd12:3456::1"]) assert.equal(isPrivateLan(a), true, a)
  for (const a of ["8.8.8.8", "172.32.0.1", "192.169.0.1", "11.0.0.1", "2001:db8::1", "::ffff:8.8.8.8", "10.0.0.256", "", undefined]) assert.equal(isPrivateLan(a), false, String(a))
})

test("dev:lan: the owner's laptops get the whole app, public addresses still nothing", () => {
  const lanAll = (remoteAddress: string, raw: string, isServerAction = false) =>
    allowRequest({ remoteAddress, pathname: normalizePath(raw)!.pathname, tvAccess: false, isServerAction, lanBrowsers: true })
  for (const p of ["/", "/settings/publish", "/_next/static/x.js", "/art/abc/sm"]) assert.equal(lanAll(lan, p), true, p)
  assert.equal(lanAll(lan, "/settings/sources", true), true)
  assert.equal(lanAll("8.8.8.8", "/"), false)
  assert.equal(lanAll("8.8.8.8", "/api/tv/v1/info"), false)
})

test("server actions are refused from the LAN even on a TV path", () => {
  assert.equal(allow(lan, "/api/tv/v1/info", true, true), false)
})

test("path tricks resolve before the check", () => {
  assert.equal(allow(lan, "/api/tv/v1/../../settings"), false)
  assert.equal(allow(lan, "/api/tv/v1/%2e%2e/%2e%2e/settings"), false)
  assert.equal(allow(lan, "//api/tv/v1/info"), true)
  assert.equal(normalizePath("/api/tv/v1/../../../settings")?.pathname, "/settings")
  assert.equal(normalizePath("http://evil/api/tv/v1/info"), null)
  assert.equal(normalizePath(undefined), null)
})

test("addresses to type on the TV: external IPv4 only, with the port", async () => {
  const { lanAddresses } = await import("../../src/lib/tv/addresses.ts")
  const ifaces = {
    lo0: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
    en0: [
      { address: "10.0.1.111", family: "IPv4", internal: false },
      { address: "fe80::1", family: "IPv6", internal: false },
    ],
    en5: [{ address: "169.254.3.4", family: "IPv4", internal: false }],
  } as unknown as Parameters<typeof lanAddresses>[1]
  assert.deepEqual(lanAddresses(3000, ifaces), ["10.0.1.111:3000"])
})
