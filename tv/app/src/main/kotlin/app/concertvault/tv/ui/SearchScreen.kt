package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.CatalogPage
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.delay

/** Kept by the caller, so Back from a concert returns to the same query, results and card. */
class SearchState {
    var query by mutableStateOf("")
    var results by mutableStateOf<CatalogPage?>(null)
    /** The query [results] belong to. */
    var resultsFor by mutableStateOf<String?>(null)
    val grid = LazyGridState()
    var lastFocus: String? = null
}

@Composable
fun SearchScreen(
    state: SearchState,
    onSearch: suspend (String) -> CatalogPage?,
    onOpen: (id: String) -> Unit,
) {
    val field = remember { FocusRequester() }
    val restore = remember { FocusRequester() }
    val restoreKey = state.lastFocus
    LaunchedEffect(Unit) { runCatching { if (restoreKey != null) restore.requestFocus() else field.requestFocus() } }

    // Search as you type, after a short pause.
    LaunchedEffect(state.query) {
        val q = state.query.trim()
        if (q == state.resultsFor) return@LaunchedEffect
        if (q.isEmpty()) {
            state.results = null
            state.resultsFor = q
            return@LaunchedEffect
        }
        delay(350)
        onSearch(q)?.let {
            state.results = it
            state.resultsFor = q
        }
    }

    Column(Modifier.fillMaxSize().padding(start = 48.dp, end = 48.dp, top = 32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.search_title), style = MaterialTheme.typography.headlineMedium)
        TvTextField(
            label = stringResource(R.string.search_label),
            value = state.query,
            onValueChange = { state.query = it.take(200) },
            placeholder = stringResource(R.string.search_hint),
            keyboardType = KeyboardType.Text,
            width = 480.dp,
            leadingIcon = Icons.Search,
            modifier = Modifier.focusRequester(field),
        )
        val results = state.results
        val q = state.resultsFor.orEmpty()
        when {
            results == null -> Text(stringResource(R.string.search_intro), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
            results.items.isEmpty() -> Text(stringResource(R.string.search_none, q), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
            else -> {
                Text(
                    pluralStringResource(R.plurals.search_count, results.total, results.total),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Palette.TextMuted,
                )
                LazyVerticalGrid(
                    columns = GridCells.Fixed(6),
                    state = state.grid,
                    contentPadding = PaddingValues(top = 8.dp, bottom = 32.dp),
                    horizontalArrangement = Arrangement.spacedBy(24.dp),
                    verticalArrangement = Arrangement.spacedBy(28.dp),
                ) {
                    items(results.items, key = { it.id }) { concert ->
                        PosterCard(
                            concert = concert,
                            onClick = {
                                state.lastFocus = concert.id
                                onOpen(concert.id)
                            },
                            modifier = if (concert.id == restoreKey) Modifier.focusRequester(restore) else Modifier,
                        )
                    }
                }
            }
        }
    }
}
