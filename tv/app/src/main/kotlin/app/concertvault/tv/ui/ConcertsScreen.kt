package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.Browse
import app.concertvault.tv.data.BrowseFilters
import app.concertvault.tv.data.SoundTag
import app.concertvault.tv.data.BrowseSort

/** Kept by the caller, so Back from a concert returns to the same filters and card. */
class ConcertsState {
    val rails = RailsState()
    var filters by mutableStateOf(BrowseFilters())
    var data by mutableStateOf<Browse?>(null)
    /** The filters [data] was loaded for. */
    var loadedFor: BrowseFilters? = null
    /** List view (rows with the cover on the left) instead of rails. */
    var listView by mutableStateOf(false)
    var listFocusId by mutableStateOf<String?>(null)
    val list = androidx.compose.foundation.lazy.LazyListState()
}

/**
 * Every concert, like the web's Concerts page: sort, group by band, My list and genre chips on top,
 * then the same rails as Home: one per band when grouped, rows of seven otherwise.
 */
@Composable
fun ConcertsScreen(
    state: ConcertsState,
    onLoad: suspend (BrowseFilters) -> Browse?,
    onOpen: (id: String) -> Unit,
    onPlayId: (id: String) -> Unit,
    onToggleList: suspend (id: String, inList: Boolean) -> Boolean,
    onHome: () -> Unit,
    onSearch: () -> Unit,
    onSettings: () -> Unit,
    /** Concerts, or My list: the same page showing only the owner's list (no grouping or list chips). */
    page: NavPage = NavPage.Concerts,
    onConcerts: () -> Unit = {},
    onMyList: () -> Unit = {},
) {
    val myList = page == NavPage.MyList
    if (myList && !state.filters.list) state.filters = state.filters.copy(list = true, group = false)
    val railsFocus = remember { FocusRequester() }
    val filterFocus = remember { FocusRequester() }
    val filters = state.filters

    LaunchedEffect(filters) {
        if (state.loadedFor == filters) return@LaunchedEffect
        val first = state.loadedFor == null
        onLoad(filters)?.let {
            state.data = it
            state.loadedFor = filters
            if (!first) state.rails.reset()
        }
    }
    LaunchedEffect(Unit) {
        runCatching { if (state.rails.row >= 0) railsFocus.requestFocus() else filterFocus.requestFocus() }
    }

    val data = state.data
    // Grouped rails are bands: "Def Leppard · 3".
    val shelves = remember(data, filters.group) {
        data?.rails.orEmpty().map { if (filters.group && !filters.list && it.title.isNotEmpty()) it.copy(title = "${it.title} · ${it.items.size}") else it }
    }
    fun set(next: BrowseFilters) {
        state.filters = next
    }

    Column(Modifier.fillMaxSize().background(app.concertvault.tv.ui.theme.Palette.Background)) {
        TopNav(page, onHome = onHome, onConcerts = onConcerts, onMyList = onMyList, onSettings = onSettings, onSearch = onSearch)
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(start = 48.dp, end = 48.dp, top = 10.dp, bottom = 10.dp)
                .onFocusChanged { if (it.hasFocus) state.rails.row = -1 },
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val sortLabel = stringResource(
                when (filters.sort) {
                    BrowseSort.Newest -> R.string.sort_newest
                    BrowseSort.Oldest -> R.string.sort_oldest
                    BrowseSort.Added -> R.string.sort_added
                    BrowseSort.Artist -> R.string.sort_artist
                },
            )
            FilterChip(
                stringResource(if (state.listView) R.string.view_rails else R.string.view_list),
                selected = false,
                icon = if (state.listView) Icons.Rails else Icons.ListView,
            ) { state.listView = !state.listView }
            FilterChip(sortLabel, selected = false, icon = Icons.Sort) {
                set(filters.copy(sort = BrowseSort.entries[(filters.sort.ordinal + 1) % BrowseSort.entries.size]))
            }
            if (!myList) {
                // My list holds single concerts, so it isn't grouped (as on the web).
                FilterChip(stringResource(R.string.group_by_band), selected = filters.group && !filters.list, icon = Icons.Stack, enabled = !filters.list) {
                    set(filters.copy(group = !filters.group))
                }
                FilterChip(stringResource(R.string.my_list_filter), selected = filters.list, icon = Icons.Check) {
                    set(filters.copy(list = !filters.list))
                }
            }
            // Sound (any of the picked tags), like the web's Sound filter.
            val sounds = data?.sounds.orEmpty().mapNotNull { SoundTag.of(it.sound) }
            if (sounds.isNotEmpty()) {
                Box(Modifier.padding(horizontal = 6.dp).width(1.dp).height(20.dp).background(Color.White.copy(alpha = 0.2f)))
                for (tag in sounds) {
                    val on = tag in filters.sound
                    FilterChip(soundLabel(tag), selected = on) {
                        set(filters.copy(sound = if (on) filters.sound - tag else filters.sound + tag))
                    }
                }
            }
            Box(Modifier.padding(horizontal = 6.dp).width(1.dp).height(20.dp).background(Color.White.copy(alpha = 0.2f)))
            FilterChip(
                stringResource(R.string.all_genres),
                selected = filters.genre == null,
                modifier = if (filters.genre == null) Modifier.focusRequester(filterFocus) else Modifier,
            ) { set(filters.copy(genre = null)) }
            data?.genres.orEmpty().forEach { g ->
                val on = filters.genre.equals(g.genre, ignoreCase = true)
                FilterChip(g.genre, selected = on, modifier = if (on) Modifier.focusRequester(filterFocus) else Modifier) {
                    set(filters.copy(genre = if (on) null else g.genre))
                }
            }
        }
        // How many match, small, under the chips and over the first rail's title.
        if (data != null) {
            Text(
                pluralStringResource(R.plurals.search_count, data.total, data.total),
                style = MaterialTheme.typography.labelSmall,
                color = app.concertvault.tv.ui.theme.Palette.TextMuted,
                modifier = Modifier.align(Alignment.End).padding(end = 48.dp).height(0.dp).wrapContentHeight(Alignment.Top, unbounded = true),
            )
        }
        if (data != null && shelves.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(stringResource(if (myList && filters.genre == null) R.string.my_list_empty else R.string.concerts_empty), style = MaterialTheme.typography.bodyLarge, color = app.concertvault.tv.ui.theme.Palette.TextMuted)
            }
        } else if (state.listView && data != null) {
            ConcertList(
                items = remember(data) { data.rails.flatMap { it.items }.distinctBy { it.id } },
                listState = state.list,
                focusedId = state.listFocusId,
                onFocused = { state.listFocusId = it },
                focus = railsFocus,
                onOpen = onOpen,
                onExitTop = { runCatching { filterFocus.requestFocus() } },
                // Remembered like a rail, so Back from a concert lands on its row again.
                modifier = Modifier.onFocusChanged { if (it.hasFocus) state.rails.row = 0 },
            )
        } else {
            RailStack(
                shelves = shelves,
                state = state.rails,
                focus = railsFocus,
                onOpen = onOpen,
                onPlayId = onPlayId,
                onToggleList = onToggleList,
                onExitTop = { runCatching { filterFocus.requestFocus() }.isSuccess },
                size = RailSize.Compact,
            )
        }
    }
}

