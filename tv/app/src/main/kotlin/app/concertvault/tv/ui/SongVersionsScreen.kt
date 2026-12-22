package app.concertvault.tv.ui

import app.concertvault.tv.data.prettyDate
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.clock
import app.concertvault.tv.data.search.IndexConcert
import app.concertvault.tv.data.search.SongHit
import app.concertvault.tv.data.search.Suggestion
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/** A song's performances, oldest first (undated last). */
fun versionsOf(song: Suggestion, concerts: Map<String, IndexConcert>): List<Pair<SongHit, IndexConcert>> =
    song.hits.mapNotNull { hit -> concerts[hit.concertId]?.let { hit to it } }
        .sortedWith(compareBy<Pair<SongHit, IndexConcert>> { it.second.date == null }.thenBy { it.second.date }.thenBy { it.second.artist })

/**
 * Every concert where a song is played (spec 007 US3 song results and US8 Versions): choose one to play
 * from that song, or play them all back to back.
 */
@Composable
fun SongVersionsScreen(
    song: Suggestion,
    concerts: Map<String, IndexConcert>,
    onPlay: (SongHit) -> Unit,
    onPlayAll: (List<SongHit>) -> Unit,
    /** Save as smart playlist (spec 012 phase 2): already saved → opens it. */
    listSaved: Boolean = false,
    onSaveList: (() -> Unit)? = null,
    onOpenList: () -> Unit = {},
) {
    val guest = song.kind == app.concertvault.tv.data.search.SuggestionKind.Guest
    val versions = remember(song) { versionsOf(song, concerts) }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(Modifier.fillMaxSize().padding(start = 48.dp, end = 48.dp, top = 32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(if (guest) R.string.song_list_guest_kicker else R.string.song_versions).uppercase(), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
        Text(song.label, style = MaterialTheme.typography.headlineMedium)
        Text(
            pluralStringResource(if (guest) R.plurals.song_list_subtitle else R.plurals.song_subtitle, versions.size, versions.size),
            style = MaterialTheme.typography.bodyMedium,
            color = Palette.TextMuted,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (versions.size > 1) {
                PillButton(
                    label = stringResource(if (guest) R.string.song_list_play_all else R.string.song_play_all),
                    icon = Icons.Play,
                    primary = true,
                    onClick = { onPlayAll(versions.map { it.first }) },
                    modifier = Modifier.focusRequester(first),
                )
            }
            if (onSaveList != null) {
                PillButton(
                    label = stringResource(if (listSaved) R.string.song_list_open else R.string.song_list_save),
                    onClick = { if (listSaved) onOpenList() else onSaveList() },
                )
            }
        }
        LazyColumn(contentPadding = PaddingValues(vertical = 12.dp, horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(versions, key = { (hit, _) -> "${hit.concertId}-${hit.fileIndex}-${hit.start}" }) { (hit, concert) ->
                VersionRow(
                    hit = hit,
                    concert = concert,
                    showTitle = guest,
                    onClick = { onPlay(hit) },
                    modifier = if (versions.size <= 1 && hit == versions.first().first) Modifier.focusRequester(first) else Modifier,
                )
            }
        }
    }
}

@Composable
private fun VersionRow(hit: SongHit, concert: IndexConcert, onClick: () -> Unit, modifier: Modifier = Modifier, showTitle: Boolean = false) {
    val backend = LocalBackend.current
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(10.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.02f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Palette.Surface,
            contentColor = Palette.Text,
            focusedContainerColor = Palette.SurfaceRaised,
            focusedContentColor = Palette.Text,
        ),
    ) {
        Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Box(Modifier.size(width = 40.dp, height = 60.dp).clip(RoundedCornerShape(4.dp)).background(Palette.SurfaceRaised)) {
                concert.poster?.let {
                    AsyncImage(model = backend.api.resolve(it), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                // "Various Artists" gives way to the show's title (as on the web).
                val various = isVarious(concert.artist) && concert.title != null
                Text(if (showTitle) hit.title else (if (various) concert.title else concert.artist) ?: concert.title ?: "", style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    listOfNotNull(concert.artist.takeIf { showTitle }, concert.date.prettyDate(), concert.title?.takeIf { concert.artist != null && !(various && !showTitle) }, concert.artist.takeIf { various && !showTitle }, concert.venue, concert.city).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = Palette.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(stringResource(R.string.song_at, clock(hit.start)), style = MaterialTheme.typography.labelLarge)
                hit.end?.let { end ->
                    Text(stringResource(R.string.song_length, clock(end - hit.start)), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                }
            }
        }
    }
}
