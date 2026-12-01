"use client"

import { KeyRound, MonitorSmartphone, Trash2, Tv, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useRef, useState, useTransition } from "react"
import { cancelPairingCode, createPairingCode, removePairedDevice, setTvAccess } from "@/actions/tv"
import { SettingsGroup, SettingsRow } from "@/components/SettingsGroup"
import { Button } from "@/components/ui/Button"
import { Switch } from "@/components/ui/Switch"
import type { PairedDevice } from "@/lib/tv/auth"
import styles from "./TvSettings.module.scss"

type TvSettingsProps = {
  access: boolean
  /** "10.0.1.111:3031" — what to type on the TV. */
  addresses: string[]
  /** False under plain `next dev`, which only listens on this Mac. */
  reachable: boolean
  code: { code: string; expiresAt: number } | null
  devices: PairedDevice[]
}

// Settings → TV (spec 002 US1-B): access switch, address to type, one-time pairing code, paired TVs.
export function TvSettings({ access: initialAccess, addresses, reachable, code, devices }: TvSettingsProps) {
  const t = useTranslations("TvSettings")
  const tErr = useTranslations("Errors")
  const format = useFormatter()
  const router = useRouter()
  const [access, setAccess] = useState(initialAccess)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [now, setNow] = useState(() => Date.now())
  const deviceCount = useRef(devices.length)

  // While a code is showing: tick the countdown, and refresh every 3 s so a TV pairing (which
  // consumes the code) shows up here without a reload.
  useEffect(() => {
    if (!code) return
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const poll = setInterval(() => router.refresh(), 3000)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [code, router])

  useEffect(() => {
    if (devices.length > deviceCount.current) setMessage(t("paired", { name: devices[0]?.name ?? "" }))
    deviceCount.current = devices.length
  }, [devices, t])

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setMessage(null)
      const result = await action()
      if (!result.ok && result.error) setMessage(tErr(result.error))
      router.refresh()
    })

  const left = code ? Math.max(0, Math.ceil((code.expiresAt - now) / 1000)) : 0
  const expired = code !== null && left === 0
  const countdown = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`

  return (
    <>
      <SettingsGroup id="tv" icon={Tv} tone={6} title={t("title")} description={t("description")}>
        <SettingsRow>
          <Switch
            id="tv-access"
            label={t("accessLabel")}
            description={t("accessDescription")}
            checked={access}
            onChange={(e) => {
              const next = e.target.checked
              setAccess(next)
              run(() => setTvAccess(next))
            }}
          />
        </SettingsRow>

        {!reachable && (
          <SettingsRow label={t("notReachableLabel")} description={t("notReachable")} />
        )}

        {reachable && (
          <SettingsRow label={t("addressLabel")} description={addresses.length ? t("addressHint") : t("noAddress")}>
            {addresses.length > 0 && (
              <ul className={styles.tv__addresses}>
                {addresses.map((a) => (
                  <li key={a} className={styles.tv__address}>
                    {a}
                  </li>
                ))}
              </ul>
            )}
          </SettingsRow>
        )}

        <SettingsRow
          label={t("pairLabel")}
          description={access ? t("pairHint") : t("pairNeedsAccess")}
          control={
            code && !expired ? (
              <Button icon={X} label={t("cancelCode")} variant="ghost" disabled={pending} onClick={() => run(cancelPairingCode)} />
            ) : (
              <Button icon={KeyRound} label={t("showCode")} variant="secondary" disabled={!access || !reachable || pending} onClick={() => run(createPairingCode)} />
            )
          }
        >
          {code && !expired && (
            <div className={styles.tv__code}>
              <p className={styles["tv__code-digits"]} aria-label={t("codeLabel", { code: code.code.split("").join(" ") })}>
                {code.code}
              </p>
              {/* The countdown isn't announced every second; the label says how long the code lasts. */}
              <p className={styles["tv__code-expiry"]}>{t("expiresIn", { time: countdown })}</p>
            </div>
          )}
          {expired && <p className={styles.tv__note}>{t("codeExpired")}</p>}
          {message && (
            <p className={styles.tv__note} role="status">
              {message}
            </p>
          )}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup id="tv-devices" icon={MonitorSmartphone} tone={6} title={t("devicesTitle")} description={t("devicesDescription")}>
        {devices.length === 0 ? (
          <SettingsRow description={t("noDevices")} />
        ) : (
          devices.map((d) => (
            <SettingsRow
              key={d.id}
              label={d.name}
              description={[
                t("pairedOn", { date: format.dateTime(new Date(d.pairedAt), { dateStyle: "medium" }) }),
                d.lastSeenAt ? t("lastSeen", { when: format.relativeTime(new Date(d.lastSeenAt), now) }) : t("neverSeen"),
              ].join(" · ")}
              control={
                <Button
                  icon={Trash2}
                  label={t("remove")}
                  ariaLabel={t("removeNamed", { name: d.name })}
                  variant="danger"
                  size="sm"
                  disabled={pending}
                  onClick={() => run(() => removePairedDevice(d.id))}
                />
              }
            />
          ))
        )}
      </SettingsGroup>
    </>
  )
}
