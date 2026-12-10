# Quickstart: validate watch history, stats and TV search

Prerequisites: Mac app running (`pnpm dev`), Publish to NAS on, TV on 0.4.0+ synced from the NAS; one
concert with named chapters (songs) and one without.

## Automated

```sh
pnpm test                      # song key vectors, session merge (twice → once), stats buckets
pnpm typecheck && pnpm lint
cd tv && ./gradlew testDebugUnitTest   # SongKey vectors, SearchIndex typos/ranking, SessionTracker
```

## On the TV

1. **History (US1)**: play concert A 2 minutes, pause 2 minutes, play 1 more minute, Back. Play concert B
   10 s, Back. Wait for a sync (≤ 1 min). Mac Settings → Stats → Watching: one viewing of A, ~3 min, songs
   reached listed; nothing for B.
2. **Offline**: turn the Mac off, watch A again 1 minute, Mac on, wait: the second viewing appears once.
3. **Stats (US2)**: check week/month bars, tops, "Started, not finished" (A), share seen; open the year
   summary for this year.
4. **Search (US3)**: Mac off. Type `summ` → song suggestion; choose it → concerts with the song and its
   position; choose one → plays from the song. Type `brain adams` → Bryan Adams in the first three.
5. **Voice (US4)**: press the mic, say an artist → text fills, results update.
6. **Rows (US5)**: home shows Recently watched (A) and, once a concert has two viewings, Most played (on
   Home: the TV app has no artist page). Google TV's own Continue watching row is not used (research R7).
7. **Song jump (US6)**: during A with no controls, tap Right → next song (name shows), tap Left within 3 s
   of a song start → previous song; hold Right → scrubs.
8. **On this day (US7)** and **Versions (US8)**: with a concert dated today in a past year, the row shows it;
   from a song, open Versions → Play all → each version plays only its song.
9. **Privacy**: `pnpm publish:site --no-deploy`, then confirm the published database has no
   `watch_session` rows; the NAS catalog has `playCount` only.
