package app.concertvault.tv.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Shelf
import app.concertvault.tv.data.search.SongHit
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Where a page of rails was, kept by the caller so Back returns to the same card. */
class RailsState {
    /** The focused rail, or -1 while something above the rails (hero, filters) has focus. */
    var row by mutableIntStateOf(-1)
    /** Home's featured concert on show (spec 009), kept while you open a concert and come back. */
    var hero by mutableIntStateOf(0)
    val rails = mutableMapOf<String, RailState>()
    /** Home: a featured concert is on show above the rails (Back can go up to it). */
    var hasTop by mutableStateOf(false)
    /** Home: bumped by Back while a rail has focus, to go back up to the top (the hero and the menu). */
    var toTop by mutableIntStateOf(0)
    /** How far the page has slid up, in px (the focused rail sits at the top). */
    val y = Animatable(0f)

    /** Back to the top with every rail at its first card (new rails, e.g. after a filter change). */
    suspend fun reset() {
        row = -1
        rails.clear()
        y.snapTo(0f)
    }
}

/** The Home shelf of concerts in progress (same id from the Mac and from the shared snapshot). */
const val CONTINUE_SHELF = "continue"

/** How long a card's "Loading…" waits for the player before going back to its buttons. */
private const val LOADING_GIVE_UP_MS = 10_000L

/** How long a card must keep focus before its buttons appear. */
private const val ButtonsAfterMs = 4_000L

/** The card's buttons show, but none is picked: OK opens the concert, Right picks Play. */
internal const val NONE_PICKED = -1

/** Pages and rails slide with a critically damped spring: no bounce, and holding a key stays smooth. */
val RailSlide = spring<Float>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 420f)

/**
 * Rails stacked Netflix-TV style: the focused rail slides to the top, its focused card open at the
 * left edge. [header] (e.g. Home's hero, [headerHeight] tall) scrolls away above the first rail.
 * All rails are one focus target ([focus]) and keys move between rails and cards here, so nothing
 * re-lays out while moving. Up/Down always change rail; OK opens the concert (or plays its [songAt]). After resting on a card
 * for a few seconds (or holding OK) its buttons appear (Play, My list, More info) with Play picked;
 * Left/Right pick, past either end they move to the next card, and OK acts; the remote's play key
 * plays the focused concert. Up from the first rail calls [onExitTop] (return false to let focus
 * move up on its own).
 */