/** A filter pill: white when focused, tinted when [selected]. */
@Composable
private fun FilterChip(
    label: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val p = app.concertvault.tv.ui.theme.Palette
    Surface(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) p.Text.copy(alpha = 0.22f) else p.Text.copy(alpha = 0.07f),
            focusedContainerColor = p.Text,
            contentColor = if (selected) p.Text else p.TextMuted,
            focusedContentColor = p.Background,
            disabledContainerColor = p.Text.copy(alpha = 0.04f),
            disabledContentColor = p.TextMuted.copy(alpha = 0.5f),
        ),
    ) {
        Row(
            Modifier.padding(PaddingValues(horizontal = 12.dp, vertical = 6.dp)),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) Icon(icon, contentDescription = null, modifier = Modifier.size(13.dp))
            Text(label, style = MaterialTheme.typography.labelLarge.copy(fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium), maxLines = 1)
        }
    }
}

@Composable
private fun soundLabel(tag: SoundTag): String = stringResource(
    when (tag) {
        SoundTag.Immersive -> R.string.sound_immersive
        SoundTag.Ch71 -> R.string.sound_71
        SoundTag.Ch51 -> R.string.sound_51
        SoundTag.Stereo -> R.string.sound_stereo
        SoundTag.Lossless -> R.string.sound_lossless
        SoundTag.HiRes -> R.string.sound_hires
    },
)
