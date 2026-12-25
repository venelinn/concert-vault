package app.concertvault.tv.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import app.concertvault.tv.data.Shelf
import kotlinx.coroutines.launch
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Home
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/** Where Home was, kept by the caller so Back returns to the same card. */
typealias HomeState = RailsState

/** The featured concert at the top of Home. */
private data class Spotlight(
    val artist: String?,
    val logo: String?,
    val show: String?,
    val meta: String,
    val quality: String?,
    val duration: Double?,
    val plot: String?,
    val inMyList: Boolean,
    /** "1 h 18 min left" for a concert in progress. */
    val left: Double?,
    val share: Float?,
)

private fun leftOf(p: app.concertvault.tv.data.Progress?, total: Double?): Pair<Double, Float>? {
    val d = p?.durationSeconds ?: total ?: return null
    if (p == null || p.watched || d <= 0 || p.playedSeconds <= 0) return null
    return (d - p.playedSeconds).coerceAtLeast(0.0) to (p.playedSeconds / d).toFloat().coerceIn(0f, 1f)
}

private fun ConcertDetail.spotlight() = leftOf(progress, durationSeconds).let { Spotlight(artist, logo, show, metaLine, quality, durationSeconds, plot, inMyList, it?.first, it?.second) }

private val HeroHeight = 290.dp