@Composable
fun RailStack(
    shelves: List<Shelf>,
    state: RailsState,
    focus: FocusRequester,
    onOpen: (id: String) -> Unit,
    onPlayId: (id: String) -> Unit,
    onToggleList: suspend (id: String, inList: Boolean) -> Boolean,
    onExitTop: () -> Boolean,
    modifier: Modifier = Modifier,
    /** Left on a rail's first card (Concerts: opens the Filters panel); null = nothing. */
    onExitLeft: (() -> Unit)? = null,
    /** Removes a concert from Continue watching (its card then shows a fourth button, Remove). */
    onRemove: ((id: String) -> Unit)? = null,
    headerHeight: Dp = 0.dp,
    size: RailSize = RailSize.Large,
    /**
     * A song a card plays from, by rail and concert (Search: a song's versions). OK and Play on that card
     * play from it ([onPlaySong]); More info still opens the concert.
     */
    songAt: (shelfId: String, concertId: String) -> SongHit? = { _, _ -> null },
    onPlaySong: (SongHit) -> Unit = {},
    header: @Composable () -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    /**
     * The card button the remote has picked (0 Play, 1 My list, 2 More info, 3 Watched, 4 Remove), [NONE_PICKED]
     * when the buttons show but none is picked yet, or null (no buttons).
     */
    var selected by remember { mutableStateOf<Int?>(null) }
    // OK is being held: its release must not also open the concert.
    var held by remember { mutableStateOf(false) }
    var hasFocus by remember { mutableStateOf(false) }
    // The concert whose Play was pressed, until the player opens (or it gives up after a while).
    var loadingId by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(loadingId) {
        if (loadingId != null) {
            delay(LOADING_GIVE_UP_MS)
            loadingId = null
        }
    }
    // My list changes made here, shown before the page reloads.
    val listed = remember { mutableStateMapOf<String, Boolean>() }
    fun inList(c: ConcertSummary) = listed[c.id] ?: c.inMyList
    // Watched marks set here (button 3), shown before the page reloads.
    val setWatched = LocalSetWatched.current
    val marked = remember { mutableStateMapOf<String, Boolean>() }
    fun watched(c: ConcertSummary) = marked[c.id] ?: (c.progress?.watched == true)
    fun railOf(shelf: Shelf) = state.rails.getOrPut(shelf.id) { RailState() }.also {
        if (it.index > shelf.items.lastIndex) it.index = shelf.items.lastIndex.coerceAtLeast(0)
    }

    if (state.row > shelves.lastIndex) state.row = shelves.lastIndex
    // Resting on a card for a few seconds brings up its buttons, none picked: OK still opens the concert (the
    // card said "OK to open" a moment before; with Play picked, that OK used to start playback). Right picks
    // Play and the others; holding OK picks Play at once. Moving on hides them.
    val card = shelves.getOrNull(state.row)?.let { it.id to railOf(it).index }
    LaunchedEffect(card, hasFocus) {
        if (!hasFocus || card == null || card.first == PLAYLISTS_SHELF) return@LaunchedEffect
        delay(ButtonsAfterMs)
        if (selected == null && !held) selected = NONE_PICKED
    }
    val target = with(density) { if (state.row < 0) 0f else (headerHeight + size.pitch * state.row).toPx() }
    LaunchedEffect(target) { state.y.animateTo(target, RailSlide) }

    fun removable(shelf: Shelf) = onRemove != null && shelf.id == CONTINUE_SHELF
    fun lastButton(shelf: Shelf) = if (removable(shelf)) 4 else if (setWatched != null) 3 else 2
    fun step(rail: RailState, by: Int, size: Int) {
        val next = (rail.index + by).coerceIn(0, size - 1)
        if (next == rail.index) return
        rail.index = next
        scope.launch { rail.scroll.animateTo(next.toFloat(), RailSlide) }
    }
    fun run(shelf: Shelf, concert: ConcertSummary, button: Int?) {
        val song = songAt(shelf.id, concert.id)
        when (button) {
            0 -> if (concert.available && loadingId == null) {
                loadingId = concert.id
                if (song != null) onPlaySong(song) else onPlayId(concert.id)
            }
            1 -> {
                val next = !inList(concert)
                listed[concert.id] = next
                scope.launch { if (!onToggleList(concert.id, next)) listed[concert.id] = !next }
            }
            3 -> if (setWatched != null) {
                val next = !watched(concert)
                marked[concert.id] = next
                scope.launch { if (!setWatched(concert, next)) marked.remove(concert.id) }
            }
            4 -> {
                selected = null
                onRemove?.invoke(concert.id)
            }
            null, NONE_PICKED -> if (song != null) run(shelf, concert, 0) else onOpen(concert.id)
            else -> onOpen(concert.id)
        }
    }
    fun onKey(e: KeyEvent): Boolean {
        val shelf = shelves.getOrNull(state.row) ?: return false
        val rail = railOf(shelf)
        val concert = shelf.items.getOrNull(rail.index) ?: return false
        val ok = e.key == Key.DirectionCenter || e.key == Key.Enter || e.key == Key.NumPadEnter
        val arrow = e.key == Key.DirectionDown || e.key == Key.DirectionUp || e.key == Key.DirectionLeft || e.key == Key.DirectionRight
        // OK acts on release, like a button; the arrows act on press (and repeat while held).
        val play = e.key == Key.MediaPlay || e.key == Key.MediaPlayPause
        if (e.type == KeyEventType.KeyUp) {
            if (ok) {
                if (held) held = false else run(shelf, concert, selected)
            }
            if (play) run(shelf, concert, 0)
            return ok || arrow || play
        }
        if (e.type != KeyEventType.KeyDown) return false
        val sel = selected
        return when (e.key) {
            Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> {
                // Held (the key repeats): show the card's buttons with Play picked.
                if (e.nativeKeyEvent.repeatCount > 0 && (sel == null || sel == NONE_PICKED) && !held && shelf.id != PLAYLISTS_SHELF) {
                    held = true
                    selected = 0
                }
                true
            }
            Key.MediaPlay, Key.MediaPlayPause -> true
            // Past the first or last button, Left/Right go on to the next card.
            Key.DirectionLeft -> {
                when {
                    sel != null && sel > 0 -> selected = sel - 1
                    rail.index == 0 && onExitLeft != null -> { selected = null; onExitLeft() }
                    else -> { selected = null; step(rail, -1, shelf.items.size) }
                }
                true
            }
            Key.DirectionRight -> {
                if (sel != null && sel < lastButton(shelf)) selected = sel + 1 else { selected = null; step(rail, 1, shelf.items.size) }
                true
            }
            Key.DirectionDown -> {
                selected = null
                if (state.row < shelves.lastIndex) state.row++
                true
            }
            Key.DirectionUp -> when {
                sel != null && sel != NONE_PICKED -> { selected = null; true }
                state.row > 0 -> { selected = null; state.row--; true }
                else -> onExitTop().also { if (it) state.row = -1 }
            }
            else -> false
        }
    }

    // The page slides as one layer (no re-layout).
    Box(modifier.fillMaxSize().clipToBounds()) {
        Column(Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true).graphicsLayer { translationY = -state.y.value }) {
            if (headerHeight > 0.dp) Box(Modifier.fillMaxWidth().requiredHeight(headerHeight)) { header() }
            Column(
                Modifier.fillMaxWidth()
                    .focusRequester(focus)
                    .onFocusChanged {
                        if (it.isFocused && state.row < 0) state.row = 0
                        hasFocus = it.isFocused
                        if (!it.isFocused) selected = null
                    }
                    .onPreviewKeyEvent(::onKey)
                    // No rails (a search before its first results): nothing to move to.
                    .focusable(enabled = shelves.isNotEmpty()),
            ) {
                shelves.forEachIndexed { r, shelf ->
                    // Rails far from focus keep their space but aren't composed.
                    val near = r in (state.row - 1)..(state.row + 2)
                    val gone by animateFloatAsState(if (r < state.row) 0f else 1f, tween(300), label = "rail")
                    Box(Modifier.fillMaxWidth().requiredHeight(size.pitch).graphicsLayer { alpha = gone }) {
                        if (near) {
                            Rail(
                                shelf = shelf,
                                rail = railOf(shelf),
                                active = r == state.row,
                                selected = if (r == state.row) selected else null,
                                inList = ::inList,
                                watched = { id -> marked[id] },
                                size = size,
                                removable = removable(shelf),
                                loading = loadingId,
                                song = { id -> songAt(shelf.id, id)?.title },
                            )
                        }
                    }
                }
            }
        }
    }
}
