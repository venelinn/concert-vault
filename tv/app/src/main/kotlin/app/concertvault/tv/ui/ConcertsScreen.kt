package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.CatalogPage
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.ui.theme.Palette

/** Kept by the caller, so Back from a concert returns to the same place in the grid. */
class ConcertsState {
    val items = mutableStateListOf<ConcertSummary>()
    var total by mutableIntStateOf(0)
    var loaded by mutableIntStateOf(0)
    var pageCount by mutableIntStateOf(1)
    var loading by mutableStateOf(false)
    val grid = LazyGridState()
    var lastFocus: String? = null
}

/** Every concert, like the web's Concerts page; more pages load as focus nears the end. */
@Composable
fun ConcertsScreen(
    state: ConcertsState,
    onPage: suspend (page: Int) -> CatalogPage?,
    onOpen: (id: String) -> Unit,
) {
    val first = remember { FocusRequester() }
    val restore = remember { FocusRequester() }
    val restoreKey = state.lastFocus

    suspend fun loadMore() {
        if (state.loading || state.loaded >= state.pageCount) return
        state.loading = true
        onPage(state.loaded + 1)?.let { page ->
            val known = state.items.mapTo(HashSet()) { it.id }
            state.items.addAll(page.items.filter { it.id !in known })
            state.total = page.total
            state.pageCount = page.pageCount
            state.loaded = page.page
        }
        state.loading = false
    }

    LaunchedEffect(Unit) {
        if (state.items.isEmpty()) loadMore()
        runCatching { if (restoreKey != null) restore.requestFocus() else first.requestFocus() }
    }
    LaunchedEffect(state.grid) {
        snapshotFlow { state.grid.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }
            .collect { last -> if (last >= state.items.size - 14) loadMore() }
    }

    Column(Modifier.fillMaxSize().padding(start = 48.dp, end = 48.dp, top = 32.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Bottom) {
            Text(stringResource(R.string.nav_concerts), style = MaterialTheme.typography.headlineMedium)
            if (state.total > 0) {
                Text(pluralStringResource(R.plurals.search_count, state.total, state.total), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
            }
        }
        LazyVerticalGrid(
            columns = GridCells.Fixed(7),
            state = state.grid,
            contentPadding = PaddingValues(top = 8.dp, bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(22.dp),
            verticalArrangement = Arrangement.spacedBy(26.dp),
        ) {
            items(state.items, key = { it.id }) { concert ->
                val isFirst = concert.id == state.items.firstOrNull()?.id
                PosterCard(
                    concert = concert,
                    onClick = {
                        state.lastFocus = concert.id
                        onOpen(concert.id)
                    },
                    modifier = when {
                        concert.id == restoreKey -> Modifier.focusRequester(restore)
                        isFirst && restoreKey == null -> Modifier.focusRequester(first)
                        else -> Modifier
                    },
                )
            }
        }
    }
}
