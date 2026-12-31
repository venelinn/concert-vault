package app.concertvault.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Border
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedButton
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.SetlistStyle
import app.concertvault.tv.data.songLength
import app.concertvault.tv.data.splitGuests
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.clock
import app.concertvault.tv.data.StartAt
import app.concertvault.tv.data.resumeAt
import app.concertvault.tv.data.songsOf
import app.concertvault.tv.data.startAt
import app.concertvault.tv.data.totalSeconds
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch

/**
 * A concert's page: a slowly drifting backdrop, the band's logo, details, Play and My list, and the
 * setlist as a row of songs (OK plays from that song). [onToggleList] saves on the Mac and returns
 * false if that failed (the toggle then flips back).
 */
@Composable
fun ConcertScreen(
    concert: ConcertDetail,
    onPlay: (StartAt?) -> Unit,
    onStartOver: () -> Unit,
    /** Clears the watched mark (and progress) without playing. */
    onMarkUnwatched: () -> Unit,
    onToggleList: suspend (inList: Boolean) -> Boolean,
    /** How the setlist shows (Settings → Playback → Concert page). */
    setlistStyle: SetlistStyle = SetlistStyle.Cards,
    /** The band's members below the setlist (Settings → Playback → Concert page, spec 017). */
    showMembers: Boolean = true,
    /** Opens the artist's other concerts; null hides the button (no others, or no catalog index yet). */
    onMoreFrom: (() -> Unit)? = null,
    /** "Save to playlist" for the whole concert, or (holding OK on a setlist song) for one song (spec 011). */
    onSave: ((item: app.concertvault.tv.data.PlaylistItem, song: String?) -> Unit)? = null,
    /** Plays one of its extras on its own (the "Extras" / "Bonus" folder). */
    onPlayExtra: (app.concertvault.tv.data.PlayableFile) -> Unit = {},
) {
    val backend = LocalBackend.current
    val scope = rememberCoroutineScope()
    var inList by remember(concert.id) { mutableStateOf(concert.inMyList) }
    var listError by remember { mutableStateOf(false) }
    val first = remember { FocusRequester() }
    val songs = remember(concert.id) { songsOf(concert.playlist) }
    val offsets = remember(concert.id) { concert.playlist.runningFold(0.0) { acc, f -> acc + (f.durationSeconds ?: 0.0) } }
    // Refocus the main button whenever the page is (re)loaded, e.g. Play becoming Resume after watching.
    LaunchedEffect(concert) { runCatching { first.requestFocus() } }

    Box(Modifier.fillMaxSize().background(parseColor(concert.color)?.copy(alpha = 0.35f) ?: Palette.Background)) {
        concert.backdrop?.let { url ->
            AsyncImage(
                model = backend.api.resolve(url),
                imageLoader = backend.images,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Palette.Background, 0.45f to Palette.Background.copy(alpha = 0.8f), 1f to Palette.Background.copy(alpha = 0.15f))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.5f to Color.Transparent, 1f to Palette.Background)))

        // The band's members (spec 017) come right after the buttons, then the setlist; the page scrolls when
        // that's taller than the screen (the backdrop stays put). Without members the page fills the screen
        // with the setlist at the bottom, as before.
        val members = concert.members?.takeIf { showMembers && it.list.isNotEmpty() }
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
        val screen = maxHeight
        val pageScroll = rememberScrollState()
        Column(Modifier.fillMaxSize().verticalScroll(pageScroll)) {
        Column(
            Modifier.fillMaxWidth()
                .then(if (members == null) Modifier.height(screen) else Modifier.heightIn(min = screen))
                .padding(top = 40.dp, bottom = 24.dp),
        ) {
            Column(Modifier.padding(start = 48.dp).width(560.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val (head, under) = headline(concert.artist, concert.show, concert.logo)
                BandTitle(head, concert.logo, maxWidth = 280.dp, maxHeight = 84.dp)
                under?.let { Text(it, style = MaterialTheme.typography.headlineMedium, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (concert.metaLine.isNotBlank()) Text(concert.metaLine, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    durationLabel(concert.durationSeconds)?.let { Chip(it) }
                    concert.quality?.let { ResolutionChip(it) }
                    if (concert.subtitles) OutlineChip(stringResource(R.string.closed_captions))
                    concert.soundLabel?.let { OutlineChip(it) }
                    if (concert.progress?.watched == true) Chip(stringResource(R.string.watched))
                    // "Flagged: Sound problem, Wrong chapters" (spec 010).
                    val flagged = concert.flagReasons.mapNotNull { app.concertvault.tv.data.FlagReason.of(it) }
                    if (flagged.isNotEmpty()) FlagChip(stringResource(R.string.concert_flagged, flagged.map { stringResource(app.concertvault.tv.player.flagLabel(it)) }.joinToString(", ")))
                }
                // Left part-way: how far, and how much is left.
                val resume = concert.resumeAt()
                val total = concert.totalSeconds()
                val played = concert.progress?.playedSeconds
                if (resume != null && total != null && played != null && total > 0) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.width(160.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(Palette.Text.copy(alpha = 0.25f))) {
                            Box(Modifier.fillMaxHeight().fillMaxWidth((played / total).toFloat().coerceIn(0f, 1f)).background(Palette.Progress))
                        }
                        durationLabel(total - played)?.let { Text(stringResource(R.string.time_left, it), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted) }
                    }
                }
                concert.plot?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Palette.Text.copy(alpha = 0.85f), maxLines = 3, overflow = TextOverflow.Ellipsis) }
                Spacer(Modifier.height(2.dp))
                val playable = concert.available && concert.playlist.isNotEmpty()
                // Back on the buttons: the page goes back to its very top (focus alone only scrolls them into
                // view, which left the band's logo and title above the screen after visiting the setlist).
                Row(
                    Modifier.onFocusChanged { if (it.hasFocus) scope.launch { pageScroll.animateScrollTo(0) } },
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (resume != null) {
                        PillButton(
                            stringResource(R.string.resume_at, clock(resume.seconds + concert.playlist.take(resume.fileIndex).sumOf { it.durationSeconds ?: 0.0 })),
                            onClick = { onPlay(resume) },
                            icon = Icons.Play,
                            primary = true,
                            enabled = playable,
                            modifier = if (playable) Modifier.focusRequester(first) else Modifier,
                        )
                        IconPillButton(Icons.Previous, stringResource(R.string.start_over), onClick = onStartOver, enabled = playable)
                    } else {
                        PillButton(
                            stringResource(R.string.play),
                            onClick = { onPlay(null) },
                            icon = Icons.Play,
                            primary = true,
                            enabled = playable,
                            modifier = if (playable) Modifier.focusRequester(first) else Modifier,
                        )
                        if (concert.progress?.watched == true) {
                            PillButton(stringResource(R.string.mark_unwatched), onClick = onMarkUnwatched, icon = Icons.Check)
                        }
                    }
                    IconPillButton(
                        if (inList) Icons.Check else Icons.Plus,
                        stringResource(if (inList) R.string.in_my_list else R.string.add_to_my_list),
                        onClick = {
                            val next = !inList
                            inList = next
                            listError = false
                            scope.launch {
                                if (!onToggleList(next)) {
                                    inList = !next
                                    listError = true
                                }
                            }
                        },
                        modifier = if (playable) Modifier else Modifier.focusRequester(first),
                    )
                    onSave?.let { save ->
                        PillButton(stringResource(R.string.playlist_save), onClick = { save(app.concertvault.tv.data.PlaylistItem(concert.id), null) })
                    }
                    onMoreFrom?.let { more ->
                        PillButton(stringResource(R.string.more_from, concert.artist.orEmpty()), onClick = more)
                    }
                }
                // From the NAS copy, an unavailable concert is one whose files aren't on the NAS (spec 003).
                val fromNas = LocalBackend.current.api is app.concertvault.tv.data.nas.NasSource
                if (!concert.available) Text(stringResource(if (fromNas) R.string.nas_not_on_nas else R.string.concert_unavailable), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
                if (listError) Text(stringResource(R.string.my_list_failed), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
                // Its extras, each played on its own.
                if (concert.extras.isNotEmpty()) {
                    Spacer(Modifier.height(6.dp))
                    Text(stringResource(R.string.concert_extras), style = MaterialTheme.typography.titleSmall)
                    androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(concert.extras.size) { i ->
                            val extra = concert.extras[i]
                            val label = listOfNotNull(extra.title ?: stringResource(R.string.concert_extras), durationLabel(extra.durationSeconds)).joinToString(" · ")
                            PillButton(label, onClick = { onPlayExtra(extra) }, icon = Icons.Play, enabled = concert.available)
                        }
                    }
                }
            }

            members?.let { MembersRow(it, Modifier.fillMaxWidth().padding(top = if (songs.isNotEmpty()) 12.dp else 22.dp), compact = songs.isNotEmpty()) }

            if (songs.isNotEmpty()) {
                if (members == null) Spacer(Modifier.weight(1f)) else Spacer(Modifier.height(10.dp))
                Row(Modifier.padding(start = 48.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    // A documentary's parts are chapters, not songs (spec 014).
                    Text(stringResource(if (concert.film) R.string.chapters else R.string.setlist), style = MaterialTheme.typography.titleSmall)
                    Text(stringResource(if (concert.film) R.string.chapters_count else R.string.songs_count, songs.size), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                }
                val played = concert.progress?.takeIf { !it.watched }?.playedSeconds ?: 0.0
                val items = remember(concert.id, played) {
                    songs.map { song ->
                        val (name, guests) = song.splitGuests()
                        val start = (offsets.getOrNull(song.fileIndex) ?: 0.0) + song.startSeconds
                        val length = songLength(songs, song, concert.playlist)
                        SetlistItem(song, name, guests, start, length, played > 0 && length != null && start + length <= played + 1)
                    }
                }
                val total = concert.totalSeconds() ?: items.lastOrNull()?.let { it.start + (it.length ?: 0.0) } ?: 0.0
                // The timeline rests on the song you stopped in.
                val startAt = items.indexOfLast { played > 0 && it.start <= played }.coerceAtLeast(0)
                SetlistView(
                    setlistStyle,
                    items,
                    total,
                    startAt,
                    enabled = concert.available,
                    onHold = onSave?.let { save ->
                        { song: app.concertvault.tv.data.Song ->
                            save(app.concertvault.tv.data.songItem(concert.id, concert.playlist, song, songLength(songs, song, concert.playlist)), song.title)
                        }
                    },
                ) { onPlay(it.startAt()) }
            }
        }
        }
        }
    }
}

