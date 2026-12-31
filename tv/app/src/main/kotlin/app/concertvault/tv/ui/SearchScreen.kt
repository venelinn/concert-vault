package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import android.content.res.Resources
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.ui.focus.onFocusChanged
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Shelf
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
    /** Where the result rails are (as on Home). */
    val rails = RailsState()
    /** The query and [only] the rails were laid out for: a new one starts them over. */
    var railsFor: Pair<String?, Set<String>?>? = null
    /** Suggestions for [query] (spec 007 US3). */
    var suggestions by mutableStateOf<List<Suggestion>>(emptyList())
    /** A chosen artist/place/year: results are limited to its concerts until the query is edited. */
    var only by mutableStateOf<Set<String>?>(null)
}

/** One rail of results, and the songs its cards play from (a song's versions). */
private class SearchRail(val shelf: Shelf, val songs: Map<String, SongHit> = emptyMap())

/** The search field, suggestions and count above the rails; the rails slide up over it. */
private val HeaderHeight = 212.dp

/** Room above the focused rail's title, as under Home's top bar. */
private val RailsTop = 24.dp

/** How many concerts the Top results rail shows (when nothing tells what was searched). */
private const val TOP_RESULTS = 10

/**
 * Results as Home-style rails, led by what was searched: each matching artist, song, concert, place or
 * year is a rail (an exact name first, so "one" leads with the song One and its cards play from it;
 * one that only repeats concerts already shown is left out), then whatever else was found, one rail
 * per artist. Without suggestions (index still building): Top
 * results, then one rail per artist.
 */
private fun searchRails(
    items: List<ConcertSummary>,
    suggestions: List<Suggestion>,
    songHits: Map<String, SongHit>,
    query: String,
    res: Resources,
): List<SearchRail> {
    if (items.isEmpty()) return emptyList()
    val byId = items.associateBy { it.id }
    val q = SearchIndex.normalize(query)
    val rails = mutableListOf<SearchRail>()
    val shown = HashSet<String>()
    // sortedByDescending is stable: exact names first, the index's own order otherwise.
    for (s in suggestions.sortedByDescending { SearchIndex.normalize(it.label) == q }) {
        val songs = if (s.kind.songs) s.hits.filter { it.concertId in byId }.distinctBy { it.concertId }.associateBy { it.concertId } else emptyMap()
        val cards = if (s.kind.songs) songs.keys.map(byId::getValue) else s.concertIds.mapNotNull(byId::get)
        // A match whose concerts are all in a rail above adds nothing (the S&M concert under Metallica).
        if (cards.isEmpty() || (rails.isNotEmpty() && cards.all { it.id in shown })) continue
        val count = if (s.kind == SuggestionKind.Song) {
            res.getQuantityString(R.plurals.suggestion_versions, cards.size, cards.size)
        } else {
            res.getQuantityString(R.plurals.suggestion_concerts, cards.size, cards.size)
        }
        rails += SearchRail(Shelf("${s.kind}:${s.key}", res.getString(R.string.search_rail, res.getString(s.kind.label), s.label, count), cards), songs)
        cards.mapTo(shown) { it.id }
    }
    val groups = items.filter { it.id !in shown }.groupBy { SearchIndex.normalize(it.artist) }
    if (rails.isEmpty() && groups.size > 1) {
        rails += SearchRail(Shelf("top", res.getString(R.string.search_top), items.take(TOP_RESULTS)), songHits)
    }
    for ((key, cards) in groups) {
        val name = cards.first().artist?.takeIf { key.isNotEmpty() } ?: res.getString(R.string.search_other)
        val count = res.getQuantityString(R.plurals.suggestion_concerts, cards.size, cards.size)
        rails += SearchRail(Shelf("by:$key", "$name · $count", cards), songHits.filterKeys { id -> cards.any { it.id == id } })
    }
    return rails
}

private val SuggestionKind.label
    get() = when (this) {
        SuggestionKind.Artist -> R.string.suggestion_artist
        SuggestionKind.Concert -> R.string.suggestion_concert
        SuggestionKind.Song -> R.string.suggestion_song
        SuggestionKind.Venue -> R.string.suggestion_venue
        SuggestionKind.City -> R.string.suggestion_city
        SuggestionKind.Year -> R.string.suggestion_year
        SuggestionKind.Guest -> R.string.suggestion_guest
    }

