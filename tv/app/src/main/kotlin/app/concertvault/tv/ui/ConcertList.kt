package app.concertvault.tv.ui

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.ui.res.stringResource
import app.concertvault.tv.R
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/**
 * The Concerts page as a list: one row per concert on the right, and on the left the focused
 * concert's cover with its band, show, date and place, updated as the owner scrolls.
 */
@Composable
fun ConcertList(
    items: List<ConcertSummary>,
    listState: LazyListState,
    /** The focused row, kept by the caller so Back from a concert returns to it. */
    focusedId: String?,
    onFocused: (String) -> Unit,
    focus: FocusRequester,
    onOpen: (id: String) -> Unit,
    onExitTop: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val backend = LocalBackend.current
    val focused = items.firstOrNull { it.id == focusedId } ?: items.firstOrNull()

    Row(modifier.fillMaxSize().padding(start = 48.dp, end = 32.dp, top = 8.dp, bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(32.dp)) {
        // The cover of the focused row.
        Column(Modifier.width(260.dp).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Crossfade(focused, animationSpec = tween(180), label = "cover") { c ->
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        Modifier.fillMaxWidth().aspectRatio(2f / 3f).clip(RoundedCornerShape(10.dp))
                            .background(parseColor(c?.color)?.copy(alpha = 0.5f) ?: Palette.Surface),
                    ) {
                        c?.poster?.let {
                            AsyncImage(
                                model = backend.api.resolve(it),
                                imageLoader = backend.images,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                    if (c != null) {
                        val (head, under) = headline(c.artist, c.show)
                        Text(head.orEmpty(), style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        under?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                    }
                }
            }
        }

        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxHeight(),
            contentPadding = PaddingValues(vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            itemsIndexed(items, key = { _, c -> c.id }) { index, c ->
                val isFocusTarget = c.id == (focusedId ?: items.firstOrNull()?.id)
                Surface(
                    onClick = { onOpen(c.id) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(if (isFocusTarget) Modifier.focusRequester(focus) else Modifier)
                        .onFocusChanged { if (it.isFocused) onFocused(c.id) }
                        .onPreviewKeyEvent { e ->
                            // Up from the first row goes back to the chips.
                            if (index == 0 && e.key == Key.DirectionUp && e.type == KeyEventType.KeyDown) {
                                onExitTop()
                                true
                            } else false
                        },
                    shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(8.dp)),
                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
                    colors = ClickableSurfaceDefaults.colors(
                        containerColor = Color.Transparent,
                        focusedContainerColor = Palette.Text.copy(alpha = 0.14f),
                        contentColor = Palette.Text,
                        focusedContentColor = Palette.Text,
                    ),
                ) {
                    Row(
                        Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        val (head, under) = headline(c.artist, c.show)
                        Text(head.orEmpty(), style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.width(200.dp))
                        Text(under.orEmpty(), style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        c.date?.let { Text(it.take(4), style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum"), color = Palette.TextMuted) }
                        c.quality?.let { ResolutionChip(it) }
                        if (c.subtitles) OutlineChip(stringResource(R.string.closed_captions))
                        if (c.inMyList) androidx.tv.material3.Icon(Icons.Check, contentDescription = null, tint = Palette.TextMuted, modifier = Modifier.width(14.dp))
                    }
                }
            }
        }
    }
}
