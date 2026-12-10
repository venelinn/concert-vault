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
import android.Manifest
import android.content.pm.PackageManager
import android.speech.SpeechRecognizer
import androidx.compose.runtime.DisposableEffect
import androidx.core.content.ContextCompat
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items as rowItems
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Surface
import app.concertvault.tv.data.CatalogPage
import app.concertvault.tv.data.search.SearchIndex
import app.concertvault.tv.data.search.Suggestion
import app.concertvault.tv.data.search.SongHit
import app.concertvault.tv.data.search.SuggestionKind
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** Kept by the caller, so Back from a concert returns to the same query, results and card. */
class SearchState {
    var query by mutableStateOf("")
    var results by mutableStateOf<CatalogPage?>(null)
    /** The query [results] belong to. */
    var resultsFor by mutableStateOf<String?>(null)
    val grid = LazyGridState()
    var lastFocus: String? = null
    /** Suggestions for [query] (spec 007 US3). */
    var suggestions by mutableStateOf<List<Suggestion>>(emptyList())
    /** A chosen artist/place/year: results are limited to its concerts until the query is edited. */
    var only by mutableStateOf<Set<String>?>(null)
}

@Composable
fun SearchScreen(
    state: SearchState,
    onSearch: suspend (String) -> CatalogPage?,
    onOpen: (id: String) -> Unit,
    /** The TV's own index; null while it's being built (search still works, without suggestions). */
    index: SearchIndex? = null,
    /** A song suggestion was chosen: every concert where it's played. */
    onSong: (Suggestion) -> Unit = {},
    /** A concert found through one of its songs was chosen: play from that song. */
    onPlaySong: (SongHit) -> Unit = {},
) {
    val context = LocalContext.current
    // Voice (spec 007 US4): the system's speech recogniser inside this screen, listening only after the
    // mic button is pressed; what's heard goes straight into the search field.
    val voice = remember { VoiceInput(context) }
    DisposableEffect(Unit) { onDispose { voice.release() } }
    val canSpeak = remember { SpeechRecognizer.isRecognitionAvailable(context) }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) voice.start() else voice.status = VoiceStatus.Denied
    }
    LaunchedEffect(voice.heard) {
        voice.heard?.let {
            state.only = null
            state.query = it.take(200)
        }
    }
    fun toggleVoice() {
        when {
            voice.status == VoiceStatus.Listening -> voice.stop()
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED -> voice.start()
            else -> askMic.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    // Suggestions as you type: computed on the TV, so they're instant and work with the Mac off.
    LaunchedEffect(state.query, index) {
        val q = state.query.trim()
        if (index == null || q.length < 2) {
            state.suggestions = emptyList()
            return@LaunchedEffect
        }
        delay(150)
        state.suggestions = withContext(Dispatchers.Default) { index.suggest(q) }
    }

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
        // Bottom-aligned: the field has its label above, the mic sits beside the box itself.
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            TvTextField(
                label = stringResource(R.string.search_label),
                value = state.query,
                onValueChange = {
                    state.only = null
                    if (voice.status == VoiceStatus.Listening) voice.stop()
                    state.query = it.take(200)
                },
                placeholder = stringResource(if (index != null) R.string.search_hint_songs else R.string.search_hint),
                keyboardType = KeyboardType.Text,
                width = 480.dp,
                leadingIcon = Icons.Search,
                modifier = Modifier.focusRequester(field),
            )
            if (canSpeak) {
                val listening = voice.status == VoiceStatus.Listening
                IconPillButton(
                    Icons.Mic,
                    stringResource(if (listening) R.string.search_voice_stop else R.string.search_voice),
                    onClick = ::toggleVoice,
                    size = 40.dp,
                    active = listening,
                )
            }
        }
        when (voice.status) {
            VoiceStatus.Listening -> Text(stringResource(R.string.search_listening), style = MaterialTheme.typography.bodyMedium, color = Palette.Accent)
            VoiceStatus.NotHeard -> Text(stringResource(R.string.search_voice_failed), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
            VoiceStatus.Denied -> Text(stringResource(R.string.search_voice_denied), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
            VoiceStatus.Idle -> Unit
        }
        if (state.suggestions.isNotEmpty()) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 6.dp)) {
                rowItems(state.suggestions, key = { "${it.kind}:${it.key}" }) { suggestion ->
                    SuggestionPill(suggestion, onClick = {
                        if (suggestion.kind == SuggestionKind.Song) {
                            onSong(suggestion)
                        } else if (suggestion.concertIds.size == 1) {
                            onOpen(suggestion.concertIds.first())
                        } else {
                            state.query = suggestion.label
                            state.only = suggestion.concertIds.toSet()
                        }
                    })
                }
            }
        }
        val results = state.results?.let { page ->
            val only = state.only
            if (only == null) page else page.items.filter { it.id in only }.takeIf { it.isNotEmpty() }?.let { page.copy(items = it, total = it.size) } ?: page
        }
        val q = state.resultsFor.orEmpty()
        // Concerts found by a song play from it; holding OK opens the concert instead.
        val songHits = remember(q, index) { if (index == null || q.isBlank()) emptyMap() else index.songHits(q) }
        when {
            results == null -> Text(stringResource(R.string.search_intro), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
            results.items.isEmpty() -> Text(stringResource(R.string.search_none, q), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
            else -> {
                val count = pluralStringResource(R.plurals.search_count, results.total, results.total)
                Text(
                    if (results.items.any { it.id in songHits }) "$count · ${stringResource(R.string.search_song_hint)}" else count,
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
                        val hit = songHits[concert.id]
                        PosterCard(
                            concert = concert,
                            onClick = {
                                state.lastFocus = concert.id
                                if (hit != null) onPlaySong(hit) else onOpen(concert.id)
                            },
                            song = hit?.title,
                            onLongClick = hit?.let {
                                {
                                    state.lastFocus = concert.id
                                    onOpen(concert.id)
                                }
                            },
                            modifier = if (concert.id == restoreKey) Modifier.focusRequester(restore) else Modifier,
                        )
                    }
                }
            }
        }
    }
}

/** One suggestion: what it is (artist, song…), its name and how many concerts it leads to. */
@Composable
private fun SuggestionPill(suggestion: Suggestion, onClick: () -> Unit) {
    val kind = stringResource(
        when (suggestion.kind) {
            SuggestionKind.Artist -> R.string.suggestion_artist
            SuggestionKind.Concert -> R.string.suggestion_concert
            SuggestionKind.Song -> R.string.suggestion_song
            SuggestionKind.Venue -> R.string.suggestion_venue
            SuggestionKind.City -> R.string.suggestion_city
            SuggestionKind.Year -> R.string.suggestion_year
        },
    )
    val count = if (suggestion.kind == SuggestionKind.Song) {
        pluralStringResource(R.plurals.suggestion_versions, suggestion.hits.size, suggestion.hits.size)
    } else {
        pluralStringResource(R.plurals.suggestion_concerts, suggestion.concertIds.size, suggestion.concertIds.size)
    }
    Surface(
        onClick = onClick,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Palette.Text.copy(alpha = 0.1f),
            contentColor = Palette.Text,
            focusedContainerColor = Palette.Text,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(kind.uppercase(), style = MaterialTheme.typography.labelSmall, modifier = Modifier.background(Palette.Text.copy(alpha = 0.12f), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 1.dp))
            Text(suggestion.label, style = MaterialTheme.typography.labelLarge, maxLines = 1)
            Text(count, style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
        }
    }
}