@Composable
fun SearchScreen(
    state: SearchState,
    onSearch: suspend (String) -> CatalogPage?,
    onOpen: (id: String) -> Unit,
    /** Play (or resume) a concert from its open card. */
    onPlayId: (id: String) -> Unit,
    onToggleList: suspend (id: String, inList: Boolean) -> Boolean,
    /** The TV's own index; null while it's being built (search still works, without suggestions). */
    index: SearchIndex? = null,
    /** A song suggestion was chosen: every concert where it's played. */
    onSong: (Suggestion) -> Unit = {},
    /** A concert found through one of its songs was chosen: play from that song. */
    onPlaySong: (SongHit) -> Unit = {},
    /** Recent searches on this TV, newest first: pills while the field is empty. */
    recent: List<String> = emptyList(),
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

    val results = state.results?.let { page ->
        val only = state.only
        if (only == null) page else page.items.filter { it.id in only }.takeIf { it.isNotEmpty() }?.let { page.copy(items = it, total = it.size) } ?: page
    }
    val q = state.resultsFor.orEmpty()
    // Concerts found by a song play from it (the concert itself is under More info).
    val songHits = remember(q, index) { if (index == null || q.isBlank()) emptyMap() else index.songHits(q) }
    val rails = remember(results, state.suggestions, songHits, q) {
        searchRails(results?.items.orEmpty(), state.suggestions, songHits, q, context.resources)
    }
    // New results start the rails over; the same ones (Back from a concert) keep their place.
    val railsKey = state.resultsFor to state.only
    LaunchedEffect(railsKey) {
        if (state.railsFor != railsKey) {
            state.rails.reset()
            state.railsFor = railsKey
        }
    }
    val songsByRail = remember(rails) { rails.associate { it.shelf.id to it.songs } }

    val field = remember { FocusRequester() }
    val firstPill = remember { FocusRequester() }
    val railsFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        runCatching { if (state.rails.row >= 0 && rails.isNotEmpty()) railsFocus.requestFocus() else field.requestFocus() }
    }

    val headerContent: @Composable () -> Unit = {
        Column(Modifier.fillMaxSize().padding(start = 48.dp, end = 48.dp, top = 32.dp - RailsTop), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.search_title), style = MaterialTheme.typography.headlineMedium)
            // Bottom-aligned: the field has its label above, the mic sits beside the box itself.
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TvTextField(
                    label = stringResource(R.string.search_label),
                    showLabel = false,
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
                    modifier = Modifier.focusRequester(field).onFocusChanged { if (it.hasFocus) state.rails.row = -1 },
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
                // Beside the field, so the header keeps one height.
                val status = when (voice.status) {
                    VoiceStatus.Listening -> R.string.search_listening to Palette.Accent
                    VoiceStatus.NotHeard -> R.string.search_voice_failed to Palette.Error
                    VoiceStatus.Denied -> R.string.search_voice_denied to Palette.Error
                    VoiceStatus.Idle -> null
                }
                status?.let { (text, color) ->
                    Text(stringResource(text), style = MaterialTheme.typography.bodyMedium, color = color, modifier = Modifier.padding(bottom = 10.dp))
                }
            }
            // Always this tall, with or without suggestions, so the rails start at the same place.
            Box(Modifier.fillMaxWidth().height(44.dp)) {
                if (state.query.isBlank() && recent.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 6.dp)) {
                        itemsIndexed(recent, key = { _, it -> it }) { i, q ->
                            RecentPill(
                                q,
                                modifier = (if (i == 0) Modifier.focusRequester(firstPill) else Modifier)
                                    .onFocusChanged { if (it.hasFocus) state.rails.row = -1 },
                                onClick = {
                                    state.only = null
                                    state.query = q
                                },
                            )
                        }
                    }
                } else if (state.suggestions.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 6.dp)) {
                        itemsIndexed(state.suggestions, key = { _, it -> "${it.kind}:${it.key}" }) { i, suggestion ->
                            SuggestionPill(
                                suggestion,
                                modifier = (if (i == 0) Modifier.focusRequester(firstPill) else Modifier)
                                    .onFocusChanged { if (it.hasFocus) state.rails.row = -1 },
                                onClick = {
                                    if (suggestion.kind.songs) {
                                        onSong(suggestion)
                                    } else if (suggestion.concertIds.size == 1) {
                                        onOpen(suggestion.concertIds.first())
                                    } else {
                                        state.query = suggestion.label
                                        state.only = suggestion.concertIds.toSet()
                                    }
                                },
                            )
                        }
                    }
                }
            }
            val line = when {
                results == null -> stringResource(R.string.search_intro)
                results.items.isEmpty() -> stringResource(R.string.search_none, q)
                else -> pluralStringResource(R.plurals.search_count, results.total, results.total)
            }
            Text(line, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1)
        }
    }

    // The header always sits in the rails' stack, results or not: moving it there when the first results
    // came made a new field, which ended typing and closed the keyboard after the first letters.
    Box(Modifier.fillMaxSize().background(Palette.Background)) {
        run {
            RailStack(
                shelves = rails.map { it.shelf },
                state = state.rails,
                focus = railsFocus,
                onOpen = onOpen,
                onPlayId = onPlayId,
                onToggleList = onToggleList,
                onExitTop = { runCatching { if (state.suggestions.isNotEmpty() || (state.query.isBlank() && recent.isNotEmpty())) firstPill.requestFocus() else field.requestFocus() }.isSuccess },
                modifier = Modifier.padding(top = RailsTop),
                headerHeight = HeaderHeight,
                songAt = { shelf, id -> songsByRail[shelf]?.get(id) },
                onPlaySong = onPlaySong,
                header = headerContent,
            )
        }
    }
}

/** One suggestion: what it is (artist, song…), its name and how many concerts it leads to. */
@Composable
private fun SuggestionPill(suggestion: Suggestion, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val kind = stringResource(suggestion.kind.label)
    val count = if (suggestion.kind == SuggestionKind.Guest) {
        pluralStringResource(R.plurals.suggestion_songs, suggestion.hits.size, suggestion.hits.size)
    } else if (suggestion.kind.songs) {
        pluralStringResource(R.plurals.suggestion_versions, suggestion.hits.size, suggestion.hits.size)
    } else {
        pluralStringResource(R.plurals.suggestion_concerts, suggestion.concertIds.size, suggestion.concertIds.size)
    }
    Surface(
        onClick = onClick,
        modifier = modifier,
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

/** A recent search: OK searches it again. */
@Composable
private fun RecentPill(query: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        modifier = modifier,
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
            Text(stringResource(R.string.search_recent).uppercase(), style = MaterialTheme.typography.labelSmall, modifier = Modifier.background(Palette.Text.copy(alpha = 0.12f), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 1.dp))
            Text(query, style = MaterialTheme.typography.labelLarge, maxLines = 1)
        }
    }
}
