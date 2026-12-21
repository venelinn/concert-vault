"use server"

// Playlists (spec 011). Owner viewing data, like My list: works in production too (constitution
// 3.10.0), so there's no EDITING_ENABLED gate.

import { revalidatePath } from "next/cache"
import { getDb } from "@/lib/db/connection"
import { addItem, cleanName, createPlaylist, deletePlaylist, getPlaylist, moveItem, removeItem, updatePlaylist, type PlaylistItemInput } from "@/lib/db/playlists"
import { err, ok, type Result } from "@/lib/result"

const done = <T extends object>(data?: T) => {
  revalidatePath("/", "layout")
  return ok(data)
}

/** Ticks or unticks one playlist in "Save to playlist". */
export async function setInPlaylist(input: { playlistId: string; item: PlaylistItemInput; on: boolean }): Promise<Result<{ on: boolean }>> {
  const db = getDb()
  if (!getPlaylist(db, input.playlistId)) return err("playlistNotFound")
  if (input.on) addItem(db, input.playlistId, input.item)
  else removeItem(db, input.playlistId, input.item)
  return done({ on: input.on })
}

/** "New playlist", optionally with the item it was made for. */
export async function newPlaylist(input: { name: string; item?: PlaylistItemInput }): Promise<Result<{ id: string }>> {
  if (!cleanName(input.name)) return err("nameLength")
  const id = createPlaylist(getDb(), input.name, null, input.item)
  return done({ id })
}

export async function editPlaylist(input: { id: string; name?: string; description?: string | null }): Promise<Result> {
  if (input.name !== undefined && !cleanName(input.name)) return err("nameLength")
  if (!updatePlaylist(getDb(), input.id, input)) return err("playlistNotFound")
  return done()
}

export async function removePlaylist(input: { id: string }): Promise<Result> {
  deletePlaylist(getDb(), input.id)
  return done()
}

export async function movePlaylistItem(input: { id: string; from: number; to: number }): Promise<Result> {
  if (!moveItem(getDb(), input.id, input.from, input.to)) return err("playlistNotFound")
  return done()
}

export async function removePlaylistItem(input: { id: string; item: PlaylistItemInput }): Promise<Result> {
  if (!removeItem(getDb(), input.id, input.item)) return err("playlistNotFound")
  return done()
}
