package app.concertvault.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.SetlistStyle
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.clock
import app.concertvault.tv.ui.theme.Palette

/** A song as the concert page shows it: name and guests apart, where it starts in the whole show, how long. */
data class SetlistItem(val song: Song, val name: String, val guests: String?, val start: Double, val length: Double?, val played: Boolean)

// Resting: dark glass. Focused: the glass lifts (lighter, a thin white edge) and the number turns red.
private val Glass = Color(0xFF18181B).copy(alpha = 0.78f)
private val GlassFocused = Color(0xFF3F3F46).copy(alpha = 0.92f)
private val Edge = Color.White.copy(alpha = 0.07f)
private val EdgeFocused = Color.White.copy(alpha = 0.9f)
private val GuestColor = Color(0xFFFFB4B6)
private val Tnum = "tnum"

/**
 * The concert page's setlist in the chosen [style]. OK on a song plays from it ([onPlay]); [total] is
 * the whole show's length (the timeline's scale), [startAt] the song the timeline rests on at first.
 */
@Composable
fun SetlistView(
    style: SetlistStyle,
    items: List<SetlistItem>,
    total: Double,
    startAt: Int,
    enabled: Boolean,
    /** Holding OK on a song (Save to playlist, spec 011); null = nothing. */
    onHold: ((Song) -> Unit)? = null,
    onPlay: (Song) -> Unit,
) {
    when (style) {
        SetlistStyle.Cards -> LazyRow(contentPadding = PaddingValues(horizontal = 48.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            itemsIndexed(items, key = { _, it -> it.song.number }) { _, item -> SongTextCard(item, enabled, onHold?.let { h -> { h(item.song) } }) { onPlay(item.song) } }
        }
        SetlistStyle.Pills -> LazyRow(contentPadding = PaddingValues(horizontal = 48.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            itemsIndexed(items, key = { _, it -> it.song.number }) { _, item -> SongPill(item, enabled, onHold?.let { h -> { h(item.song) } }) { onPlay(item.song) } }
        }
        SetlistStyle.Timeline -> SetlistTimeline(items, total, startAt, enabled, onHold, onPlay)
    }
}

@Composable
private fun glassColors() = ClickableSurfaceDefaults.colors(
    containerColor = Glass,
    focusedContainerColor = GlassFocused,
    contentColor = Palette.Text,
    focusedContentColor = Palette.Text,
    disabledContainerColor = Glass,
    disabledContentColor = Palette.TextMuted,
)

/** Cards: the number large, the name on up to two lines, then the guests or where it starts and how long. */
@Composable
private fun SongTextCard(item: SetlistItem, enabled: Boolean, onLongClick: (() -> Unit)?, onClick: () -> Unit) {
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(10.dp)
    Surface(
        onClick = onClick,
        onLongClick = onLongClick,
        enabled = enabled,
        modifier = Modifier.width(168.dp).height(90.dp).onFocusChanged { focused = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(shape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
        border = ClickableSurfaceDefaults.border(
            border = Border(BorderStroke(1.dp, Edge), shape = shape),
            focusedBorder = Border(BorderStroke(2.dp, EdgeFocused), shape = shape),
        ),
        colors = glassColors(),
    ) {
        Column(Modifier.fillMaxWidth().fillMaxHeight().padding(horizontal = 11.dp, vertical = 9.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Text(
                    "${item.song.number}",
                    style = MaterialTheme.typography.titleLarge.copy(fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, fontFeatureSettings = Tnum, lineHeight = 22.sp),
                    color = if (focused) Palette.Accent else Color.White.copy(alpha = 0.28f),
                )
                if (item.played) Text(" ✓", style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.45f))
            }
            Spacer(Modifier.weight(1f))
            Text(item.name, style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, lineHeight = 15.sp), maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                item.guests?.let { stringResource(R.string.setlist_with, it) } ?: startAndLength(item),
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp, fontFeatureSettings = Tnum),
                color = if (item.guests != null) GuestColor else Palette.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 3.dp),
            )
        }
    }
}

/** Pills: one line per song, as wide as its name: number, name, where it starts. */
@Composable
private fun SongPill(item: SetlistItem, enabled: Boolean, onLongClick: (() -> Unit)?, onClick: () -> Unit) {
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(50)
    Surface(
        onClick = onClick,
        onLongClick = onLongClick,
        enabled = enabled,
        modifier = Modifier.height(38.dp).onFocusChanged { focused = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(shape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
        border = ClickableSurfaceDefaults.border(
            border = Border(BorderStroke(1.dp, Color.White.copy(alpha = 0.08f)), shape = shape),
            focusedBorder = Border(BorderStroke(2.dp, EdgeFocused), shape = shape),
        ),
        colors = glassColors(),
    ) {
        Row(Modifier.fillMaxHeight().padding(start = 6.dp, end = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(26.dp).clip(CircleShape).background(if (focused) Palette.Accent else Color.White.copy(alpha = 0.1f)), contentAlignment = Alignment.Center) {
                Text(
                    "${item.song.number}",
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = Tnum),
                    color = if (focused) Color.White else Palette.TextMuted,
                )
            }
            Text(item.name, style = MaterialTheme.typography.labelMedium.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold), maxLines = 1)
            Text(clock(item.start), style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = Tnum), color = Palette.TextMuted)
        }
    }
}

