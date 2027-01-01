package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.STATS_PERIODS
import app.concertvault.tv.data.TopArtist
import app.concertvault.tv.data.TvStats
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/** Opens the stats screen from the top bar; null hides the icon (provided by the App). */
val LocalOpenStats = staticCompositionLocalOf<(() -> Unit)?> { null }

/** "4h45", "52 min". */
fun spanText(seconds: Double): String {
    val minutes = Math.round(seconds / 60).toInt()
    return if (minutes >= 60) "${minutes / 60}h${(minutes % 60).toString().padStart(2, '0')}" else "$minutes min"
}

/**
 * Stats (in the style of Cinaura's): hours watched in the last 7, 30 or 180 days, concerts against
 * documentaries, when you watch (busiest day and hours, a weekday × hour grid) and the bands watched
 * most, each a card with the band's image and posters. OK on a card opens that band's most watched
 * concert. The Mac works the numbers out from every TV's viewings; a TV showing its own library (spec 005)
 * works them out itself from its viewings and other TVs' in the Concertio folder.
 */
@Composable
fun StatsScreen(load: suspend (days: Int) -> TvStats?, onOpenConcert: (String) -> Unit) {
    val backend = LocalBackend.current
    var days by remember { mutableStateOf(30) }
    val cache = remember { mutableStateMapOf<Int, TvStats?>() }
    LaunchedEffect(days) { if (days !in cache) cache[days] = load(days) }
    val stats = cache[days]
    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { firstFocus.requestFocus() } }

    Box(Modifier.fillMaxSize().background(Palette.Background)) {
        stats?.top?.firstOrNull()?.backdrop?.let {
            AsyncImage(model = backend.api.resolve(it), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, alpha = 0.14f, modifier = Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Palette.Background.copy(alpha = 0.35f), Palette.Background), startY = 300f)))
        }
        Column(Modifier.fillMaxSize().padding(start = 32.dp, end = 32.dp, top = 22.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.stats_title), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
                Row(Modifier.background(Color.Black.copy(alpha = 0.45f), RoundedCornerShape(50)).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    STATS_PERIODS.forEach { d ->
                        PeriodPill(stringResource(R.string.stats_days, d), selected = d == days, onClick = { days = d }, modifier = if (d == 30) Modifier.focusRequester(firstFocus) else Modifier)
                    }
                }
            }
            when {
                stats == null && days !in cache -> Text(stringResource(R.string.loading), color = Palette.TextMuted)
                stats == null -> Text(stringResource(R.string.stats_unavailable), color = Palette.TextMuted)
                stats.seconds <= 0 -> Text(stringResource(R.string.stats_none, days), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted)
                else -> {
                    Row(horizontalArrangement = Arrangement.spacedBy(28.dp)) {
                        Totals(stats, Modifier.width(250.dp))
                        Facts(stats, Modifier.width(250.dp))
                        HeatGrid(stats.heat, Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(stringResource(R.string.stats_most), style = MaterialTheme.typography.titleLarge)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(16.dp), contentPadding = PaddingValues(vertical = 6.dp, horizontal = 2.dp)) {
                        items(stats.top, key = { it.artistKey }) { a -> ArtistCard(a, onClick = { a.concertIds.firstOrNull()?.let(onOpenConcert) }) }
                    }
                }
            }
        }
    }
}

@Composable
private fun PeriodPill(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        modifier = modifier,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Palette.SurfaceRaised else Color.Transparent,
            contentColor = if (selected) Palette.Text else Palette.TextMuted,
            focusedContainerColor = Palette.Text,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp))
    }
}

/** "41 hours", and concerts against documentaries. */
@Composable
private fun Totals(s: TvStats, modifier: Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        val hours = s.seconds / 3600
        val (value, unit) = when {
            hours >= 10 -> Math.round(hours).toString() to stringResource(R.string.stats_hours_unit)
            hours >= 1 -> String.format(java.util.Locale.US, "%.1f", hours) to stringResource(R.string.stats_hours_unit)
            else -> Math.round(s.seconds / 60).toString() to stringResource(R.string.stats_minutes_unit)
        }
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(value, fontSize = 64.sp, lineHeight = 64.sp, style = MaterialTheme.typography.displayLarge)
            Text(unit, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(bottom = 8.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.stats_concerts_label), style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted)
            val share = if (s.seconds > 0) (s.concertSeconds / s.seconds).toFloat() else 1f
            Box(Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(2.dp)).background(Palette.Text.copy(alpha = 0.15f))) {
                Box(Modifier.fillMaxWidth(share).height(4.dp).background(Palette.Text.copy(alpha = 0.8f)))
            }
            Text(stringResource(R.string.stats_docs_label), style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted)
        }
    }
}

