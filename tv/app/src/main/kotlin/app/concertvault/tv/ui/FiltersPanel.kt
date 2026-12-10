package app.concertvault.tv.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.Browse
import app.concertvault.tv.data.BrowseFilters
import app.concertvault.tv.data.Kind
import app.concertvault.tv.data.Picture
import app.concertvault.tv.data.SoundTag
import app.concertvault.tv.ui.theme.Palette

private val PanelWidth = 400.dp

/**
 * The web catalog's Filters sidebar as a panel sliding in from the left over the rails: My list, Type,
 * Picture, Sound, Decade and Genre, each choice with how many concerts have it. Every change applies at
 * once; within a section choices widen the results, across sections they narrow them. Focus stays
 * inside while it's open; Back closes it.
 */
@Composable
fun FiltersPanel(
    visible: Boolean,
    data: Browse?,
    filters: BrowseFilters,
    /** My list page: the list is the page itself, so no My list switch. */
    showMyList: Boolean,
    onChange: (BrowseFilters) -> Unit,
    onClose: () -> Unit,
) {
    val first = androidx.compose.runtime.remember { FocusRequester() }
    AnimatedVisibility(visible, enter = fadeIn(), exit = fadeOut()) {
        Box(Modifier.fillMaxSize().background(Palette.Background.copy(alpha = 0.6f)))
    }
    AnimatedVisibility(visible, enter = slideInHorizontally { -it }, exit = slideOutHorizontally { -it }) {
        LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
        Column(
            Modifier
                .width(PanelWidth)
                .fillMaxHeight()
                .background(Palette.Surface)
                .onPreviewKeyEvent { e ->
                    if (e.key != Key.Back) return@onPreviewKeyEvent false
                    if (e.type == KeyEventType.KeyUp) onClose()
                    true
                }
                .focusRequester(first)
                // Focus stays inside while open; once closing, it may go back to the page.
                .focusProperties { onExit = { if (visible) cancelFocusChange() } }
                .focusGroup()
                .verticalScroll(rememberScrollState())
                .padding(start = 32.dp, end = 28.dp, top = 36.dp, bottom = 36.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.filters), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
                val active = filters.active - (if (showMyList) 0 else 1)
                if (active > 0) FilterChip(stringResource(R.string.filters_clear), selected = false, icon = Icons.Close) { onChange(filters.cleared().copy(list = !showMyList)) }
            }
            if (showMyList) {
                CheckRow(stringResource(R.string.my_list_filter), checked = filters.list, count = null) { onChange(filters.copy(list = !filters.list)) }
            }
            val types = data?.types
            if (types != null && types.concert > 0 && types.film > 0) {
                Section(stringResource(R.string.filter_type), listOf(Kind.Concert to types.concert, Kind.Film to types.film)) { (kind, count), m ->
                    val on = filters.kind == kind
                    FilterChip(stringResource(if (kind == Kind.Film) R.string.type_film else R.string.type_concert), selected = on, count = count, modifier = m) {
                        onChange(filters.copy(kind = if (on) null else kind))
                    }
                }
            }
            val pictures = data?.qualities.orEmpty().mapNotNull { q -> Picture.of(q.quality)?.let { it to q.count } }
            if (pictures.isNotEmpty()) {
                Section(stringResource(R.string.filter_picture), pictures) { (p, count), m ->
                    val on = p in filters.picture
                    FilterChip(pictureLabel(p), selected = on, count = count, modifier = m) {
                        onChange(filters.copy(picture = if (on) filters.picture - p else filters.picture + p))
                    }
                }
            }
            val sounds = data?.sounds.orEmpty().mapNotNull { s -> SoundTag.of(s.sound)?.let { it to s.count } }
            if (sounds.isNotEmpty()) {
                Section(stringResource(R.string.filter_sound), sounds) { (tag, count), m ->
                    val on = tag in filters.sound
                    FilterChip(soundLabel(tag), selected = on, count = count, modifier = m) {
                        onChange(filters.copy(sound = if (on) filters.sound - tag else filters.sound + tag))
                    }
                }
            }
            val decades = data?.decades.orEmpty()
            if (decades.isNotEmpty()) {
                Section(stringResource(R.string.filter_decade), decades) { d, m ->
                    val on = d.decade in filters.decades
                    FilterChip(stringResource(R.string.decade_value, d.decade), selected = on, count = d.count, modifier = m) {
                        onChange(filters.copy(decades = if (on) filters.decades - d.decade else filters.decades + d.decade))
                    }
                }
            }
            val genres = data?.genres.orEmpty()
            if (genres.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    SectionLabel(stringResource(R.string.filter_genre))
                    val picked = filters.genres.map { it.lowercase() }.toSet()
                    for (g in genres) {
                        val on = g.genre.lowercase() in picked
                        CheckRow(g.genre, checked = on, count = g.count) {
                            onChange(filters.copy(genres = if (on) filters.genres.filterNot { it.equals(g.genre, ignoreCase = true) }.toSet() else filters.genres + g.genre))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text.uppercase(),
        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.sp),
        color = Palette.TextMuted,
        modifier = Modifier.padding(bottom = 6.dp),
    )
}

/**
 * A labelled group of chips. Coming in from above or below lands on its first chip (not the one
 * nearest the middle of the row it came from), as a list down the left edge reads.
 */
@Composable
private fun <T> Section(label: String, items: List<T>, chip: @Composable (item: T, modifier: Modifier) -> Unit) {
    val first = androidx.compose.runtime.remember { FocusRequester() }
    Column {
        SectionLabel(label)
        FlowRow(
            Modifier
                .focusProperties { onEnter = { if (requestedFocusDirection == FocusDirection.Down || requestedFocusDirection == FocusDirection.Up) first.requestFocus() } }
                .focusGroup(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items.forEachIndexed { i, item -> chip(item, if (i == 0) Modifier.focusRequester(first) else Modifier) }
        }
    }
}

/** A checkbox line (My list, a genre): the box, the name, how many. */
@Composable
private fun CheckRow(label: String, checked: Boolean, count: Int?, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(8.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.02f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Palette.Surface,
            contentColor = Palette.Text,
            focusedContainerColor = Palette.Text,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Row(Modifier.padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            val box = RoundedCornerShape(4.dp)
            Box(
                Modifier.size(18.dp)
                    .then(if (checked) Modifier.background(Palette.Accent, box) else Modifier.border(1.5.dp, Palette.TextMuted, box)),
                contentAlignment = Alignment.Center,
            ) {
                if (checked) Icon(Icons.Check, contentDescription = null, tint = Palette.Text, modifier = Modifier.size(13.dp))
            }
            Text(label, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            count?.let { Text(it.toString(), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted) }
        }
    }
}

@Composable
private fun pictureLabel(p: Picture): String = stringResource(
    when (p) {
        Picture.Uhd -> R.string.picture_4k
        Picture.FullHd -> R.string.picture_fhd
        Picture.Hd -> R.string.picture_hd
        Picture.Sd -> R.string.picture_sd
    },
)
