package app.concertvault.tv.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Shelf
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.roundToInt

/**
 * A rail's measures: 2:3 posters [height] tall, the focused one opened to 16:9 at the same height.
 * [pitch] is one rail's full height, title to next title.
 */
data class RailSize(val height: Dp, val poster: Dp, val open: Dp, val gap: Dp, val title: Dp, val titleGap: Dp, val after: Dp, val logo: Dp) {
    val pitch get() = title + titleGap + height + after

    companion object {
        /** Home: big cards, one rail at a time (Netflix TV). */
        val Large = RailSize(height = 200.dp, poster = 133.dp, open = 356.dp, gap = 14.dp, title = 24.dp, titleGap = 8.dp, after = 30.dp, logo = 44.dp)
        /** Concerts: denser, so a page shows more rails. */
        val Compact = RailSize(height = 150.dp, poster = 100.dp, open = 267.dp, gap = 10.dp, title = 20.dp, titleGap = 6.dp, after = 16.dp, logo = 30.dp)
    }
}
private val CardShape = RoundedCornerShape(8.dp)

/** Where a rail is: the focused card, and [scroll] following it (a float, so cards slide). */
class RailState(start: Int = 0) {
    var index by mutableIntStateOf(start)
    val scroll = Animatable(start.toFloat())
}

/**
 * One Home row, Netflix-TV style: the focused card sits at the left edge, open, and the row slides
 * under it as focus moves. Cards are laid out at a fixed size and only moved, clipped and faded
 * while it slides (no reflow), so it stays smooth on a Chromecast. Keys are handled by Home; this
 * only draws. [open] is 1 while the row has focus (0 = all posters), [selected] the card button the
 * remote has picked.
 */
@Composable
fun Rail(
    shelf: Shelf,
    rail: RailState,
    active: Boolean,
    selected: Int?,
    inList: (ConcertSummary) -> Boolean,
    modifier: Modifier = Modifier,
    /** Marked watched (true) or unwatched here, before the page reloads; null = as loaded. */
    watched: (String) -> Boolean? = { null },
    size: RailSize = RailSize.Large,
    removable: Boolean = false,
    /** The concert whose Play was pressed and is opening (its button reads "Loading…"). */
    loading: String? = null,
    /** The song a card plays from (Search: a song's versions), shown on the open card. */
    song: (concertId: String) -> String? = { null },
) {
    val density = LocalDensity.current
    val open = animateFloatAsState(if (active) 1f else 0f, tween(320), label = "open")
    val geo = remember(density, size) {
        with(density) { RailGeometry(size.poster.toPx(), size.open.toPx(), size.gap.toPx(), size.height.roundToPx()) }
    }
    // Only the cards on screen are composed; this changes once per step, not per frame.
    val first by remember(rail) { derivedStateOf { floor(rail.scroll.value).toInt() } }
    // Wide faces (backdrop, logo, details, buttons) are built ahead, around where the rail last came
    // to rest, never in the frame a slide starts: a key press then only moves layers.
    var settled by remember(rail) { mutableIntStateOf(rail.index) }
    LaunchedEffect(rail) {
        snapshotFlow { rail.scroll.isRunning to rail.index }.collect { (running, index) -> if (!running) settled = index }
    }

    Column(modifier) {
        Text(
            shelf.title,
            style = MaterialTheme.typography.titleMedium,
            color = Palette.Text,
            maxLines = 1,
            modifier = Modifier.height(size.title).padding(start = 48.dp),
        )
        Box(Modifier.padding(top = size.titleGap).fillMaxWidth().height(size.height).padding(start = 48.dp)) {
            val from = (first - 1).coerceAtLeast(0)
            val to = (first + 7).coerceAtMost(shelf.items.lastIndex)
            for (i in from..to) {
                val concert = shelf.items[i].markedWatched(watched(shelf.items[i].id))
                key(concert.id) {
                    RailCard(
                        concert = concert,
                        i = i,
                        rail = rail,
                        open = open,
                        geo = geo,
                        focused = active && i == rail.index,
                        // The wide picture is loaded for the open card and its neighbours only.
                        wide = abs(i - settled) <= 2 || abs(i - rail.index) <= 1,
                        selected = if (active && i == rail.index) selected else null,
                        inList = inList(concert),
                        size = size,
                        removable = removable,
                        loading = concert.id == loading,
                        song = song(concert.id),
                    )
                }
            }
        }
    }
}