/** Busiest day and hours, average length, and how many concerts, songs and bands. */
@Composable
private fun Facts(s: TvStats, modifier: Modifier) {
    val days = stringArrayResource(R.array.stats_weekdays)
    Column(modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        s.busiestDay?.let { Fact(stringResource(R.string.stats_busiest_day), days.getOrElse(it) { "" }) }
        s.busiestHours?.takeIf { it.size == 2 }?.let { Fact(stringResource(R.string.stats_busiest_time), stringResource(R.string.stats_time_range, it[0], it[1])) }
        Fact(stringResource(R.string.stats_average), spanText(s.averageSeconds))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
            Chip(pluralStringResource(R.plurals.stats_concerts, s.concerts, s.concerts))
            Chip(pluralStringResource(R.plurals.stats_songs, s.songs, s.songs))
            Chip(pluralStringResource(R.plurals.stats_bands, s.artists, s.artists))
        }
    }
}

@Composable
private fun Fact(label: String, value: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.weight(1f))
        Text(value, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun Chip(text: String) {
    Text(text, style = MaterialTheme.typography.labelMedium, modifier = Modifier.background(Palette.Text.copy(alpha = 0.12f), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 4.dp))
}

/** Weekday × hour: the brighter the square, the more was watched then. */
@Composable
private fun HeatGrid(heat: List<List<Double>>, modifier: Modifier) {
    val letters = stringArrayResource(R.array.stats_weekday_letters)
    val max = heat.flatten().maxOrNull()?.takeIf { it > 0 } ?: 1.0
    val cell = 9.dp
    val gap = 3.dp
    Column(modifier, verticalArrangement = Arrangement.spacedBy(gap)) {
        heat.forEachIndexed { d, row ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(gap)) {
                Text(letters.getOrElse(d) { "" }, style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, modifier = Modifier.width(12.dp))
                row.forEach { v ->
                    val color = if (v <= 0) Palette.Text.copy(alpha = 0.07f) else Palette.Accent.copy(alpha = (0.3 + 0.7 * (v / max)).toFloat().coerceIn(0f, 1f))
                    Box(Modifier.size(cell).clip(RoundedCornerShape(2.dp)).background(color))
                }
            }
        }
        Row(Modifier.padding(start = 12.dp + gap)) {
            (0 until 24 step 2).forEach { h ->
                Text("$h", style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, modifier = Modifier.width((cell + gap) * 2))
            }
        }
    }
}

/** A band watched most: time and share, genre, its image behind, and the posters of what was watched. */
@Composable
private fun ArtistCard(a: TopArtist, onClick: () -> Unit) {
    val backend = LocalBackend.current
    Surface(
        onClick = onClick,
        modifier = Modifier.size(width = 290.dp, height = 168.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f),
        colors = ClickableSurfaceDefaults.colors(containerColor = Palette.Surface, contentColor = Palette.Text, focusedContainerColor = Palette.SurfaceRaised, focusedContentColor = Palette.Text),
    ) {
        Box(Modifier.fillMaxSize()) {
            a.backdrop?.let {
                AsyncImage(model = backend.api.resolve(it), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, alpha = 0.55f, modifier = Modifier.fillMaxSize())
                Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Black.copy(alpha = 0.7f), Color.Transparent))))
            }
            Column(Modifier.fillMaxSize().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(spanText(a.seconds), style = MaterialTheme.typography.titleLarge)
                    Text("${a.share}%", style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted, modifier = Modifier.padding(bottom = 2.dp))
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(a.name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    a.genre?.let { Chip(it) }
                }
                Spacer(Modifier.weight(1f))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    a.posters.take(5).forEach { p ->
                        AsyncImage(model = backend.api.resolve(p), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.size(width = 34.dp, height = 50.dp).clip(RoundedCornerShape(4.dp)))
                    }
                }
            }
        }
    }
}