@Composable
fun HomeScreen(
    home: Home,
    state: HomeState,
    onOpen: (id: String) -> Unit,
    onPlay: (ConcertDetail) -> Unit,
    /** Play (or resume) a rail concert straight from its open card. */
    onPlayId: (id: String) -> Unit,
    onToggleList: suspend (id: String, inList: Boolean) -> Boolean,
    /** Takes a concert off Continue watching (clears its progress). */
    onRemove: (id: String) -> Unit,
    onSearch: () -> Unit,
    onConcerts: () -> Unit,
    onMyList: () -> Unit,
    onSettings: () -> Unit,
    onPlaylists: () -> Unit = {},
) {
    val backend = LocalBackend.current
    // "Featured tonight": a few concerts, one at a time (spec 009 FR-012), like the Google TV hero.
    val heroes = home.heroes
    // Kept in the Home state, so coming back from a concert (or a refresh) shows the same one.
    if (state.hero >= heroes.size) state.hero = 0
    var heroIndex by state::hero
    val featured = heroes.getOrNull(heroIndex)
    val heroProgress = remember { Animatable(0f) }
    var progressFor by remember { mutableIntStateOf(-1) }
    val step: (Int) -> Unit = { by -> if (heroes.size > 1) heroIndex = (heroIndex + by + heroes.size) % heroes.size }
    // Each concert stays [HeroInterval]; the pill fills meanwhile. Paused (kept where it is) while the rows are up.
    LaunchedEffect(heroIndex, state.row < 0, heroes.size) {
        if (progressFor != heroIndex) {
            heroProgress.snapTo(0f)
            progressFor = heroIndex
        }
        if (heroes.size < 2 || state.row >= 0) return@LaunchedEffect
        val left = ((1f - heroProgress.value) * HeroInterval).toInt()
        heroProgress.animateTo(1f, tween(left, easing = LinearEasing))
        step(1)
    }
    val railsFocus = remember { FocusRequester() }
    val play = remember { FocusRequester() }
    if (featured == null && state.row < 0 && home.shelves.isNotEmpty()) state.row = 0
    // Up again at the top nav: the hero takes the whole screen (the nav and rails slide away). Down or
    // Back from its buttons brings them back.
    var immersive by remember { mutableStateOf(false) }
    if (featured == null || state.row >= 0) immersive = false
    val immersion by animateFloatAsState(if (immersive) 1f else 0f, tween(ImmersiveMs, easing = FastOutSlowInEasing), label = "immersive")
    LaunchedEffect(Unit) {
        runCatching { if (state.row >= 0) railsFocus.requestFocus() else play.requestFocus() }
    }
    state.hasTop = featured != null
    // Back from anywhere down the rails: straight up to the featured concert and the menu above it.
    // (Only a press made while Home shows: coming back from a concert keeps the place.)
    val toTopSeen = remember { state.toTop }
    LaunchedEffect(state.toTop) {
        if (state.toTop == toTopSeen || featured == null) return@LaunchedEffect
        state.row = -1
        runCatching { play.requestFocus() }
    }

    BoxWithConstraints(
        Modifier.fillMaxSize().background(Palette.Background).onPreviewKeyEvent { e ->
            if (!immersive) return@onPreviewKeyEvent false
            when (e.key) {
                // Back closes the full-screen hero (on release, like everywhere else); Up has nowhere to go.
                Key.Back, Key.Escape -> { if (e.type == KeyEventType.KeyUp) immersive = false; true }
                Key.DirectionDown -> { if (e.type == KeyEventType.KeyDown) immersive = false; true }
                Key.DirectionUp -> true
                else -> false
            }
        },
    ) {
        val screen = maxHeight
        // The featured backdrop belongs to the hero: it fades out as the rails come up.
        val heroAlpha by animateFloatAsState(if (state.row < 0) 1f else 0f, tween(400), label = "hero")
        if (featured != null && heroAlpha > 0f) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = heroAlpha }) {
                // The next concert fades in over the last one. The backdrop stays still (the slow zoom is the screensaver's).
                Crossfade(targetState = featured, animationSpec = tween(HeroFade), label = "hero-backdrop") { f ->
                    f.backdrop?.let { backdrop ->
                        AsyncImage(
                            model = backend.api.resolve(backdrop),
                            imageLoader = backend.images,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                }
                Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Palette.Background.copy(alpha = 0.95f), 0.55f to Palette.Background.copy(alpha = 0.35f), 1f to Palette.Background.copy(alpha = 0.1f))))
                // Full screen: the shade only behind the text at the bottom, so more of the picture shows.
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(
                    (0.35f + 0.25f * immersion) to Palette.Background.copy(alpha = 0f),
                    (0.62f + 0.2f * immersion) to Palette.Background.copy(alpha = 0.85f - 0.25f * immersion),
                    1f to Palette.Background.copy(alpha = 1f - 0.15f * immersion),
                )))
            }
        }

        Column(Modifier.fillMaxSize()) {
            AnimatedVisibility(
                !immersive,
                enter = expandVertically(tween(ImmersiveMs, easing = FastOutSlowInEasing)) + fadeIn(tween(ImmersiveMs)),
                exit = shrinkVertically(tween(ImmersiveMs, easing = FastOutSlowInEasing)) + fadeOut(tween(ImmersiveMs / 2)),
            ) {
                // Up at the nav (from the hero below it) opens the hero full screen, with Play picked.
                Box(Modifier.onPreviewKeyEvent { e ->
                    if (e.key != Key.DirectionUp || featured == null || state.row >= 0) return@onPreviewKeyEvent false
                    if (e.type == KeyEventType.KeyDown && e.nativeKeyEvent.repeatCount == 0) {
                        if (runCatching { play.requestFocus() }.isSuccess) immersive = true
                    }
                    true
                }) {
                    TopNav(NavPage.Home, onHome = {}, onConcerts = onConcerts, onMyList = onMyList, onSettings = onSettings, onSearch = onSearch, onPlaylists = onPlaylists)
                }
            }
            RailStack(
                shelves = home.shelves,
                state = state,
                focus = railsFocus,
                onOpen = onOpen,
                onPlayId = onPlayId,
                onToggleList = onToggleList,
                onRemove = onRemove,
                onExitTop = { featured != null && runCatching { play.requestFocus() }.isSuccess },
                modifier = Modifier.padding(top = 10.dp),
                // Full screen, the hero grows to the bottom edge and pushes the rails off it.
                headerHeight = if (featured != null) HeroHeight + (screen - 10.dp - HeroHeight) * immersion else 0.dp,
            ) {
                if (featured != null) {
                    Box(Modifier.fillMaxSize().graphicsLayer { alpha = heroAlpha }) {
                        Column(Modifier.padding(start = 48.dp, bottom = 28.dp).fillMaxSize(), verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.Bottom)) {
                            // The text of the next concert fades in and rises a little.
                            AnimatedContent(
                                targetState = featured,
                                transitionSpec = {
                                    (fadeIn(tween(500, delayMillis = 250)) + slideInVertically(tween(600, delayMillis = 250)) { it / 10 }) togetherWith fadeOut(tween(250))
                                },
                                contentAlignment = Alignment.BottomStart,
                                label = "hero-info",
                            ) { f -> SpotlightInfo(f.spotlight(), plotLines = if (immersive) 4 else 2) }
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                // ◀ on Play: the previous concert; ▶ on More info: the next one.
                                PillButton(
                                    stringResource(R.string.play),
                                    onClick = { onPlay(featured) },
                                    icon = Icons.Play,
                                    primary = true,
                                    enabled = featured.available,
                                    modifier = Modifier.focusRequester(play).onFocusChanged { if (it.hasFocus) state.row = -1 }.heroStep(Key.DirectionLeft, heroes.size) { step(-1) },
                                )
                                PillButton(
                                    stringResource(R.string.more_info),
                                    onClick = { onOpen(featured.id) },
                                    modifier = Modifier.onFocusChanged { if (it.hasFocus) state.row = -1 }.heroStep(Key.DirectionRight, heroes.size) { step(1) },
                                )
                                if (heroes.size > 1) HeroPills(heroes.size, heroIndex, heroProgress.value, Modifier.padding(start = 16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

/** How long each featured concert stays, and how long the crossfade takes (ms). */
private const val HeroInterval = 30_000
private const val HeroFade = 1_100
/** How long the hero takes to open to (or close from) the full screen (ms). */
private const val ImmersiveMs = 650

/** [key] on this button moves the hero to another concert instead of moving focus (when there are several). */
private fun Modifier.heroStep(key: Key, count: Int, onStep: () -> Unit) = onPreviewKeyEvent {
    if (count > 1 && it.key == key) {
        if (it.type == KeyEventType.KeyDown) onStep()
        true
    } else {
        false
    }
}

/** Google TV–style pills: one per featured concert, the shown one long and filling over its time. */
@Composable
private fun HeroPills(count: Int, current: Int, progress: Float, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        repeat(count) { i ->
            val width by animateDpAsState(if (i == current) 28.dp else 8.dp, tween(300), label = "pill")
            Box(Modifier.width(width).height(4.dp).background(Palette.Text.copy(alpha = if (i == current) 0.3f else 0.45f), RoundedCornerShape(2.dp))) {
                if (i == current) Box(Modifier.fillMaxHeight().fillMaxWidth(progress).background(Palette.Text, RoundedCornerShape(2.dp)))
            }
        }
    }
}

@Composable
private fun SpotlightInfo(s: Spotlight, plotLines: Int = 2) {
    Column(Modifier.width(560.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            stringResource(R.string.featured_tonight).uppercase(),
            style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.2.sp, fontWeight = FontWeight.SemiBold),
            color = Palette.Accent,
        )
        val (head, under) = headline(s.artist, s.show, s.logo)
        BandTitle(head, s.logo, maxWidth = 240.dp, maxHeight = 60.dp)
        under?.let { Text(it, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (s.meta.isNotBlank()) Text(s.meta, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            durationLabel(s.duration)?.let { Chip(it) }
            s.quality?.let { ResolutionChip(it) }
            if (s.inMyList) Chip(stringResource(R.string.on_my_list))
        }
        if (s.left != null && s.share != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(140.dp).height(3.dp).background(Palette.Text.copy(alpha = 0.25f), RoundedCornerShape(2.dp))) {
                    Box(Modifier.fillMaxHeight().fillMaxWidth(s.share).background(Palette.Progress, RoundedCornerShape(2.dp)))
                }
                durationLabel(s.left)?.let { Text(stringResource(R.string.time_left, it), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted) }
            }
        }
        s.plot?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = plotLines, overflow = TextOverflow.Ellipsis) }
    }
}

enum class NavPage { Home, Concerts, MyList, Documentaries, Playlists }

/** Opens the Documentaries tab (spec 013), provided by the app so every screen's header has it. */
val LocalOpenDocumentaries = androidx.compose.runtime.staticCompositionLocalOf<(() -> Unit)?> { null }

/** Marks a concert watched (true) or unwatched, without playing; false when the source refused. Null: no such action. */
val LocalSetWatched = androidx.compose.runtime.staticCompositionLocalOf<(suspend (app.concertvault.tv.data.ConcertSummary, Boolean) -> Boolean)?> { null }

/** [c] as marked here, before the page reloads: watched in full, or no progress at all. */
fun app.concertvault.tv.data.ConcertSummary.markedWatched(watched: Boolean?): app.concertvault.tv.data.ConcertSummary = when (watched) {
    null -> this
    true -> copy(progress = app.concertvault.tv.data.Progress(durationSeconds ?: 1.0, durationSeconds, true))
    false -> copy(progress = null)
}

/**
 * The web's header on TV: the brand, Home · Concerts · Documentaries · Playlists in the middle, Search,
 * Stats and Settings icons. My list opens from the Playlists tab (spec 013), so it lights Playlists.
 */
@Composable
fun TopNav(current: NavPage, onHome: () -> Unit, onConcerts: () -> Unit, onMyList: () -> Unit, onSettings: () -> Unit, onSearch: () -> Unit, onPlaylists: () -> Unit = {}) {
    Box(Modifier.fillMaxWidth().padding(start = 48.dp, end = 48.dp, top = 18.dp)) {
        Row(Modifier.align(Alignment.CenterStart), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BrandMark(Modifier.size(30.dp))
            // The outlined wordmark (design/brand/wordmark.svg): white letters, the dot on the "i" in red.
            Image(painterResource(R.drawable.wordmark), contentDescription = stringResource(R.string.app_name), modifier = Modifier.height(14.dp))
            // The shared copy's sync, for a few seconds (beside the logo, so the header stays one line).
            SyncBadge(LocalSyncStatus.current, Modifier.padding(start = 6.dp))
        }
        Row(Modifier.align(Alignment.Center), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            NavTab(stringResource(R.string.nav_home), selected = current == NavPage.Home, onClick = onHome)
            NavTab(stringResource(R.string.nav_concerts), selected = current == NavPage.Concerts, onClick = onConcerts)
            LocalOpenDocumentaries.current?.let { NavTab(stringResource(R.string.nav_documentaries), selected = current == NavPage.Documentaries, onClick = it) }
            NavTab(stringResource(R.string.nav_playlists), selected = current == NavPage.Playlists || current == NavPage.MyList, onClick = onPlaylists)
        }
        Row(Modifier.align(Alignment.CenterEnd), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            NavIcon(Icons.Search, stringResource(R.string.search_title), onSearch)
            LocalOpenStats.current?.let { NavIcon(Icons.Stats, stringResource(R.string.stats_title), it) }
            NavIcon(Icons.Settings, stringResource(R.string.settings_title), onSettings)
        }
    }
}

@Composable
private fun NavIcon(icon: ImageVector, label: String, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            focusedContainerColor = Palette.Text,
            contentColor = Palette.Text,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Icon(icon, contentDescription = label, modifier = Modifier.padding(8.dp).size(18.dp))
    }
}

@Composable
private fun NavTab(label: String, selected: Boolean = false, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Palette.Text.copy(alpha = 0.14f) else Color.Transparent,
            focusedContainerColor = Palette.Text,
            contentColor = if (selected) Palette.Text else Palette.TextMuted,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp))
    }
}

/** The app's mark, small: the waveform (design/brand/mark.svg). */
@Composable
private fun BrandMark(modifier: Modifier = Modifier) {
    Canvas(modifier) { drawWaveform(1f) }
}

/** "2h 5min" / "47min"; null when unknown. */
fun durationLabel(seconds: Double?): String? {
    if (seconds == null || seconds <= 0) return null
    val minutes = (seconds / 60).toInt()
    // Tight, to save room on cards and chips: "2h 25min", "47min".
    return if (minutes >= 60) "${minutes / 60}h ${minutes % 60}min" else "${minutes}min"
}