private class RailGeometry(val poster: Float, val wide: Float, val gap: Float, val height: Int) {
    /** How open card [i] is (0 poster … 1 wide) at scroll [s] with the row [open] by that much. */
    fun openness(i: Int, s: Float, open: Float) = (1f - abs(i - s)).coerceIn(0f, 1f) * open
    fun x(i: Int, s: Float, open: Float) = (i - s) * (poster + gap) + (wide - poster) * open * (i - s).coerceIn(0f, 1f)
    fun width(i: Int, s: Float, open: Float) = poster + (wide - poster) * openness(i, s, open)
}

@Composable
private fun RailCard(
    concert: ConcertSummary,
    i: Int,
    rail: RailState,
    open: State<Float>,
    geo: RailGeometry,
    focused: Boolean,
    wide: Boolean,
    selected: Int?,
    inList: Boolean,
    size: RailSize,
    removable: Boolean,
    loading: Boolean,
    song: String?,
) {
    val backend = LocalBackend.current
    val wideWidth = size.open
    Box(
        Modifier
            // Position, width and fade are read here, in the layout and draw passes, never in
            // composition: sliding the row doesn't recompose anything.
            .offset { IntOffset(geo.x(i, rail.scroll.value, open.value).roundToInt(), 0) }
            .layout { m, _ ->
                val w = geo.width(i, rail.scroll.value, open.value).roundToInt()
                val p = m.measure(Constraints.fixed(w, geo.height))
                layout(w, geo.height) { p.place(0, 0) }
            }
            .graphicsLayer {
                // Cards leaving on the left fade out as they go.
                alpha = (1f + (i - rail.scroll.value)).coerceIn(0f, 1f)
                clip = true
                shape = CardShape
            }
            .background(parseColor(concert.color) ?: Palette.SurfaceRaised)
            .then(if (focused) Modifier.border(2.dp, Palette.Text, CardShape) else Modifier),
    ) {
        // The card's content is always laid out at the open size, so a changing width never
        // re-measures it; the card's clip shows as much as the current width allows.
        Box(Modifier.wrapContentWidth(Alignment.Start, unbounded = true).requiredWidth(wideWidth).fillMaxHeight()) {
            // Hidden once the wide face fully covers it, so the GPU doesn't paint it underneath.
            Box(Modifier.width(size.poster).fillMaxHeight().graphicsLayer { alpha = if (wide && geo.openness(i, rail.scroll.value, open.value) >= 1f) 0f else 1f }) {
                if (concert.poster != null) {
                    AsyncImage(
                        model = backend.api.resolve(concert.poster),
                        imageLoader = backend.images,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    // No poster: drawn from the artist, the show and the year (spec 005 T030), over the band's
                    // background when a lookup found one, so the row isn't all plain colours.
                    concert.backdrop?.let {
                        AsyncImage(
                            model = backend.api.resolve(it),
                            imageLoader = backend.images,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                    GeneratedPoster(headline(concert.artist, concert.show).first ?: concert.artist, concert.show, concert.date?.take(4), overImage = concert.backdrop != null)
                }
            }
            if (wide) {
                Box(Modifier.fillMaxSize().graphicsLayer { alpha = geo.openness(i, rail.scroll.value, open.value) }) {
                    (concert.backdrop ?: concert.poster)?.let { url ->
                        AsyncImage(
                            model = backend.api.resolve(url),
                            imageLoader = backend.images,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } ?: GeneratedPoster(concert.artist, concert.show, null, textless = true)
                    // One shade (not two stacked) keeps the text readable: fewer full-card fills per frame.
                    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.15f to Color.Transparent, 0.55f to Color.Black.copy(alpha = 0.45f), 1f to Color.Black.copy(alpha = 0.9f))))
                    Column(
                        Modifier.align(Alignment.BottomStart).padding(start = 14.dp, end = 14.dp, bottom = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        val (head, under) = headline(concert.artist, concert.show, concert.logo)
                        if (concert.logo != null) {
                            BandTitle(concert.artist, concert.logo, maxWidth = 160.dp, maxHeight = size.logo)
                        } else {
                            Text(head ?: "", style = MaterialTheme.typography.titleLarge, color = Color.White, maxLines = 1, overflow = if (focused) TextOverflow.Clip else TextOverflow.Ellipsis, modifier = Modifier.width(size.open - 28.dp).scrollIfLong(focused))
                        }
                        CardDetails(concert, under, size.open - 28.dp, focused)
                        // The buttons show once OK is held; until then, a hint.
                        if (selected != null || loading) {
                            CardButtons(concert, selected ?: 0, inList, removable, loading)
                        } else if (song != null) {
                            Text(stringResource(R.string.card_song_hint, song), style = MaterialTheme.typography.labelSmall, color = Palette.Accent, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.width(size.open - 28.dp))
                        } else {
                            Text(stringResource(R.string.card_hold_hint), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.55f), maxLines = 1)
                        }
                    }
                }
            }
        }
        // Marks, on the card's visible right edge.
        if (inList) {
            Box(
                Modifier.align(Alignment.TopEnd).padding(6.dp).size(22.dp).background(Palette.Accent, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.CheckBold, contentDescription = null, tint = Palette.Text, modifier = Modifier.size(14.dp))
            }
        }
        val progress = concert.progress
        if (progress?.watched == true) {
            // Watched: a full bar along the bottom (nothing over the poster), a check in the open card.
            Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(3.dp).background(Palette.Progress))
        } else if (progress != null && (progress.durationSeconds ?: 0.0) > 0) {
            val share = (progress.playedSeconds / (progress.durationSeconds ?: 1.0)).toFloat().coerceIn(0f, 1f)
            Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(3.dp).background(Palette.Background.copy(alpha = 0.6f))) {
                Box(Modifier.fillMaxHeight().fillMaxWidth(share).background(Palette.Progress))
            }
        }
    }
}