/**
 * Timeline: the whole show as one bar, a part per song sized by its length. Left/Right step through
 * the songs (the picked one is written large above the bar), OK plays from it; Up/Down leave.
 */
@Composable
private fun SetlistTimeline(items: List<SetlistItem>, total: Double, startAt: Int, enabled: Boolean, onHold: ((Song) -> Unit)?, onPlay: (Song) -> Unit) {
    var index by remember(items) { mutableIntStateOf(startAt.coerceIn(0, (items.size - 1).coerceAtLeast(0))) }
    // OK held (the key repeats): the song's hold action instead of playing on release.
    var held by remember { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    val item = items.getOrNull(index) ?: return
    // Very short songs keep a sliver of the bar so they can still be seen.
    val least = (total / 250).coerceAtLeast(1.0)
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 48.dp, vertical = 4.dp)
            .onFocusChanged {
                focused = it.isFocused
                // A hold opened the Save sidebar, which took the release: start fresh when focus comes back.
                if (!it.isFocused) held = false
            }
            .onKeyEvent { e ->
                when (e.key) {
                    Key.DirectionLeft -> { if (e.type == KeyEventType.KeyDown && index > 0) index--; true }
                    Key.DirectionRight -> { if (e.type == KeyEventType.KeyDown && index < items.lastIndex) index++; true }
                    Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> {
                        if (e.type == KeyEventType.KeyDown && e.nativeKeyEvent.repeatCount > 0 && !held && onHold != null) {
                            held = true
                            onHold(item.song)
                        }
                        if (e.type == KeyEventType.KeyUp) {
                            if (held) held = false else if (enabled) onPlay(item.song)
                        }
                        true
                    }
                    else -> false
                }
            }
            .focusable(),
    ) {
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(
                "${item.song.number}",
                style = MaterialTheme.typography.displaySmall.copy(fontSize = 40.sp, fontWeight = FontWeight.ExtraBold, fontFeatureSettings = Tnum, lineHeight = 40.sp),
                color = if (focused) Palette.Accent else Color.White.copy(alpha = 0.35f),
            )
            Column(Modifier.weight(1f)) {
                Text(item.name, style = MaterialTheme.typography.titleLarge.copy(fontSize = 19.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Row {
                    Text(startAndLength(item), style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = Tnum), color = Palette.TextMuted)
                    item.guests?.let {
                        Text(" · ", style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                        Text(stringResource(R.string.setlist_with, it), style = MaterialTheme.typography.labelMedium, color = GuestColor, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            if (focused) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(bottom = 2.dp)) {
                    KeyCap("◀"); KeyCap("▶")
                    Text(stringResource(R.string.setlist_song_keys), style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted)
                    KeyCap("OK")
                    Text(stringResource(R.string.setlist_play_keys), style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(Modifier.fillMaxWidth().height(16.dp), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
            items.forEachIndexed { i, s ->
                val picked = i == index
                val color = when {
                    picked && focused -> Palette.Text
                    picked -> Color.White.copy(alpha = 0.7f)
                    s.played -> Color.White.copy(alpha = 0.5f)
                    else -> Color.White.copy(alpha = 0.22f)
                }
                Box(
                    Modifier.weight(((s.length ?: least).coerceAtLeast(least)).toFloat())
                        .height(if (picked) 16.dp else 10.dp)
                        .clip(RoundedCornerShape(if (picked) 3.dp else 2.dp))
                        .background(color),
                )
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
            Text("0:00", style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = Tnum), color = Palette.TextMuted)
            Spacer(Modifier.weight(1f))
            Text(clock(total), style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = Tnum), color = Palette.TextMuted)
        }
        // The songs either side, faintly.
        Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(22.dp)) {
            listOf(index - 1, index + 1, index + 2).mapNotNull { items.getOrNull(it) }.forEach { s ->
                Row {
                    Text("${s.song.number} ", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = Tnum), color = Color.White.copy(alpha = 0.35f))
                    Text(s.name, style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.width(200.dp))
                }
            }
        }
    }
}

@Composable
private fun KeyCap(label: String) {
    Box(Modifier.height(20.dp).clip(RoundedCornerShape(5.dp)).background(Color.White.copy(alpha = 0.12f)).padding(horizontal = 5.dp), contentAlignment = Alignment.Center) {
        Text(label, style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, fontWeight = FontWeight.Bold), color = Palette.Text)
    }
}

private fun startAndLength(item: SetlistItem) = item.length?.let { "${clock(item.start)} · ${clock(it)}" } ?: clock(item.start)
