// What a members row shows (spec 017), shared by the web pages, the published copy and the TV API.

import type { ArtworkView } from "../artwork/repo.ts"
import { bandMembers, initialsOf, limitRow, lineupFor, toneOf, yearsText } from "./lineup.ts"
import type { Member } from "./store.ts"

export type MemberView = {
  id: string
  name: string
  roles: string[]
  photo: ArtworkView | null
  initials: string
  /** 1–6: the initials circle's tint. */
  tone: number
  /** "1982–1995" on the band page's former members; null elsewhere. */
  years: string | null
}

export type MembersRowData = { list: MemberView[]; more: number }

function toView(m: Member, withYears = false): MemberView {
  return { id: m.id, name: m.name, roles: m.roles, photo: m.photo, initials: initialsOf(m.name), tone: toneOf(m.name), years: withYears ? yearsText(m.spans) : null }
}

/** A concert's row (FR-007): "lineup" (In this concert) or "current" (Members); null when there's nothing to show. */
export function concertMembers(members: Member[], concertDate: string | null): (MembersRowData & { kind: "lineup" | "current" }) | null {
  const lineup = lineupFor(members, concertDate)
  if (lineup.kind === "none") return null
  const { list, more } = limitRow(lineup.members)
  return { kind: lineup.kind, list: list.map((m) => toView(m)), more }
}

/** The band page (FR-008): current members, then former ones with their years. */
export function bandPageMembers(members: Member[]): { current: MembersRowData; former: MembersRowData } | null {
  if (members.length === 0) return null
  const { current, former } = bandMembers(members)
  const cur = limitRow(current)
  const old = limitRow(former)
  return { current: { list: cur.list.map((m) => toView(m)), more: cur.more }, former: { list: old.list.map((m) => toView(m, true)), more: old.more } }
}