/**
 * Play or Resume, My list, More info, and on Continue watching Remove; drawn, not focusable (Home
 * moves [selected] with the remote).
 */
@Composable
private fun CardButtons(concert: ConcertSummary, selected: Int?, inList: Boolean, removable: Boolean, loading: Boolean) {
    val resume = concert.progress?.let { !it.watched && it.playedSeconds > 0 } == true
    val watched = concert.progress?.watched == true
    val canMark = LocalSetWatched.current != null
    val labels = listOf(
        stringResource(if (resume) R.string.resume else R.string.play),
        stringResource(if (inList) R.string.in_my_list else R.string.add_to_my_list),
        stringResource(R.string.more_info),
        stringResource(if (watched) R.string.show_mark_unwatched else R.string.show_mark_watched),
        stringResource(R.string.remove_from_continue),
    )
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        RoundButton(Icons.Play, labels[0], selected = selected == 0, primary = true, enabled = concert.available)
        RoundButton(if (inList) Icons.Check else Icons.Plus, labels[1], selected = selected == 1)
        RoundButton(Icons.Info, labels[2], selected = selected == 2)
        if (canMark) WatchedButton(labels[3], watched, selected = selected == 3)
        if (removable) RoundButton(Icons.Close, labels[4], selected = selected == 4)
        // The selected button's name, as Netflix shows on hover.
        // Play pressed: say so until the player opens (fetching the concert takes a moment).
        val label = if (loading) stringResource(R.string.loading) else selected?.let { labels.getOrNull(it) } ?: stringResource(R.string.card_hold_hint)
        label?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = Color.White, maxLines = 1) }
    }
}

