package app.concertvault.tv.ui

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentSize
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
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val shape = RoundedCornerShape(8.dp)

/** Poster size in a Home row, and the wide card a focused poster opens into. */
val ShelfPosterWidth = 96.dp
val ShelfPosterHeight = 144.dp
val ShelfOpenWidth = 300.dp
private val OpenHeight = 169.dp

/**
 * A Home row card. Resting, it's a 2:3 poster; after a short pause on it, it pops up over its
 * neighbours as a wide card (Netflix-style): the backdrop, the band's logo, the show, year ·
 * length and a quality badge, and buttons (Play or Resume, My list, More
 * info). Focus stays on the card: OK opens the concert; Down selects the buttons, Left/Right move
 * between them, OK runs one, Up (or Down again, on to the next row) leaves them.
 * [onToggleList] saves on the Mac and returns false if that failed (the button flips back).
 */
@Composable
fun ShelfCard(
    concert: ConcertSummary,
    onClick: () -> Unit,
    onFocus: () -> Unit,
    onPlay: () -> Unit,
    onToggleList: suspend (inList: Boolean) -> Boolean,
    modifier: Modifier = Modifier,
) {
    val backend = LocalBackend.current
    val scope = rememberCoroutineScope()
    var focused by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf(false) }
    /** The selected button (0 Play, 1 My list, 2 More info), or null while the card itself is selected. */
    var selected by remember { mutableStateOf<Int?>(null) }
    var inList by remember(concert.id, concert.inMyList) { mutableStateOf(concert.inMyList) }
    // Opens to the right, or to the left when there's no room (the last cards of a row).
    var slotX by remember { mutableStateOf(0f) }
    var toLeft by remember { mutableStateOf(false) }
    val density = LocalDensity.current
    val screenWidth = with(density) { LocalConfiguration.current.screenWidthDp.dp.toPx() }

    // Only open once focus settles, so moving along a row doesn't make every card pop up.
    LaunchedEffect(focused) {
        if (focused) {
            delay(220)
            toLeft = with(density) { slotX + ShelfOpenWidth.toPx() > screenWidth - 48.dp.toPx() }
            open = true
        } else {
            open = false
            selected = null
        }
    }
    val resume = concert.progress?.let { !it.watched && it.playedSeconds > 0 } == true
    fun toggleList() {
        val next = !inList
        inList = next
        scope.launch { if (!onToggleList(next)) inList = !next }
    }
    fun run(button: Int) = when (button) {
        0 -> if (concert.available) onPlay() else Unit
        1 -> toggleList()
        else -> onClick()
    }
    // No bounce: a quick ease out, like Netflix's hover card.
    val grow = tween<Dp>(if (open) 280 else 180, easing = FastOutSlowInEasing)
    val width by animateDpAsState(if (open) ShelfOpenWidth else ShelfPosterWidth, grow, label = "width")
    val height by animateDpAsState(if (open) OpenHeight else ShelfPosterHeight, grow, label = "height")
    // The details fade in a beat after the card starts growing, and out at once.
    val reveal by animateFloatAsState(if (open) 1f else 0f, tween(if (open) 320 else 120, delayMillis = if (open) 140 else 0), label = "reveal")
    val anchor = if (toLeft) Alignment.CenterEnd else Alignment.CenterStart

    // The slot keeps the poster's size, so the row never reflows; the open card grows sideways
    // over its neighbours (drawn above them), centred on the row.
    // Focus lives on the poster-sized slot, not the open card: the open card covers its neighbours,
    // and Left/Right have to find them from the slot's own edges.
    val glowColor = parseColor(concert.color) ?: Palette.Accent
    Box(
        modifier.size(ShelfPosterWidth, ShelfPosterHeight).zIndex(if (open || width > ShelfPosterWidth) 1f else 0f)
            .onGloballyPositioned { slotX = it.positionInRoot().x }
            .onFocusChanged {
                focused = it.isFocused
                if (it.isFocused) onFocus()
            }
            .onPreviewKeyEvent { e ->
                val sel = if (open) selected else null
                val ok = e.key == Key.DirectionCenter || e.key == Key.Enter || e.key == Key.NumPadEnter
                val arrow = e.key == Key.DirectionDown || e.key == Key.DirectionUp || e.key == Key.DirectionLeft || e.key == Key.DirectionRight
                // Act on OK's release (like a button); swallow releases while a button is selected.
                if (e.type == KeyEventType.KeyUp) {
                    if (ok) if (sel != null) run(sel) else onClick()
                    return@onPreviewKeyEvent ok || (sel != null && arrow)
                }
                if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                if (ok) return@onPreviewKeyEvent true
                if (!open) return@onPreviewKeyEvent false
                when (e.key) {
                    Key.DirectionDown -> if (sel == null) { selected = 0; true } else { selected = null; false }
                    Key.DirectionUp -> if (sel != null) { selected = null; true } else false
                    Key.DirectionLeft -> if (sel != null) { selected = (sel - 1).coerceAtLeast(0); true } else false
                    Key.DirectionRight -> if (sel != null) { selected = (sel + 1).coerceAtMost(2); true } else false
                    else -> false
                }
            }
            .focusable(),
        contentAlignment = anchor,
    ) {
        Box(
            Modifier.wrapContentSize(anchor, unbounded = true).requiredSize(width, height)
                .shadow(if (focused) 14.dp else 0.dp, shape, ambientColor = glowColor, spotColor = glowColor)
                .clip(shape)
                .background(parseColor(concert.color) ?: Palette.SurfaceRaised)
                .then(if (focused) Modifier.border(2.dp, Palette.Text, shape) else Modifier),
        ) {
            Box(Modifier.fillMaxSize()) {
                // Resting face: the poster.
                if (reveal < 1f) {
                    Box(Modifier.fillMaxSize().graphicsLayer { alpha = 1f - reveal }) {
                        if (concert.poster != null) {
                            AsyncImage(
                                model = backend.api.resolve(concert.poster),
                                imageLoader = backend.images,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        } else {
                            Text(concert.artist ?: concert.show ?: "", style = MaterialTheme.typography.labelLarge, modifier = Modifier.align(Alignment.Center).padding(8.dp))
                        }
                    }
                }
                // Open face: backdrop, logo, details (the buttons are drawn over it, below).
                if (reveal > 0f) {
                    Box(Modifier.fillMaxSize().graphicsLayer { alpha = reveal }) {
                        (concert.backdrop ?: concert.poster)?.let { url ->
                            AsyncImage(
                                model = backend.api.resolve(url),
                                imageLoader = backend.images,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Color.Black.copy(alpha = 0.88f), 0.7f to Color.Black.copy(alpha = 0.4f), 1f to Color.Black.copy(alpha = 0.1f))))
                        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.3f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.85f))))
                        Column(
                            Modifier.align(Alignment.TopStart).width(ShelfOpenWidth).padding(start = 12.dp, end = 12.dp, top = 10.dp)
                                .graphicsLayer { translationY = (1f - reveal) * 10.dp.toPx() },
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            if (concert.logo != null) {
                                BandTitle(concert.artist, concert.logo, maxWidth = 140.dp, maxHeight = 34.dp)
                            } else {
                                Text(concert.artist ?: "", style = MaterialTheme.typography.titleMedium, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            concert.show?.let { Text(it, style = MaterialTheme.typography.labelLarge, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                val meta = listOfNotNull(concert.date?.take(4), durationLabel(concert.durationSeconds))
                                if (meta.isNotEmpty()) Text(meta.joinToString(" · "), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.75f))
                                concert.quality?.let { QualityBadge(it) }
                            }
                        }
                        val labels = listOf(
                            stringResource(if (resume) R.string.resume else R.string.play),
                            stringResource(if (inList) R.string.in_my_list else R.string.add_to_my_list),
                            stringResource(R.string.more_info),
                        )
                        Row(
                            Modifier.align(Alignment.BottomStart).padding(start = 12.dp, bottom = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            RoundButton(Icons.Play, labels[0], selected = selected == 0, primary = true, enabled = concert.available)
                            RoundButton(if (inList) Icons.Check else Icons.Plus, labels[1], selected = selected == 1)
                            RoundButton(Icons.Info, labels[2], selected = selected == 2)
                            // The selected button's name, as Netflix shows on hover.
                            selected?.let { Text(labels[it], style = MaterialTheme.typography.labelMedium, color = Color.White, maxLines = 1) }
                        }
                    }
                }
                // Marks on both faces.
                if (inList) {
                    Text(
                        "✓",
                        style = MaterialTheme.typography.labelLarge,
                        color = Palette.Text,
                        modifier = Modifier.align(Alignment.TopEnd).padding(5.dp)
                            .background(Palette.Accent, RoundedCornerShape(50)).padding(horizontal = 6.dp, vertical = 1.dp),
                    )
                }
                val progress = concert.progress
                if (progress?.watched == true) {
                    Icon(
                        Icons.Check,
                        contentDescription = stringResource(R.string.watched),
                        tint = Palette.Background,
                        modifier = Modifier.align(Alignment.TopEnd).padding(top = 5.dp, end = if (inList) 30.dp else 5.dp)
                            .background(Palette.Text, RoundedCornerShape(50)).padding(3.dp).size(10.dp),
                    )
                } else if (progress != null && (progress.durationSeconds ?: 0.0) > 0) {
                    val share = (progress.playedSeconds / (progress.durationSeconds ?: 1.0)).toFloat().coerceIn(0f, 1f)
                    Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(3.dp).background(Palette.Background.copy(alpha = 0.6f))) {
                        Box(Modifier.fillMaxHeight().fillMaxWidth(share).background(Palette.Accent))
                    }
                }
            }
        }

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
