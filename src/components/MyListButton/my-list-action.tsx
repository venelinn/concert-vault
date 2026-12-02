import { MyListButton } from "./MyListButton"

/** PosterGrid `action` for the local app: a compact My list toggle per concert card. */
export function myListAction(ids: string[]) {
  const inList = new Set(ids)
  return function MyListAction(item: { id: string }) {
    return <MyListButton concertId={item.id} inList={inList.has(item.id)} appearance="compact" />
  }
}