/** Inside the open card, under the logo: the show, then year · length, quality and time left. */
@Composable
private fun CardDetails(c: ConcertSummary, line: String?, width: Dp, focused: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        line?.let { Text(it, style = MaterialTheme.typography.labelLarge, color = Color.White, maxLines = 1, overflow = if (focused) TextOverflow.Clip else TextOverflow.Ellipsis, modifier = Modifier.width(width).scrollIfLong(focused)) }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            val meta = listOfNotNull(c.date?.take(4), durationLabel(c.durationSeconds))
            if (meta.isNotEmpty()) Text(meta.joinToString(" · "), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.75f))
            c.quality?.let { ResolutionChip(it, small = true) }
            if (c.subtitles) QualityBadge(stringResource(R.string.closed_captions))
            app.concertvault.tv.data.soundLabel(c.audioCodec, c.audioChannels)?.let { QualityBadge(it) }
            if (c.progress?.watched == true) Icon(Icons.Check, contentDescription = stringResource(R.string.watched), tint = Palette.Accent, modifier = Modifier.size(14.dp))
            val p = c.progress
            val d = p?.durationSeconds ?: c.durationSeconds
            if (p != null && !p.watched && d != null && d > p.playedSeconds && p.playedSeconds > 0) {
                durationLabel(d - p.playedSeconds)?.let { Text(stringResource(R.string.time_left, it), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.75f)) }
            }
        }
    }
}

/** Mark watched / unwatched: an eye, filled in red once watched. */
@Composable
private fun WatchedButton(label: String, watched: Boolean, selected: Boolean) {
    if (!watched) return RoundButton(Icons.Eye, label, selected = selected)
    val scale by animateFloatAsState(if (selected) 1.15f else 1f, tween(150), label = "button")
    Box(
        Modifier.size(30.dp).graphicsLayer { scaleX = scale; scaleY = scale }
            .background(Palette.Accent, RoundedCornerShape(50))
            .then(if (selected) Modifier.border(2.dp, Color.White, RoundedCornerShape(50)) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Eye, contentDescription = label, tint = Color.White, modifier = Modifier.size(14.dp))
    }
}

/** A round button on the open card; drawn, not focusable ([selected] shows the remote's choice). */
@Composable
private fun RoundButton(icon: ImageVector, label: String, selected: Boolean, primary: Boolean = false, enabled: Boolean = true) {
    val scale by animateFloatAsState(if (selected) 1.15f else 1f, tween(150), label = "button")
    val fill = when {
        selected -> Color.White
        primary -> Color.White.copy(alpha = 0.85f)
        else -> Color.Black.copy(alpha = 0.45f)
    }
    Box(
        Modifier.size(30.dp).graphicsLayer { scaleX = scale; scaleY = scale; alpha = if (enabled) 1f else 0.4f }
            .background(fill, RoundedCornerShape(50))
            .then(if (selected || primary) Modifier else Modifier.border(1.dp, Color.White.copy(alpha = 0.6f), RoundedCornerShape(50))),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = label, tint = if (selected || primary) Palette.Background else Color.White, modifier = Modifier.size(14.dp))
    }
}

/**
 * On the selected card, a name too long for the card scrolls sideways after a moment's rest, pausing
 * at the start between passes (a short one doesn't move). Elsewhere it stays still, ending in "…".
 */
private fun Modifier.scrollIfLong(focused: Boolean): Modifier =
    if (focused) basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1_200, repeatDelayMillis = 2_500, velocity = 40.dp) else this

/** "HD" / "SD" / "4K" in a small outlined box, as on the web's badges. */
@Composable
private fun QualityBadge(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        style = MaterialTheme.typography.labelSmall,
        color = Color.White,
        modifier = modifier
            .background(Color.Black.copy(alpha = 0.55f), RoundedCornerShape(3.dp))
            .border(1.dp, Color.White.copy(alpha = 0.55f), RoundedCornerShape(3.dp))
            .padding(horizontal = 4.dp, vertical = 1.dp),
    )
}
