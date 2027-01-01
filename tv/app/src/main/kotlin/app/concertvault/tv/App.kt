package app.concertvault.tv

import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import app.concertvault.tv.ui.FolderPicker
import app.concertvault.tv.ui.LibraryScreen
import app.concertvault.tv.ui.LookupKeysScreen
import app.concertvault.tv.ui.FolderKindScreen
import app.concertvault.tv.ui.WelcomeScreen
import kotlinx.coroutines.flow.first
import app.concertvault.tv.ui.ServerScreen
import app.concertvault.tv.data.smb.SmbTarget
import app.concertvault.tv.data.smb.SmbSyncFiles
import app.concertvault.tv.data.FileShares
import app.concertvault.tv.data.SetlistStyle
import app.concertvault.tv.data.DEFAULT_SONG_NAME_SECONDS
import app.concertvault.tv.data.nas.ViewingLog
import app.concertvault.tv.data.nas.SyncResult
import app.concertvault.tv.data.nas.SnapshotStore
import app.concertvault.tv.data.nas.NasSource
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.CatalogSource
import app.concertvault.tv.data.clock
import app.concertvault.tv.player.PlayerWake
import java.io.File
import app.concertvault.tv.data.smb.SmbLogin
import app.concertvault.tv.data.smb.SmbShares
import android.app.Activity
import android.content.Context
import android.content.res.Resources
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Text
import app.concertvault.tv.data.API_VERSION
import app.concertvault.tv.data.Api
import app.concertvault.tv.data.ApiResult
import app.concertvault.tv.data.CatalogPage
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.player.AudioTrackPref
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.Home
import app.concertvault.tv.data.SettingsRepository
import app.concertvault.tv.data.StartAt
import app.concertvault.tv.data.resumeAt
import app.concertvault.tv.data.TvSettings
import app.concertvault.tv.data.apiBase
import app.concertvault.tv.player.PlayerScreen
import app.concertvault.tv.ui.Backend
import app.concertvault.tv.ui.ConcertScreen
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.ui.RailsState
import app.concertvault.tv.ui.artistMatchKey
import app.concertvault.tv.ui.ArtistScreen
import app.concertvault.tv.data.songsOf
import app.concertvault.tv.ui.PlaylistScreen
import app.concertvault.tv.ui.DocumentariesScreen
import app.concertvault.tv.ui.nextEpisodeIndex
import app.concertvault.tv.ui.PlaylistsScreen
import app.concertvault.tv.data.isSongList
import app.concertvault.tv.ui.PLAYLISTS_SHELF
import app.concertvault.tv.ui.PLAYLIST_CARD
import app.concertvault.tv.ui.playlistCard
import app.concertvault.tv.ui.SavePlaylistDialog
import app.concertvault.tv.data.clips
import app.concertvault.tv.player.PlayNext
import app.concertvault.tv.player.UpNext
import app.concertvault.tv.player.toUpNext
import app.concertvault.tv.data.deleted
import app.concertvault.tv.data.moved
import app.concertvault.tv.data.without
import app.concertvault.tv.ui.ConcertsScreen
import app.concertvault.tv.ui.ConcertsState
import app.concertvault.tv.ui.ConnectScreen
import app.concertvault.tv.ui.HomeScreen
import app.concertvault.tv.ui.ExitDialog
import app.concertvault.tv.ui.LocalSyncStatus
import app.concertvault.tv.ui.SyncState
import app.concertvault.tv.ui.CONTINUE_SHELF
import app.concertvault.tv.ui.HomeState
import app.concertvault.tv.ui.LocalBackend
import app.concertvault.tv.ui.NavPage
import app.concertvault.tv.ui.OfflineScreen
import app.concertvault.tv.ui.NasTestScreen
import app.concertvault.tv.ui.SamplesScreen
import app.concertvault.tv.ui.SearchScreen
import app.concertvault.tv.ui.SearchState
import app.concertvault.tv.ui.SettingsScreen
import app.concertvault.tv.ui.Intro
import app.concertvault.tv.ui.imageLoaderFor
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import app.concertvault.tv.data.history.SessionStore
import app.concertvault.tv.player.VersionsPlayer
import app.concertvault.tv.ui.SongVersionsScreen
import app.concertvault.tv.data.search.Suggestion
import app.concertvault.tv.data.search.SongHit
import app.concertvault.tv.data.search.SearchIndex
import app.concertvault.tv.data.backup.SettingsBackup
import app.concertvault.tv.ui.RestoreScreen
import app.concertvault.tv.ui.SyncProgress
import app.concertvault.tv.ui.LocalSyncPercent
import app.concertvault.tv.ui.Screensaver
import app.concertvault.tv.ui.ScreensaverSteps
import app.concertvault.tv.data.Ambient
import app.concertvault.tv.data.search.IndexConcert
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import android.view.KeyEvent

/** A playlist being played (spec 011): its name, entries and the one playing. */
private data class PlayQueue(val name: String, val items: List<app.concertvault.tv.data.PlaylistItem>, val index: Int)

private sealed interface Screen {
    data object Loading : Screen
    data class Connect(val error: String? = null) : Screen
    data class Offline(val address: String) : Screen
    data object Home : Screen
    data class Concert(val detail: ConcertDetail) : Screen
    /** "More from <artist>": the artist's concerts, opened from a concert page. */
    data class Artist(val from: ConcertDetail, val concerts: List<ConcertSummary>, val rails: RailsState = RailsState()) : Screen
    data object Search : Screen
    /** Every concert where a song is played (spec 007 US3/US8). */
    data class Song(val song: Suggestion) : Screen
    /** Settings saved in the catalog folder, offered for restoring (spec 007). */
    data class Restore(val backup: SettingsBackup) : Screen
    /** Song versions played back to back (spec 007 US8). */
    data class Versions(val hits: List<SongHit>, val title: String) : Screen
    data object Concerts : Screen
    data object MyList : Screen
    /** Spec 011: the Playlists tab, one playlist, and a playlist playing. */
    data object Playlists : Screen
    /** TV shows and documentary films (spec 013). */
    data object Documentaries : Screen
    data object Stats : Screen
    /** [focus]: the entry played from last, so Back from the player lands on it. */
    data class PlaylistPage(val id: String, val focus: Int? = null) : Screen
    data object Settings : Screen
    data class Samples(val items: List<ConcertDetail>) : Screen
    /** [test]: a spec 003 SMB test: the file is on a share, no progress saved anywhere. */
    /** [next]: a TV show's episodes still to come (spec 013), played in turn when this one ends. */
    /** [extra]: one of the concert's extras on its own: no progress, no viewing recorded. */
    /**
     * The player. [endAt]: stop there (a playlist's song ends at the next chapter). [queue]: playing a
     * playlist, this entry and the rest (spec 011): the end, Previous and Next move between entries.
     */
    data class Player(
        val concert: ConcertDetail,
        val startAt: StartAt? = null,
        val test: Boolean = false,
        val next: List<String> = emptyList(),
        val extra: Boolean = false,
        val endAt: StartAt? = null,
        val queue: PlayQueue? = null,
    ) : Screen
    data object NasTest : Screen
    /** Add ([id] null) or edit a file server. */
    data class Server(val id: String?) : Screen
    /** The share holding the catalog (sync folder). */
    data object SyncShare : Screen
    /** The first download of the NAS copy. */
    data object Syncing : Screen
    /** First run with nothing set up (spec 005 FR-001): add a file server, or the other ways in. */
    data object Welcome : Screen
    /** The TV's own library folders (spec 005). */
    data object Library : Screen
    /** Picking a library folder on a file server. */
    data object LibraryPicker : Screen
    /** A just-picked library folder: what it holds (spec 005). */
    data class FolderKind(val serverId: String, val folder: String) : Screen
    /** A library folder's options: its kind, scan again, remove. */
    data class LibraryFolder(val id: String) : Screen

    /** Optional TMDb and fanart.tv keys for online lookups (spec 005 FR-016a). */
    data object LookupKeys : Screen
    /** After the first folder: turn on online lookups? (spec 005 US4, asked once.) */
    data object LookupsOffer : Screen
}

/** Turns a failed call into the message shown to the owner. */
private fun message(res: Resources, address: String, result: ApiResult<*>): String? = when (result) {
    is ApiResult.Ok -> null
    ApiResult.Unreachable -> res.getString(R.string.error_unreachable, address)
    ApiResult.NotConcertVault -> res.getString(R.string.error_not_concert_vault)
    is ApiResult.VersionMismatch -> res.getString(R.string.error_version, API_VERSION, result.server)
    ApiResult.Unauthorized -> res.getString(R.string.error_unauthorized)
    ApiResult.CodeInvalid -> res.getString(R.string.error_code_invalid)
    ApiResult.TooManyAttempts -> res.getString(R.string.error_too_many_attempts)
    is ApiResult.Failed -> res.getString(R.string.error_generic, result.reason)
}

/** The name shown in Settings → TV on the Mac: the TV's own name ("Living room TV"), else its model. */
private fun deviceName(context: Context): String {
    val named = runCatching { Settings.Global.getString(context.contentResolver, "device_name") }.getOrNull()
    return (named?.takeIf { it.isNotBlank() } ?: Build.MODEL ?: "Google TV").trim().take(60)
}

@Composable
fun App(repo: SettingsRepository, idle: IdleWatch) {
    val res = LocalResources.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val settings by repo.settings.collectAsState(initial = null)
    // Screen history: Back pops it. Root screens (pairing, offline, home) replace it.
    val stack = remember { mutableStateListOf<Screen>(Screen.Loading) }
    var backend by remember { mutableStateOf<Backend?>(null) }
    var home by remember { mutableStateOf<Home?>(null) }
    val homeState = remember { HomeState() }
    val searchState = remember { SearchState() }
    var backupStatus by remember { mutableStateOf<String?>(null) }
    val concertsState = remember { ConcertsState() }
    val myListState = remember { ConcertsState() }
    val documentariesState = remember { app.concertvault.tv.ui.DocumentariesState() }
    var notice by remember { mutableStateOf<String?>(null) }
    // The opening animation plays over the first screen while it loads.
    var intro by remember { mutableStateOf(true) }

    fun root(screen: Screen) {
        stack.clear()
        stack.add(screen)
    }
    fun push(screen: Screen) = stack.add(screen)
    fun pop() {
        if (stack.size > 1) stack.removeAt(stack.lastIndex)
        // Back on My list: reload it, the concert may have left the list.
        if (stack.last() == Screen.MyList) myListState.loadedFor = null
    }

    /** Where a failed call leads: offline → keep the pairing and offer Retry; unpaired → pair again. */
    suspend fun afterFailure(address: String, result: ApiResult<*>) {
        when (result) {
            ApiResult.Unreachable -> root(Screen.Offline(address))
            ApiResult.Unauthorized -> {
                repo.forgetToken()
                backend = null
                root(Screen.Connect(res.getString(R.string.error_unauthorized)))
            }
            else -> root(Screen.Connect(message(res, address, result)))
        }
    }

    /** Opens the catalog with a saved token. */
    suspend fun open(address: String, token: String): ApiResult<*> {
        val base = apiBase(address) ?: return ApiResult.NotConcertVault
        val api = Api(base, token, File(context.filesDir, "index.json"))
        val info = api.checkInfo()
        if (info !is ApiResult.Ok) return info
        val loaded = api.home()
        if (loaded is ApiResult.Ok) {
            backend = Backend(api, imageLoaderFor(context, api))
            home = loaded.value
            root(Screen.Home)
        }
        return loaded
    }

    /** Pairs with the code from Settings → TV, then opens the catalog. Returns an error message or null. */
    suspend fun pairAndOpen(address: String, code: String): String? {
        val base = apiBase(address) ?: return res.getString(R.string.error_not_concert_vault)
        val unpaired = Api(base, null)
        val info = unpaired.checkInfo()
        if (info !is ApiResult.Ok) return message(res, address, info)
        val paired = unpaired.pair(code, deviceName(context))
        if (paired !is ApiResult.Ok) return message(res, address, paired)
        repo.saveConnection(address, paired.value.token)
        val opened = open(address, paired.value.token)
        return if (opened is ApiResult.Ok) null else message(res, address, opened)
    }

    /** Runs a call; any failure other than "it just didn't work" (offline, unpaired) leaves for the right root screen. */
    suspend fun <T> call(block: suspend (CatalogSource) -> ApiResult<T>): T? {
        val b = backend ?: return null
        return when (val r = block(b.api)) {
            is ApiResult.Ok -> r.value
            ApiResult.Unreachable, ApiResult.Unauthorized -> {
                afterFailure(settings?.address.orEmpty(), r)
                null
            }
            else -> {
                notice = message(res, settings?.address.orEmpty(), r)
                null
            }
        }
    }

    fun refreshHome() = scope.launch { call { it.home() }?.let { home = it } }

    // ---- Playlists (spec 011): loaded with the cards their covers and rows need; saved whole.
    var playlists by remember { mutableStateOf<List<app.concertvault.tv.data.Playlist>?>(null) }
    var playlistConcerts by remember { mutableStateOf<Map<String, app.concertvault.tv.data.ConcertSummary>>(emptyMap()) }
    var saving by remember { mutableStateOf<Pair<app.concertvault.tv.data.PlaylistItem, String?>?>(null) }
    suspend fun loadPlaylists() {
        val b = backend ?: return
        val list = (b.api.playlists() as? ApiResult.Ok)?.value ?: return
        val ids = list.flatMap { p -> p.items.map { it.concertId } }.distinct().filter { it !in playlistConcerts }
        val cards = ids.chunked(200).flatMap { (b.api.summaries(it) as? ApiResult.Ok)?.value.orEmpty() }
        playlistConcerts = playlistConcerts + cards.associateBy { it.id }
        playlists = list
    }
    fun refreshPlaylists() = scope.launch { loadPlaylists() }
    /** Fresh cards (with progress) for the shows' episodes, after one was played. */
    suspend fun refreshEpisodes() {
        val b = backend ?: return
        // Every playlist's entries, not only shows': list rows show how far each concert was watched too.
        val ids = playlists.orEmpty().flatMap { p -> p.items.map { it.concertId } }.distinct()
        val cards = ids.chunked(200).flatMap { (b.api.summaries(it) as? ApiResult.Ok)?.value.orEmpty() }
        playlistConcerts = playlistConcerts + cards.associateBy { it.id }
    }
    /**
     * A TV show's episodes in the full player (spec 013): the first of [ids] from where it was left, the
     * rest in turn as each one ends. One that can't play is skipped. [replace]: in place of the ended one.
     */
    fun playEpisodes(ids: List<String>, replace: Boolean = false) {
        scope.launch {
            var rest = ids
            while (rest.isNotEmpty()) {
                val d = call { it.concert(rest.first()) }
                rest = rest.drop(1)
                if (d == null || !d.available) continue
                val screen = Screen.Player(d, d.resumeAt(), next = rest)
                if (replace) stack[stack.lastIndex] = screen else push(screen)
                return@launch
            }
            if (replace) pop()
        }
    }

    /**
     * Plays entry [index] of a playlist with songs in the full player, as from a concert's page: a song from
     * just before its chapter to the next one, a whole concert from its start. Entries that can't play are
     * skipped; past the last one the player closes. [replace]: instead of the playing entry.
     */
    fun playQueue(name: String, items: List<app.concertvault.tv.data.PlaylistItem>, index: Int, replace: Boolean = false) {
        scope.launch {
            var i = index
            while (i in items.indices) {
                val item = items[i]
                val d = call { it.concert(item.concertId) }
                val clip = d?.takeIf { it.available }?.let { c -> item.clips(c)?.firstOrNull { c.playlist.getOrNull(it.fileIndex)?.url?.isNotEmpty() == true } }
                if (d == null || clip == null) {
                    i++
                    continue
                }
                val queue = PlayQueue(name, items, i)
                val screen = if (item.isSong) {
                    val end = clip.end ?: d.playlist[clip.fileIndex].durationSeconds ?: Double.MAX_VALUE
                    Screen.Player(d, StartAt(clip.fileIndex, clip.start), endAt = StartAt(clip.fileIndex, end), queue = queue)
                } else {
                    // A whole concert goes on from where it was left, as from its page.
                    Screen.Player(d, d.resumeAt(), queue = queue)
                }
                if (replace) stack[stack.lastIndex] = screen else push(screen)
                return@launch
            }
            if (replace) pop()
        }
    }

    /**
     * Plays a playlist or collection from [from]. Whole concerts play one after another in the full player
     * (chapters, setlist, audio, resume), as from a concert's page; a list with songs in it plays each
     * entry in the full player too (`playQueue`), one after another.
     */
    fun playPlaylist(name: String, items: List<app.concertvault.tv.data.PlaylistItem>, from: Int, shuffle: Boolean) {
        if (items.any { it.isSong }) {
            if (shuffle) playQueue(name, items.shuffled(), 0) else playQueue(name, items, from)
            return
        }
        val ids = items.map { it.concertId }
        playEpisodes(if (shuffle) ids.shuffled() else ids.drop(from))
    }

    // ---- Documentaries (spec 013): shows arrive with the playlists; films are the Type filter's, minus episodes.
    var docFilms by remember { mutableStateOf<List<app.concertvault.tv.data.ConcertSummary>?>(null) }
    suspend fun loadDocumentaries() {
        loadPlaylists()
        val b = backend ?: return
        val episodes = playlists.orEmpty().filter { it.isShow }.flatMap { p -> p.items.map { it.concertId } }.toSet()
        val browse = (b.api.browse(app.concertvault.tv.data.BrowseFilters(group = false, kind = app.concertvault.tv.data.Kind.Film)) as? ApiResult.Ok)?.value
        docFilms = browse?.rails?.flatMap { it.items }?.filter { it.id !in episodes }.orEmpty()
    }
    // The Documentaries tab shows only when there's a documentary film or show to put in it.
    var hasDocumentaries by remember { mutableStateOf(false) }
    LaunchedEffect(backend?.api, home) {
        if (backend == null) { hasDocumentaries = false; return@LaunchedEffect }
        loadDocumentaries()
        hasDocumentaries = docFilms.orEmpty().isNotEmpty() || playlists.orEmpty().any { it.isShow }
    }
    fun openDocumentaries() {
        // The episodes' progress too: the shows' cards show how far into each one.
        scope.launch { loadDocumentaries(); refreshEpisodes() }
        if (stack.lastOrNull() == Screen.Documentaries) return
        if (stack.lastOrNull() == Screen.Home) push(Screen.Documentaries) else stack[stack.lastIndex] = Screen.Documentaries
    }
    /** Saves a whole playlist; shows it at once, reloads after. False when the source refused it. */
    suspend fun savePlaylist(p: app.concertvault.tv.data.Playlist): Boolean {
        val b = backend ?: return false
        val ok = b.api.savePlaylist(p) is ApiResult.Ok
        if (ok) {
            val others = playlists.orEmpty().filterNot { it.id == p.id }
            playlists = if (p.deletedAt != null) others else listOf(p) + others
            loadPlaylists()
        }
        return ok
    }
    LaunchedEffect(backend) { if (backend != null) loadPlaylists() }

    // ---- File shares (spec 003): the TV's copy of the shared snapshot; media straight from SMB shares.
    val nasDir = remember { File(context.filesDir, "nas") }
    val snapshots = remember { SnapshotStore(nasDir) }
    val viewingLog = remember { ViewingLog(File(context.filesDir, "nas-viewing.json")) }
    // This TV's viewings (spec 007): local history, and the queue for the Mac.
    val sessionStore = remember { SessionStore(File(context.filesDir, "sessions.json")) }
    // SMB logins by server: the saved servers, plus any typed in the SMB test.
    val smbLogins = remember { mutableMapOf<String, SmbLogin>() }
    val smbShares = remember {
        SmbShares { host -> smbLogins[host] ?: settings?.shares?.serverByHost(host)?.let { SmbLogin(it.user, it.password) } }
    }
    val shelfTitles = NasSource.ShelfTitles(
        stringResource(R.string.shelf_continue_watching),
        stringResource(R.string.shelf_my_list),
        recentlyWatched = stringResource(R.string.shelf_recently_watched),
        onThisDay = stringResource(R.string.shelf_on_this_day),
        mostPlayed = stringResource(R.string.shelf_most_played),
    )
    // ---- The TV's own library (spec 005): folders it scans itself into library.db; no Mac needed.
    val libraryDb = remember { app.concertvault.tv.data.library.LibraryDb(context) }
    val libraryStore = remember { SnapshotStore(File(context.filesDir, "library")) }
    val libraryScanner = remember {
        app.concertvault.tv.data.library.LibraryScanner(
            libraryDb,
            libraryStore.file(""),
            // Never scan over a playing concert (FR-009): wait between folders and concerts until it closes.
            pauseWhilePlaying = { androidx.compose.runtime.snapshotFlow { stack.lastOrNull() is Screen.Player }.first { !it } },
            // A moved or renamed concert keeps its My list, progress and playlist places (FR-010).
            onMoved = { from, to, files -> viewingLog.carryOver(from, to, files) },
        )
    }
    val scanState by libraryScanner.state.collectAsState()
    // Online lookups for the library (spec 005 US4): off until the user turns them on on this TV. Every
    // request goes through LibraryHttp, which refuses them all while the switch is off.
    val lookups = remember {
        app.concertvault.tv.data.library.lookup.Lookups(
            libraryDb,
            app.concertvault.tv.data.library.lookup.LibraryHttp(enabled = { settings?.library?.lookupsOn == true }),
            libraryStore.file(""),
            // A key typed on this TV, else the one built into the app (TV 0.24, like Jellyfin's).
            tmdbKey = { settings?.library?.tmdbKey?.ifBlank { null } ?: app.concertvault.tv.BuildConfig.TMDB_KEY },
            fanartKey = { settings?.library?.fanartKey?.ifBlank { null } ?: app.concertvault.tv.BuildConfig.FANART_KEY },
            pauseWhilePlaying = { androidx.compose.runtime.snapshotFlow { stack.lastOrNull() is Screen.Player }.first { !it } },
        )
    }
    // Settings → About → Check for updates: GitHub is asked only when the user presses it.
    val appUpdates = remember { app.concertvault.tv.data.update.AppUpdates(context, app.concertvault.tv.BuildConfig.VERSION_NAME) }
    val updateState by appUpdates.state.collectAsState()
    var lookingUp by remember { mutableStateOf(false) }
    // Another lookup run, or scan, was asked for while one was going: run it once that one ends.
    var lookupAgain by remember { mutableStateOf(false) }
    var scanAgain by remember { mutableStateOf<List<app.concertvault.tv.data.LibraryFolderRef>?>(null) }
    // Setlists stored inside the videos (spec 005 Phase 10): read after scans and lookups, a few bytes each.
    val chapterPass = remember {
        app.concertvault.tv.data.library.ChapterPass(
            libraryDb,
            open = { location ->
                val share = location.substringBefore('/')
                settings?.shares?.let { fs -> fs.server(fs.shareHosts[share])?.host }?.let { host -> smbShares.openSource(host, share, location.substringAfter('/')) }
            },
            pauseWhilePlaying = { androidx.compose.runtime.snapshotFlow { stack.lastOrNull() is Screen.Player }.first { !it } },
        )
    }
    // Showing the TV's own library (not a Manager catalog): no Collections there (FR-012a); Stats are worked out on the TV.
    var onLibrary by remember { mutableStateOf(false) }
    // Items per library folder, refreshed whenever a scan finishes or makes progress.
    var libraryCounts by remember { mutableStateOf(emptyMap<String, Int>()) }
    LaunchedEffect(scanState.found, scanState.running) {
        libraryCounts = withContext(Dispatchers.IO) { app.concertvault.tv.data.library.LibraryCatalog.counts(libraryDb) }
    }
    val recentlyAdded = stringResource(R.string.shelf_recently_added)
    // Beside a Manager catalog, the TV's own scanned concerts get their own row (spec 005 US6).
    val fromFolders = stringResource(R.string.shelf_from_folders)
    var syncing by remember { mutableStateOf(false) }
    // (bytes on the TV, bytes of the whole copy) while a sync downloads, for the progress bar.
    var syncProgress by remember { mutableStateOf<Pair<Long, Long>?>(null) }

    /** The server host that serves [share], from the remembered mapping. */
    fun hostOf(fs: FileShares, share: String): String? = fs.server(fs.shareHosts[share])?.host

    fun backupOf(fs: FileShares) = SettingsBackup.of(fs, settings?.audioMode ?: AudioMode.Auto, settings?.address.orEmpty(), deviceName(context), audioTrack = settings?.audioTrack, library = settings?.library)

    /** The catalog folder's files on its server, or null when it isn't set up. */
    fun catalogFiles(fs: FileShares): SmbSyncFiles? =
        fs.syncShare.takeIf { it.isNotBlank() }?.let { share -> hostOf(fs, share.substringBefore('/'))?.let { SmbSyncFiles(smbShares, it, share) } }

    /** The settings copy in the catalog folder, if there is one. */
    suspend fun readBackup(fs: FileShares): SettingsBackup? = catalogFiles(fs)?.let { SettingsBackup.parse(it.text(SettingsBackup.FILE_NAME).first) }

    /** Shows the copy we have as the catalog; false if there's none yet. */
    suspend fun showShares(fs: FileShares): Boolean {
        val own = snapshots.catalog() ?: return false
        // The TV's own folders too (spec 005 US6, FR-019): the scanned concerts the catalog doesn't have.
        val folders = settings?.library?.folders.orEmpty()
        val catalog = if (folders.isEmpty()) own else withContext(Dispatchers.IO) {
            val everywhere = folders.filter { it.showEverywhere }.map { it.id }.toSet()
            val library = app.concertvault.tv.data.library.LibraryCatalog.build(libraryDb, app.concertvault.tv.data.library.LibraryCatalog.Titles(fromFolders), everywhere)
            app.concertvault.tv.data.library.CatalogMerge.merge(own, library) { path -> android.net.Uri.fromFile(libraryStore.file(path)).toString() }
        }
        // Reads the current share map, so shares found after this (e.g. by a later sync) count at once.
        val media = { location: String -> hostOf(settings?.shares ?: fs, location.substringBefore('/'))?.let { SmbTarget.uri(it, location) } }
        val source = NasSource(catalog, snapshots, media, viewingLog, shelfTitles, sessionStore)
        backend = Backend(source, imageLoaderFor(context, source))
        onLibrary = false
        (source.home() as? ApiResult.Ok)?.let { home = it.value }
        return true
    }

    /** Shows the TV's own library as the catalog (spec 005); false when it has no concerts yet. */
    suspend fun showLibrary(folders: List<app.concertvault.tv.data.LibraryFolderRef>? = null): Boolean {
        val everywhere = (folders ?: settings?.library?.folders.orEmpty()).filter { it.showEverywhere }.map { it.id }.toSet()
        val catalog = withContext(Dispatchers.IO) { app.concertvault.tv.data.library.LibraryCatalog.build(libraryDb, app.concertvault.tv.data.library.LibraryCatalog.Titles(recentlyAdded), everywhere) }
        val fs = settings?.shares ?: FileShares()
        val media = { location: String -> hostOf(settings?.shares ?: fs, location.substringBefore('/'))?.let { SmbTarget.uri(it, location) } }
        val source = NasSource(catalog, libraryStore, media, viewingLog, shelfTitles, sessionStore, localStats = true)
        backend = Backend(source, imageLoaderFor(context, source))
        onLibrary = true
        (source.home() as? ApiResult.Ok)?.let { home = it.value }
        return catalog.concerts.isNotEmpty()
    }

    /** Shows the library's latest state in whichever view is up: the library alone, or merged into the catalog. */
    suspend fun refreshShown(folders: List<app.concertvault.tv.data.LibraryFolderRef>? = null) {
        if (onLibrary || snapshots.catalog() == null) showLibrary(folders) else settings?.shares?.let { showShares(it) }
    }

    /**
     * Sends this TV's viewing file now, without a full sync (a chapters flag shouldn't wait up to 15
     * minutes for the next one). A sync in progress sends it anyway; a failure waits for the next sync.
     */
    fun sendViewingNow() = scope.launch {
        val fs = settings?.shares?.takeIf { it.configured } ?: return@launch
        if (syncing) return@launch
        val host = hostOf(fs, fs.syncShare.substringBefore('/')) ?: return@launch
        val payload = viewingLog.payload(deviceName(context), compact = onLibrary) ?: return@launch
        val sent = SmbSyncFiles(smbShares, host, fs.syncShare).write("viewing/${viewingLog.deviceId}.json", payload.toByteArray())
        android.util.Log.i("Sync", "viewing sent at once: $sent")
    }
    LaunchedEffect(Unit) { viewingLog.onUrgent = { sendViewingNow() } }

    /**
     * A Concertio Manager published into the Concertio folder (spec 005 FR-019a): the TV's My list, progress
     * and playlists move to the matching catalog concerts (once, with fresh times, so the Manager merges
     * them like any TV's), other TVs' changes read from the folder are dropped (the Manager merges those
     * files itself), and the catalog shows with the folders it doesn't cover.
     */
    suspend fun carryOverToCatalog() {
        if (settings?.library?.configured != true || settings?.library?.carriedOver == true) return
        val catalog = withContext(Dispatchers.IO) { snapshots.catalog() } ?: return
        val moved = withContext(Dispatchers.IO) {
            val library = app.concertvault.tv.data.library.LibraryCatalog.build(libraryDb, app.concertvault.tv.data.library.LibraryCatalog.Titles(recentlyAdded), emptySet())
            val map = app.concertvault.tv.data.library.CatalogMerge.map(library.concerts, catalog.concerts)
            for ((from, m) in map) viewingLog.carryOver(from, m.catalogId, m.fileIds)
            viewingLog.setOthers(emptyList())
            map.size
        }
        repo.setCarriedOver(true)
        android.util.Log.i("Folder", "carried over to the catalog: $moved concerts")
        sendViewingNow()
    }

    /**
     * Syncs with the shares: finds the server of each share the catalog needs (one try per server,
     * remembered), downloads what changed, sends this TV's viewing changes. A new copy replaces the
     * catalog in place (the current screen stays).
     */
    suspend fun syncShares(start: FileShares): SyncResult {
        syncing = true
        val t0 = android.os.SystemClock.elapsedRealtime()
        fun lap(what: String) = android.util.Log.i("Sync", "$what at ${android.os.SystemClock.elapsedRealtime() - t0} ms")
        try {
            var fs = start
            val hostsBefore = start.shareHosts
            /** Finds the server of each share the catalog needs that has none yet (one try per server). */
            suspend fun mapShares() {
                val needed = buildSet {
                    add(fs.syncShare.substringBefore('/'))
                    snapshots.catalog()?.concerts?.forEach { c -> c.playlist.forEach { f -> f.location?.substringBefore('/')?.let(::add) } }
                }
                val known = fs.shareHosts.filter { (share, id) -> share in needed && fs.server(id) != null }.toMutableMap()
                withContext(Dispatchers.IO) {
                    for (share in needed - known.keys) {
                        fs.servers.firstOrNull { smbShares.serves(it.host, share) }?.let { known[share] = it.id }
                    }
                }
                if (known != fs.shareHosts) {
                    repo.setShareHosts(known)
                    fs = fs.copy(shareHosts = known)
                }
            }
            mapShares()
            lap("shares mapped")
            val host = hostOf(fs, fs.syncShare.substringBefore('/')) ?: run {
                repo.setNasCheck(NasCheck.NoFolder)
                return SyncResult.Failed(NasCheck.NoFolder)
            }
            val files = SmbSyncFiles(smbShares, host, fs.syncShare)
            val result = try {
                snapshots.sync(
                    files,
                    // The catalog is in: show it now; artwork keeps arriving behind it.
                    onReady = {
                        if (showShares(fs) && stack.lastOrNull() == Screen.Syncing) root(Screen.Home)
                    },
                    onProgress = { done, total -> syncProgress = done to total },
                )
            } finally {
                syncProgress = null
            }
            lap("snapshot $result")
            // A new catalog may need shares the old one didn't (e.g. a drive the Mac now shares).
            if (result == SyncResult.Updated) mapShares()
            repo.setNasCheck(if (result is SyncResult.Failed) result.check else NasCheck.Ok)
            snapshots.manifest()?.merged?.get(viewingLog.deviceId)?.let { viewingLog.dropThrough(it) }
            viewingLog.payload(deviceName(context))?.let { files.write("viewing/${viewingLog.deviceId}.json", it.toByteArray()) }
            lap("viewing sent")
            // Keep the settings copy current (spec 007), unless the copy there knows servers this TV doesn't
            // (a fresh TV that hasn't restored yet must not overwrite a good copy).
            if (result !is SyncResult.Failed) {
                val there = SettingsBackup.parse(files.text(SettingsBackup.FILE_NAME).first)
                val missing = there?.knowsMore(fs, settings?.library?.folders.orEmpty()) == true
                if (!missing) files.write(SettingsBackup.FILE_NAME, backupOf(fs).encode().toByteArray())
            }
            // A new copy, or newly found shares (concerts that can play now): show it. An unchanged copy
            // with the same shares is already on screen (reloading it parses the whole catalog again).
            if (result == SyncResult.Updated || (result == SyncResult.UpToDate && fs.shareHosts != hostsBefore)) showShares(fs)
            if (result !is SyncResult.Failed) carryOverToCatalog()
            lap("done")
            return result
        } finally {
            syncing = false
        }
    }

    /**
     * The Concertio folder for the TV's own library (spec 005 FR-005a, contracts/concertio-folder.md): when
     * the catalog folder has no Manager catalog (`manifest.json`), reads every other TV's viewing file and
     * applies it newest-wins, then writes this TV's own file (its whole history, compacted) and the
     * settings copy. A folder with a catalog is left to the Manager's sync. Never in the way of browsing.
     */
    suspend fun syncConcertioFolder(): Boolean {
        val fs = settings?.shares?.takeIf { it.configured } ?: return false
        val host = hostOf(fs, fs.syncShare.substringBefore('/'))
            ?: withContext(Dispatchers.IO) { fs.servers.firstOrNull { smbShares.serves(it.host, fs.syncShare.substringBefore('/')) } }?.also { server ->
                repo.setShareHosts(fs.shareHosts + (fs.syncShare.substringBefore('/') to server.id))
            }?.host
            ?: return false
        val files = SmbSyncFiles(smbShares, host, fs.syncShare)
        return try {
            val (manifest, check) = files.text("manifest.json")
            if (manifest != null) {
                // A Manager publishes here now: take its catalog, then carry this TV's state over (FR-019a).
                if (!onLibrary) return false
                android.util.Log.i("Folder", "a Manager catalog appeared in the Concertio folder")
                val result = syncShares(fs)
                if (result !is SyncResult.Failed) carryOverToCatalog()
                return result !is SyncResult.Failed
            }
            if (check != NasCheck.NoCatalog && check != NasCheck.Ok) {
                android.util.Log.w("Folder", "Concertio folder not readable: $check")
                return false
            }
            val names = files.list("viewing").filter { !it.isDir && it.name.endsWith(".json") }.map { it.name }
            val texts = names.associateWith { files.text("viewing/$it").first }
            withContext(Dispatchers.IO) { viewingLog.setOthers(app.concertvault.tv.data.library.ConcertioFolder.othersChanges(texts, viewingLog.deviceId)) }
            viewingLog.payload(deviceName(context), compact = true)?.let { files.write("viewing/${viewingLog.deviceId}.json", it.toByteArray()) }
            val there = SettingsBackup.parse(files.text(SettingsBackup.FILE_NAME).first)
            if (there?.knowsMore(fs, settings?.library?.folders.orEmpty()) != true) files.write(SettingsBackup.FILE_NAME, backupOf(fs).encode().toByteArray())
            repo.setNasCheck(NasCheck.Ok)
            android.util.Log.i("Folder", "Concertio folder synced: ${names.size} viewing files")
            refreshShown()
            true
        } catch (e: Exception) {
            android.util.Log.w("Folder", "Concertio folder sync failed: ${e.message}")
            false
        }
    }

    /** Looks up posters and band info that the folders didn't give (spec 005 US4), when lookups are on. */
    fun lookUpMissing(): kotlinx.coroutines.Job = scope.launch {
        if (settings?.library?.lookupsOn != true) return@launch
        // Asked while a run is going (a key saved, a scan finished): one more run afterwards, so what was
        // added or reset meanwhile isn't left until the next scan.
        if (lookingUp) {
            lookupAgain = true
            return@launch
        }
        lookingUp = true
        try {
            do {
                lookupAgain = false
                withContext(Dispatchers.IO) {
                    lookups.run { p -> if (p.concerts + p.bands > 0) withContext(Dispatchers.Main) { refreshShown() } }
                }
            } while (lookupAgain && settings?.library?.lookupsOn == true)
        } catch (e: Exception) {
            // Lookups never get in the way of browsing or playing (FR-016).
            android.util.Log.w("Lookups", "lookups stopped: ${e.message}")
        } finally {
            lookingUp = false
            lookupAgain = false
        }
    }

    /** The chapter pass (Phase 10): setlists inside MKV/MP4 files; Home and search refresh as they arrive. */
    suspend fun readChapters() {
        var shown = 0
        val found = withContext(Dispatchers.IO) {
            runCatching {
                chapterPass.run { if (++shown % 5 == 0) withContext(Dispatchers.Main) { refreshShown() } }
            }.onFailure { android.util.Log.w("Chapters", "chapter pass stopped: ${it.message}") }.getOrDefault(0)
        }
        android.util.Log.i("Chapters", "setlists found inside videos: $found")
        if (found > 0) refreshShown()
    }

    /** Scans the library folders (spec 005 FR-009/FR-012); Home fills in as each folder is done. */
    fun scanLibrary(folders: List<app.concertvault.tv.data.LibraryFolderRef>? = null) = scope.launch {
        val s0 = settings ?: return@launch
        // The list just saved, when given: the settings flow catches up a moment later.
        var list = folders ?: s0.library.folders
        // A folder added (or changed) while a scan runs: scan again with the newest list when it ends,
        // instead of dropping the request (a second folder picked during the first one's scan).
        if (libraryScanner.state.value.running) {
            scanAgain = list
            return@launch
        }
        while (true) {
            libraryScanner.scan(
                list,
                files = { share -> hostOf(settings?.shares ?: s0.shares, share)?.let { app.concertvault.tv.data.library.SmbLibraryFiles(smbShares, it) } },
                onFolderDone = { withContext(Dispatchers.Main) { refreshShown() } },
                // A removed folder's concerts leave My list, progress and playlists too (spec 005 edge case).
                onRemoved = { gone -> viewingLog.forget(gone) },
            )
            list = scanAgain ?: break
            scanAgain = null
        }
        // What was removed (folders, the last one too) disappears from Home now, not at the next sync.
        refreshShown(list)
        repo.setLastScanAt(java.time.Instant.now().toString())
        syncConcertioFolder()
        lookUpMissing().join()
        readChapters()
    }

    /** Opens the library: what's in library.db at once, and a scan when the last one is over 4 hours old. */
    suspend fun openLibrary(lib: app.concertvault.tv.data.LibrarySettings) {
        showLibrary()
        root(Screen.Home)
        scope.launch { syncConcertioFolder() }
        val last = lib.lastScanAt?.let { runCatching { java.time.Instant.parse(it) }.getOrNull() }
        // Opening the database runs its upgrades; one may ask for the folders to be read again now.
        val upgraded = withContext(Dispatchers.IO) { libraryDb.readableDatabase; libraryDb.rescanNeeded.also { libraryDb.rescanNeeded = false } }
        if (upgraded || last == null || last.isBefore(java.time.Instant.now().minus(java.time.Duration.ofHours(4)))) scanLibrary()
        // No scan due: still look up what's missing (after an update that reset old "nothing found"
        // answers, or a run that stopped early), and read video headers not read yet (sound, length,
        // chapters); a pass with nothing to do costs nothing.
        else {
            lookUpMissing()
            scope.launch { readChapters() }
        }
    }

    /** Opens the shared catalog: the local copy at once (then a sync), or a first sync. False if neither works. */
    suspend fun openShares(fs: FileShares): Boolean {
        if (showShares(fs)) {
            root(Screen.Home)
            scope.launch {
                syncShares(fs)
                // The TV's own folders beside the catalog (US6): scanned like a library-only TV's.
                val lib = settings?.library
                val last = lib?.lastScanAt?.let { runCatching { java.time.Instant.parse(it) }.getOrNull() }
                if (lib?.configured == true && (last == null || last.isBefore(java.time.Instant.now().minus(java.time.Duration.ofHours(4))))) scanLibrary()
            }
            return true
        }
        root(Screen.Syncing)
        // syncShares shows the new copy itself, with the shares it just found (don't show it again
        // with [fs], which predates them).
        val result = syncShares(fs)
        if (result is SyncResult.Failed || backend?.api !is NasSource) {
            // Never leave "Getting the catalog…" up after a failure: Settings shows why, with Sync now.
            if (stack.lastOrNull() == Screen.Syncing) root(Screen.Settings)
            return false
        }
        root(Screen.Home)
        return true
    }

    // First launch: the shared catalog when file shares are set up (spec 003), else the Mac pairing, else set up.
    LaunchedEffect(settings == null) {
        val s: TvSettings = settings ?: return@LaunchedEffect
        if (stack.lastOrNull() != Screen.Loading) return@LaunchedEffect
        // A Manager catalog copy on the TV, or a TV that only uses a catalog: the catalog (spec 003). A
        // Concertio folder without a catalog (spec 005) doesn't count: the library opens instead.
        val hasCatalog = withContext(Dispatchers.IO) { snapshots.catalog() != null }
        if (s.shares.configured && (hasCatalog || !s.library.configured) && openShares(s.shares)) return@LaunchedEffect
        // The TV's own library (spec 005): folders it scans itself.
        if (s.library.configured) {
            openLibrary(s.library)
            return@LaunchedEffect
        }
        // Setup not finished: the first-run screen, showing how far it got (spec 005 FR-001).
        if (!s.isConnected) {
            root(Screen.Welcome)
            return@LaunchedEffect
        }
        val result = open(s.address, s.token)
        if (result !is ApiResult.Ok) afterFailure(s.address, result)
    }

    // While the shared catalog is in use: sync every 15 minutes (spec 003 FR-011).
    // The TV's own search index (spec 007 US3): rebuilt for each catalog, and when Search opens (paired:
    // the Mac's catalog may have changed; an unchanged one costs one small request).
    var searchIndex by remember { mutableStateOf<SearchIndex?>(null) }
    // The catalog the index was built from: a sync opens a new one, whose artwork has new file names
    // (the old ones are deleted), so the screensaver's logos and backdrops must come from the new index.
    var indexedApi by remember { mutableStateOf<Any?>(null) }
    val searching = stack.lastOrNull() == Screen.Search
    LaunchedEffect(backend?.api, searching) {
        val api = backend?.api ?: return@LaunchedEffect
        if (searchIndex != null && indexedApi === api && !searching) return@LaunchedEffect
        (api.catalogIndex() as? ApiResult.Ok)?.let { r ->
            searchIndex = withContext(Dispatchers.Default) { SearchIndex(r.value) }
            indexedApi = api
        }
    }

    // Viewings that didn't reach the Mac last time (Mac off, offline) go again when a catalog opens.
    LaunchedEffect(backend?.api) { backend?.api?.let { deliverSessions(it, sessionStore) } }
    val usingShares = backend?.api is NasSource
    LaunchedEffect(usingShares) {
        while (usingShares) {
            delay(15 * 60 * 1000L)
            // The TV's own library: only the Concertio folder (no catalog to download).
            if (onLibrary) syncConcertioFolder() else settings?.shares?.takeIf { it.configured }?.let { syncShares(it) }
        }
    }

    // ---- Screensaver (spec 008): concerts with a sharp backdrop, after a quiet while or from Settings.
    var screensaver by remember { mutableStateOf<List<IndexConcert>?>(null) }
    val saverSteps = remember { ScreensaverSteps() }
    var onScreen by remember { mutableStateOf<IndexConcert?>(null) }
    fun screensaverPool() = Ambient.pool(searchIndex?.concerts?.values?.toList().orEmpty(), settings?.screensaverBetterSound == true, settings?.screensaverAnyBackdrop == true)
    /** Starts it; false when no concert has a good enough backdrop (or the catalog isn't in yet). */
    fun startScreensaver(): Boolean {
        val pool = screensaverPool()
        if (pool.isEmpty()) return false
        onScreen = null
        screensaver = Ambient.order(pool)
        android.util.Log.i("Screensaver", "start: ${pool.size} concerts")
        return true
    }

    val s = settings
    val current = stack.last()
    // A concert paused by the viewer: where (seconds), so the screensaver may start over it (FR-010).
    var playerPausedAt by remember { mutableStateOf<Double?>(null) }
    var playerWake by remember { mutableStateOf<PlayerWake?>(null) }
    val overPausedPlayer = current is Screen.Player && !current.test && playerPausedAt != null
    // Not over playing video, typing or set-up screens.
    val idleAllowed = backend != null && (current == Screen.Home || current is Screen.Concert || current == Screen.Concerts ||
        current == Screen.MyList || current == Screen.Playlists || current == Screen.Documentaries || current is Screen.PlaylistPage || current == Screen.Search || current is Screen.Song || current == Screen.Settings || overPausedPlayer)
    LaunchedEffect(s?.screensaverMinutes, idleAllowed, screensaver == null, searchIndex) {
        val minutes = s?.screensaverMinutes ?: 0
        if (!idleAllowed || minutes <= 0 || screensaver != null) return@LaunchedEffect
        // Sleeps until the quiet time is up, checking again if a key came meanwhile.
        while (true) {
            val wait = minutes * 60_000L - (android.os.SystemClock.elapsedRealtime() - idle.lastInput)
            if (wait <= 0) break
            delay(wait)
        }
        // No catalog with sharp backdrops: try again after the next quiet while.
        if (!startScreensaver()) delay(minutes * 60_000L)
    }
    // While it shows it takes every key (volume aside): left and right step back and forth, OK opens the
    // concert shown, Play plays it, any other key (Back too) leaves. Acting on key up, and only for a key pressed while it showed, so
    // the press that started it (Settings → Start now) doesn't end it.
    val showingSaver = screensaver != null
    DisposableEffect(showingSaver) {
        var pressed: Int? = null
        idle.intercept = if (!showingSaver) null else intercept@{ ev ->
            if (ev.keyCode in setOf(KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_MUTE)) return@intercept false
            if (ev.action == KeyEvent.ACTION_DOWN) {
                if (ev.repeatCount == 0) pressed = ev.keyCode
                return@intercept true
            }
            if (ev.action != KeyEvent.ACTION_UP || pressed != ev.keyCode) return@intercept true
            when (ev.keyCode) {
                KeyEvent.KEYCODE_DPAD_LEFT -> { saverSteps.step(-1); return@intercept true }
                KeyEvent.KEYCODE_DPAD_RIGHT -> { saverSteps.step(1); return@intercept true }
            }
            val shown = onScreen
            screensaver = null
            // Over a paused concert every key goes back to it, at the paused spot; Play plays on.
            if (stack.last() is Screen.Player) {
                val resume = ev.keyCode == KeyEvent.KEYCODE_MEDIA_PLAY || ev.keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                playerWake = PlayerWake((playerWake?.n ?: 0) + 1, resume)
                return@intercept true
            }
            when (ev.keyCode) {
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER ->
                    shown?.let { c -> scope.launch { call { it.concert(c.id) }?.let { push(Screen.Concert(it)) } } }
                KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE ->
                    shown?.let { c -> scope.launch { call { it.concert(c.id) }?.let { push(Screen.Player(it, it.resumeAt())) } } }
            }
            true
        }
        onDispose { idle.intercept = null }
    }
    val content: @Composable () -> Unit = {
        when (current) {
            Screen.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(R.string.loading)) }
            Screen.Syncing -> SyncProgress(syncProgress)
            is Screen.Connect -> key(current) {
                ConnectScreen(initialAddress = s?.address ?: "", initialError = current.error, onConnect = ::pairAndOpen, onUseFileServer = { push(Screen.Settings) })
            }
            is Screen.Offline -> OfflineScreen(
                message = res.getString(R.string.error_unreachable, current.address),
                onRetry = {
                    val result = open(current.address, s?.token.orEmpty())
                    if (result !is ApiResult.Ok) afterFailure(current.address, result)
                },
                onChangeAddress = { root(Screen.Connect()) },
            )
            Screen.Home -> {
                val h = home
                if (h == null || h.shelves.isEmpty() && h.heroes.isEmpty()) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(R.string.home_empty)) }
                } else {
                    // "Your playlists" (spec 011) after Continue watching and My list, as cards that open the playlist.
                    val withPlaylists = playlists.orEmpty().filter { !it.auto && it.items.isNotEmpty() }.takeIf { it.isNotEmpty() }?.let { list ->
                        val cards = list.map { p -> playlistCard(p, playlistTitle(res, p), playlistConcerts) }
                        val at = h.shelves.indexOfFirst { it.id != CONTINUE_SHELF && it.id != "my-list" }.let { if (it < 0) h.shelves.size else it }
                        h.copy(shelves = h.shelves.take(at) + app.concertvault.tv.data.Shelf(PLAYLISTS_SHELF, res.getString(R.string.home_your_playlists), cards) + h.shelves.drop(at))
                    } ?: h
                    fun playlistOf(id: String) = id.removePrefix(PLAYLIST_CARD).takeIf { id.startsWith(PLAYLIST_CARD) }?.let { pid -> playlists?.firstOrNull { it.id == pid } }
                    HomeScreen(
                        home = withPlaylists,
                        state = homeState,
                        onOpen = { id ->
                            val p = playlistOf(id)
                            if (p != null) push(Screen.PlaylistPage(p.id)) else scope.launch { call { it.concert(id) }?.let { push(Screen.Concert(it)) } }
                        },
                        onPlay = { push(Screen.Player(it, it.resumeAt())) },
                        onPlayId = { id ->
                            val p = playlistOf(id)
                            if (p?.isShow == true) playEpisodes(p.items.drop(nextEpisodeIndex(p.items.map { playlistConcerts[it.concertId]?.progress })).map { it.concertId })
                            else if (p != null) playPlaylist(playlistTitle(res, p), p.items, 0, false)
                            else scope.launch { call { it.concert(id) }?.let { push(Screen.Player(it, it.resumeAt())) } }
                        },
                        onToggleList = { id, inList -> call { it.setInMyList(id, inList) } != null },
                        // Off the row at once; then the progress is cleared and Home reloads (the hero may change too).
                        onRemove = { id ->
                            home = h.copy(shelves = h.shelves.mapNotNull { shelf ->
                                if (shelf.id != CONTINUE_SHELF) shelf else shelf.copy(items = shelf.items.filter { it.id != id }).takeIf { it.items.isNotEmpty() }
                            })
                            scope.launch {
                                call { it.clearProgress(id) }
                                refreshHome()
                            }
                        },
                        onSearch = { push(Screen.Search) },
                        onConcerts = { push(Screen.Concerts) },
                        onMyList = { myListState.loadedFor = null; push(Screen.MyList) },
                        onPlaylists = { refreshPlaylists(); push(Screen.Playlists) },
                        onSettings = { push(Screen.Settings) },
                    )
                }
            }
            is Screen.Concert -> ConcertScreen(
                concert = current.detail,
                setlistStyle = s?.setlistStyle ?: SetlistStyle.Cards,
                showMembers = s?.showMembers != false,
                onPlay = { start -> push(Screen.Player(current.detail, start)) },
                onStartOver = {
                    backend?.api?.let { api -> scope.launch { api.clearProgress(current.detail.id) } }
                    push(Screen.Player(current.detail, null))
                },
                onMarkUnwatched = {
                    val top = current
                    scope.launch {
                        call { it.clearProgress(top.detail.id) }
                        // Show the page without the mark, and Home without it in Watched.
                        call { it.concert(top.detail.id) }?.let { fresh -> if (stack.last() == top) stack[stack.lastIndex] = Screen.Concert(fresh) }
                        refreshHome()
                    }
                },
                onToggleList = { inList -> call { it.setInMyList(current.detail.id, inList) } != null },
                onSave = { item, song -> saving = item to song },
                onPlayExtra = { file -> push(Screen.Player(current.detail.copy(playlist = listOf(file), resume = null, extras = emptyList()), extra = true)) },
                // The artist's concerts from the TV's catalog index (Mac or NAS alike); shown when there are others.
                onMoreFrom = artistMatchKey(current.detail.artist)?.let { key ->
                    val ids = searchIndex?.concerts?.values?.filter { artistMatchKey(it.artist) == key }?.map { it.id }.orEmpty()
                    if (ids.size < 2) null else ({
                        scope.launch { call { it.summaries(ids) }?.takeIf { it.isNotEmpty() }?.let { push(Screen.Artist(current.detail, it)) } }
                    })
                },
            )
            is Screen.Artist -> ArtistScreen(
                artist = current.from.artist.orEmpty(),
                logo = current.from.logo,
                backdrop = current.from.backdrop,
                concerts = current.concerts,
                state = current.rails,
                onOpen = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Concert(it)) } } },
                onPlayId = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Player(it, it.resumeAt())) } } },
                onToggleList = { id, inList -> call { it.setInMyList(id, inList) } != null },
            )
            Screen.Search -> {
              // A search counts as "recent" once something is opened or played from it.
              fun searched() { searchState.query.trim().takeIf { it.length >= 2 }?.let { q -> scope.launch { repo.addRecentSearch(q) } } }
              SearchScreen(
                state = searchState,
                recent = s?.recentSearches.orEmpty(),
                onSearch = { q ->
                    // The TV's index first: typos, songs and every field, ranked; the source's own search otherwise.
                    val idx = searchIndex
                    val ids = idx?.searchConcerts(q)
                    val cards = ids?.let { (backend?.api?.summaries(it) as? ApiResult.Ok)?.value }
                    if (!cards.isNullOrEmpty()) CatalogPage(items = cards, total = cards.size, page = 1, pageCount = 1) else call { it.search(q) }
                },
                onOpen = { id -> searched(); scope.launch { call { it.concert(id) }?.let { push(Screen.Concert(it)) } } },
                onPlayId = { id -> searched(); scope.launch { call { it.concert(id) }?.let { push(Screen.Player(it, it.resumeAt())) } } },
                onToggleList = { id, inList -> call { it.setInMyList(id, inList) } != null },
                index = searchIndex,
                onSong = { searched(); push(Screen.Song(it)) },
                onPlaySong = { hit -> searched(); scope.launch { call { it.concert(hit.concertId) }?.let { push(Screen.Player(it, StartAt(hit.fileIndex, hit.start))) } } },
              )
            }
            is Screen.Song -> {
                // Save as smart playlist (spec 012 phase 2): "Every <song>" or "Songs with <guest>".
                val sug = current.song
                val kind = if (sug.kind == app.concertvault.tv.data.search.SuggestionKind.Guest) "guest" else "song"
                val listId = app.concertvault.tv.data.songListId(kind, sug.key)
                val listName = if (kind == "guest") res.getString(R.string.song_list_with, sug.label) else res.getString(R.string.song_list_every, app.concertvault.tv.data.songName(sug.label))
                SongVersionsScreen(
                    song = sug,
                    concerts = searchIndex?.concerts.orEmpty(),
                    onPlay = { hit -> scope.launch { call { it.concert(hit.concertId) }?.let { push(Screen.Player(it, StartAt(hit.fileIndex, hit.start))) } } },
                    onPlayAll = { hits -> push(Screen.Versions(hits, sug.label)) },
                    listSaved = playlists?.any { it.id == listId } == true,
                    onSaveList = {
                        scope.launch {
                            when (call { it.saveSongList(app.concertvault.tv.data.newSongList(kind, sug.key, listName)) }) {
                                true -> { loadPlaylists(); notice = res.getString(R.string.song_list_saved, listName) }
                                false -> notice = res.getString(R.string.song_list_pending, listName)
                                null -> {}
                            }
                        }
                    },
                    onOpenList = { push(Screen.PlaylistPage(listId)) },
                )
            }
            Screen.Stats -> app.concertvault.tv.ui.StatsScreen(
                load = { d -> call { it.stats(d) } },
                onOpenConcert = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Concert(it)) } } },
            )
            Screen.Playlists -> {
                // My list's card (spec 013): its covers are Home's My list row.
                val listShelf = home?.shelves?.firstOrNull { it.id == "my-list" }
                val myListCard = app.concertvault.tv.data.Playlist(id = "my-list", name = stringResource(R.string.nav_my_list), updatedAt = "", items = listShelf?.items.orEmpty().map { app.concertvault.tv.data.PlaylistItem(it.id) }, auto = true)
                PlaylistsScreen(
                playlists = playlists?.filterNot { it.auto },
                collections = if (s?.showCollections == false) emptyList() else playlists.orEmpty().filter { it.auto && !it.isShow && !it.isHomeVideos && it.items.isNotEmpty() },
                homeVideos = playlists.orEmpty().filter { it.isHomeVideos && it.items.isNotEmpty() },
                concerts = playlistConcerts + listShelf?.items.orEmpty().associateBy { it.id },
                myList = myListCard,
                onMyListOpen = { myListState.loadedFor = null; push(Screen.MyList) },
                onOpen = { p -> push(Screen.PlaylistPage(p.id)) },
                onPlay = { p -> playPlaylist(playlistTitle(res, p), p.items, 0, false) },
                onHome = { pop() },
                onConcerts = { stack[stack.lastIndex] = Screen.Concerts },
                onMyList = { myListState.loadedFor = null; stack[stack.lastIndex] = Screen.MyList },
                onSearch = { push(Screen.Search) },
                onSettings = { push(Screen.Settings) },
                )
            }
            Screen.Documentaries -> DocumentariesScreen(
                state = documentariesState,
                shows = playlists?.filter { it.isShow && it.items.isNotEmpty() },
                films = docFilms,
                concerts = playlistConcerts,
                onOpenShow = { p -> push(Screen.PlaylistPage(p.id)) },
                onPlayShow = { p -> playEpisodes(p.items.drop(nextEpisodeIndex(p.items.map { playlistConcerts[it.concertId]?.progress })).map { it.concertId }) },
                onOpenFilm = { c -> scope.launch { call { it.concert(c.id) }?.let { push(Screen.Concert(it)) } } },
                onHome = { pop() },
                onConcerts = { stack[stack.lastIndex] = Screen.Concerts },
                onPlaylists = { refreshPlaylists(); stack[stack.lastIndex] = Screen.Playlists },
                onSearch = { push(Screen.Search) },
                onSettings = { push(Screen.Settings) },
            )
            is Screen.PlaylistPage -> {
                val p = playlists?.firstOrNull { it.id == current.id }
                if (p == null) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(R.string.loading)) }
                } else {
                // Back from the player (or opened): fresh progress for the rows.
                LaunchedEffect(p.id) { refreshEpisodes() }
                PlaylistScreen(
                    playlist = p,
                    concerts = playlistConcerts,
                    focusIndex = current.focus,
                    onRemember = { i -> stack.indexOfLast { it is Screen.PlaylistPage && it.id == p.id }.takeIf { it >= 0 }?.let { stack[it] = Screen.PlaylistPage(p.id, i) } },
                    onPlay = { from, shuffle ->
                        if (p.isShow) playEpisodes(p.items.drop(from).map { it.concertId })
                        else playPlaylist(playlistTitle(res, p), p.items, from, shuffle)
                    },
                    onMove = { from, to -> scope.launch { savePlaylist(p.moved(from, to)) } },
                    onRemove = { item -> scope.launch { savePlaylist(p.without(item)) } },
                    onDelete = {
                        scope.launch {
                            if (p.isSongList) {
                                val kind = p.category.orEmpty()
                                val value = p.id.removePrefix("$kind-").replace('-', ' ')
                                val list = app.concertvault.tv.data.SongList(p.id, kind, value, p.name, p.createdAt, p.updatedAt).deleted()
                                if (call { it.saveSongList(list) } != null) {
                                    playlists = playlists?.filterNot { it.id == p.id }
                                    pop()
                                    loadPlaylists()
                                }
                            } else if (savePlaylist(p.deleted())) pop()
                        }
                    },
                    onSetWatched = { item, watched ->
                        scope.launch {
                            val length = playlistConcerts[item.concertId]?.durationSeconds
                            if (watched) call { it.markWatched(item.concertId, length) } else call { it.clearProgress(item.concertId) }
                            refreshEpisodes()
                        }
                    },
                    // A whole concert from its beginning: its progress is cleared, as Start over on its page.
                    onStartOver = { i ->
                        val item = p.items.getOrNull(i)
                        if (item != null) scope.launch {
                            call { it.clearProgress(item.concertId) }
                            call { it.concert(item.concertId) }?.takeIf { it.available }?.let { d ->
                                val rest = p.items.drop(i + 1).filter { !it.isSong }.map { it.concertId }
                                push(Screen.Player(d, null, next = if (p.items.any { it.isSong }) emptyList() else rest))
                            }
                        }
                    },
                    onSurprise = if (!p.auto || p.isShow) null else ({
                        p.items.randomOrNull()?.let { item -> scope.launch { call { it.concert(item.concertId) }?.let { push(Screen.Player(it, it.resumeAt())) } } }
                    }),
                )
                }
            }
            is Screen.Versions -> {
                val b = backend
                if (b == null || s == null) pop() else VersionsPlayer(
                    api = b.api,
                    hits = current.hits,
                    title = current.title,
                    concerts = searchIndex?.concerts.orEmpty(),
                    audioMode = s.audioMode,
                    audioTrack = s.audioTrack,
                    smb = smbShares,
                    onSession = { session ->
                        sessionStore.add(session)
                        scope.launch { deliverSessions(b.api, sessionStore) }
                    },
                    onBack = { pop() },
                )
            }
            // My list reloads each time it's opened from the top bar or Back lands on it (see pop).
            // Tabs over Home: switching tabs replaces the top screen, so Back always returns Home.
            Screen.Concerts, Screen.MyList -> ConcertsScreen(
                state = if (current == Screen.MyList) myListState else concertsState,
                page = if (current == Screen.MyList) NavPage.MyList else NavPage.Concerts,
                onConcerts = { stack[stack.lastIndex] = Screen.Concerts },
                onMyList = { myListState.loadedFor = null; stack[stack.lastIndex] = Screen.MyList },
                onPlaylists = { refreshPlaylists(); stack[stack.lastIndex] = Screen.Playlists },
                onLoad = { f -> call { it.browse(f) } },
                onOpen = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Concert(it)) } } },
                onPlayId = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Player(it, it.resumeAt())) } } },
                onToggleList = { id, inList -> call { it.setInMyList(id, inList) } != null },
                onHome = { pop() },
                onSearch = { push(Screen.Search) },
                onSettings = { push(Screen.Settings) },
            )
            Screen.Settings -> SettingsScreen(
                macAddress = s?.address.orEmpty(),
                macPaired = s?.isConnected == true,
                shares = s?.shares ?: FileShares(),
                neededShares = (backend?.api as? NasSource)?.neededShares().orEmpty(),
                syncing = syncing,
                audioMode = s?.audioMode ?: AudioMode.Auto,
                onAudioMode = { mode -> scope.launch { repo.setAudioMode(mode) } },
                audioTrack = s?.audioTrack ?: AudioTrackPref.Best,
                onAudioTrack = { pref -> scope.launch { repo.setAudioTrack(pref) } },
                subtitles = s?.subtitles ?: app.concertvault.tv.player.SubtitleSettings(),
                onSubtitles = { next -> scope.launch { repo.setSubtitles(next) } },
                screensaverMinutes = s?.screensaverMinutes ?: 0,
                onScreensaverMinutes = { m -> scope.launch { repo.setScreensaverMinutes(m) } },
                songNameSeconds = s?.songNameSeconds ?: DEFAULT_SONG_NAME_SECONDS,
                onSongNameSeconds = { sec -> scope.launch { repo.setSongNameSeconds(sec) } },
                setlistStyle = s?.setlistStyle ?: SetlistStyle.Cards,
                onSetlistStyle = { st -> scope.launch { repo.setSetlistStyle(st) } },
                showMembers = s?.showMembers != false,
                onShowMembers = { on -> scope.launch { repo.setShowMembers(on) } },
                screensaverBetterSound = s?.screensaverBetterSound == true,
                onScreensaverBetterSound = { on -> scope.launch { repo.setScreensaverBetterSound(on) } },
                screensaverClock = s?.screensaverClock != false,
                onScreensaverClock = { on -> scope.launch { repo.setScreensaverClock(on) } },
                screensaverShade = s?.screensaverShade != false,
                onScreensaverShade = { on -> scope.launch { repo.setScreensaverShade(on) } },
                screensaverAnyBackdrop = s?.screensaverAnyBackdrop == true,
                onScreensaverAnyBackdrop = { on -> scope.launch { repo.setScreensaverAnyBackdrop(on) } },
                startupSound = s?.startupSound != false,
                onStartupSound = { on -> scope.launch { repo.setStartupSound(on) } },
                playNext = s?.playNext != false,
                onPlayNext = { on -> scope.launch { repo.setPlayNext(on) } },
                showCollections = s?.showCollections != false,
                onShowCollections = { on -> scope.launch { repo.setShowCollections(on) } },
                screensaverCount = searchIndex?.let { screensaverPool().size },
                onStartScreensaver = { if (!startScreensaver()) notice = res.getString(R.string.screensaver_none) },
                onAddServer = { push(Screen.Server(null)) },
                onEditServer = { push(Screen.Server(it)) },
                onEditSyncShare = { push(Screen.SyncShare) },
                libraryFolders = s?.library?.folders?.size ?: 0,
                libraryStatus = if (scanState.running) res.getString(R.string.scan_scanning, scanState.found) else null,
                onOpenLibrary = { push(Screen.Library) },
                lookupsOn = s?.library?.lookupsOn == true,
                lookupStatus = if (lookingUp) res.getString(R.string.lookup_running) else null,
                lookupKeysSet = !s?.library?.tmdbKey.isNullOrBlank() || !s?.library?.fanartKey.isNullOrBlank(),
                lookupKeysBuiltIn = app.concertvault.tv.BuildConfig.TMDB_KEY.isNotBlank() || app.concertvault.tv.BuildConfig.FANART_KEY.isNotBlank(),
                update = updateState,
                onCheckUpdate = { scope.launch(Dispatchers.IO) { appUpdates.check() } },
                onInstallUpdate = { release -> scope.launch(Dispatchers.IO) { appUpdates.install(release) } },
                onUpdatePermission = { release ->
                    // Back from Android's screen with the permission on: install now; otherwise open it.
                    if (appUpdates.canInstall()) scope.launch(Dispatchers.IO) { appUpdates.install(release) }
                    else runCatching { context.startActivity(appUpdates.permissionIntent()) }
                },
                onLookups = { on ->
                    scope.launch {
                        repo.setLookupsOn(on)
                        if (on) {
                            // The settings flow catches up a moment later; the switch is read on every request.
                            settings?.let { repo.settings.first { it.library.lookupsOn } }
                            lookUpMissing()
                        }
                    }
                },
                onLookUpAgain = {
                    scope.launch {
                        withContext(Dispatchers.IO) { lookups.forgetAll() }
                        lookUpMissing()
                    }
                },
                onLookupKeys = { push(Screen.LookupKeys) },
                onSyncNow = {
                    val fs = settings?.shares
                    if (fs != null && fs.configured && !syncing) scope.launch {
                        when {
                            onLibrary -> { syncing = true; try { syncConcertioFolder() } finally { syncing = false } }
                            backend?.api is NasSource -> syncShares(fs)
                            else -> openShares(fs)
                        }
                    }
                },
                onPairMac = { root(Screen.Connect()) },
                onUnpair = {
                    scope.launch {
                        repo.forgetToken()
                        if (backend?.api !is NasSource) {
                            backend = null
                            home = null
                            root(Screen.Connect())
                        }
                    }
                },
                onPlaybackTest = { scope.launch { call { it.samples() }?.let { push(Screen.Samples(it.items)) } } },
                onNasTest = { push(Screen.NasTest) },
                onSaveBackup = {
                    val fs = settings?.shares
                    if (fs != null) scope.launch {
                        val ok = catalogFiles(fs)?.write(SettingsBackup.FILE_NAME, backupOf(fs).encode().toByteArray()) == true
                        backupStatus = res.getString(if (ok) R.string.settings_backup_saved else R.string.settings_backup_failed)
                    }
                },
                onRestoreBackup = {
                    val fs = settings?.shares
                    if (fs != null) scope.launch {
                        val backup = readBackup(fs)
                        if (backup != null) push(Screen.Restore(backup)) else backupStatus = res.getString(R.string.settings_backup_none)
                    }
                },
                backupStatus = backupStatus,
            )
            is Screen.Restore -> RestoreScreen(
                backup = current.backup,
                onRestore = {
                    scope.launch {
                        repo.restore(current.backup)
                        backupStatus = null
                        pop()
                    }
                },
                onSkip = { pop() },
            )
            is Screen.Server -> ServerScreen(
                current = s?.shares?.server(current.id),
                onTest = { server -> withContext(Dispatchers.IO) { smbShares.test(server.host, SmbLogin(server.user, server.password)) } },
                discover = { app.concertvault.tv.data.smb.SmbDiscovery(context).find() },
                savedHosts = s?.shares?.servers?.map { it.host }?.toSet() ?: emptySet(),
                onSave = { server ->
                    scope.launch {
                        repo.saveServer(server)
                        smbShares.forget(server.host)
                        // First run (spec 005 US1): a saved server goes straight on to picking a concert
                        // folder; Back from there returns to Welcome with step 1 done.
                        if (stack.getOrNull(stack.lastIndex - 1) == Screen.Welcome) stack[stack.lastIndex] = Screen.LibraryPicker else pop()
                    }
                },
                onRemove = { id ->
                    scope.launch {
                        val before = settings
                        val host = before?.shares?.server(id)?.host
                        val lastServer = before?.shares?.servers?.all { it.id == id } != false
                        // Shares this server served: with the last server, all of them.
                        fun onIt(share: String) = lastServer || before?.shares?.shareHosts?.get(share) == id
                        repo.removeServer(id)
                        host?.let { smbShares.forget(it) }
                        // Its library folders go, with their concerts, art and viewing data (the scan below
                        // removes them first and cleans up what's left behind), and the Concertio folder
                        // when it was on it.
                        val folders = before?.library?.folders.orEmpty()
                        val keep = folders.filterNot { onIt(it.share) }
                        if (keep.size != folders.size) repo.setLibraryFolders(keep)
                        val sync = before?.shares?.syncShare.orEmpty()
                        if (sync.isNotBlank() && onIt(sync.substringBefore('/'))) repo.setSyncShare("")
                        if (lastServer) {
                            snapshots.clear()
                            viewingLog.clear()
                        }
                        pop()
                        if (keep.size != folders.size) scanLibrary(keep)
                    }
                },
            )
            Screen.SyncShare -> FolderPicker(
                servers = s?.shares?.servers.orEmpty(),
                // From the TV's own library it's the Concertio folder (spec 005 FR-005a).
                title = if (onLibrary) res.getString(R.string.library_concertio_folder_pick) else null,
                listShares = { server -> withContext(Dispatchers.IO) { runCatching { smbShares.listShares(server.host) } } },
                listFolders = { server, share, path -> withContext(Dispatchers.IO) { runCatching { smbShares.listFolders(server.host, share, path) } } },
                // The picked folder is the catalog folder, and that server serves its share.
                onPick = { server, folder ->
                    // Never inside a library folder (FR-005a): its files would be scanned as concerts.
                    val key = folder.trim('/').lowercase()
                    val inside = settings?.library?.folders.orEmpty().any { f ->
                        val root = "${f.share}/${f.path}".trim('/').lowercase()
                        key == root || key.startsWith("$root/")
                    }
                    if (inside) {
                        notice = res.getString(R.string.library_concertio_folder_inside)
                        return@FolderPicker
                    }
                    scope.launch {
                        repo.setSyncShare(folder)
                        val hosts = (settings?.shares?.shareHosts.orEmpty()) + (folder.substringBefore('/') to server.id)
                        repo.setShareHosts(hosts)
                        pop()
                        // Settings saved there by this or another TV (spec 007): offer them when they know more servers.
                        val fs = (settings?.shares ?: FileShares()).copy(syncShare = folder, shareHosts = hosts)
                        readBackup(fs)?.let { backup ->
                            if (backup.knowsMore(fs, settings?.library?.folders.orEmpty())) push(Screen.Restore(backup))
                        }
                        if (onLibrary) syncConcertioFolder()
                    }
                },
                onBack = { pop() },
            )
            Screen.Welcome -> WelcomeScreen(
                serverName = s?.shares?.servers?.firstOrNull()?.name,
                onAddServer = { push(Screen.Server(null)) },
                onPickFolders = { push(Screen.LibraryPicker) },
                onUseCatalog = { root(Screen.Settings) },
                onPairMac = { root(Screen.Connect()) },
            )
            Screen.LookupsOffer -> app.concertvault.tv.ui.LookupsOfferScreen(
                onTurnOn = {
                    pop()
                    scope.launch {
                        repo.setLookupsOn(true)
                        androidx.compose.runtime.snapshotFlow { settings?.library?.lookupsOn }.first { it == true }
                        // Runs now for what's scanned so far; the scan's own run follows when it ends.
                        lookUpMissing()
                    }
                },
                onNotNow = { pop() },
            )
            Screen.LookupKeys -> LookupKeysScreen(
                tmdbKey = s?.library?.tmdbKey.orEmpty(),
                fanartKey = s?.library?.fanartKey.orEmpty(),
                onSave = { tmdb, fanart ->
                    val before = s?.library
                    pop()
                    scope.launch {
                        repo.setLookupKeys(tmdb, fanart)
                        val tmdbChanged = tmdb != before?.tmdbKey.orEmpty()
                        val fanartChanged = fanart != before?.fanartKey.orEmpty()
                        if (!tmdbChanged && !fanartChanged) return@launch
                        // The settings state catches up a moment later; lookups read the keys from it.
                        androidx.compose.runtime.snapshotFlow { settings?.library }.first { it?.tmdbKey == tmdb && it.fanartKey == fanart }
                        if (settings?.library?.lookupsOn != true) return@launch
                        // Say at once when TMDb refuses the key (a 32-letter key typed with a remote). An accepted
                        // one just shows "Looking up…" in Settings (the notice line is for problems).
                        if (tmdbChanged && tmdb.isNotEmpty() && withContext(Dispatchers.IO) { lookups.checkTmdbKey(tmdb) } == false) {
                            notice = res.getString(R.string.lookup_key_refused)
                        }
                        // What the new key can find better is asked again, now.
                        withContext(Dispatchers.IO) { lookups.forgetForNewKeys(tmdbChanged, fanartChanged) }
                        lookUpMissing()
                    }
                },
                onCancel = { pop() },
            )
            Screen.Library -> LibraryScreen(
                folders = s?.library?.folders.orEmpty(),
                scan = scanState,
                hasServers = s?.shares?.servers?.isNotEmpty() == true,
                onAddFolder = { push(Screen.LibraryPicker) },
                onAddServer = { push(Screen.Server(null)) },
                counts = libraryCounts,
                onOpen = { folder -> push(Screen.LibraryFolder(folder.id)) },
                onScanNow = { scanLibrary() },
                onSettings = { root(Screen.Settings) },
                concertioFolder = s?.shares?.syncShare.orEmpty(),
                onConcertioFolder = { push(Screen.SyncShare) },
                onDone = {
                    scope.launch {
                        if (backend == null || backend?.api !is NasSource) showLibrary()
                        root(Screen.Home)
                    }
                },
            )
            Screen.LibraryPicker -> FolderPicker(
                servers = s?.shares?.servers.orEmpty(),
                listShares = { server -> withContext(Dispatchers.IO) { runCatching { smbShares.listShares(server.host) } } },
                listFolders = { server, share, path -> withContext(Dispatchers.IO) { runCatching { smbShares.listFolders(server.host, share, path) } } },
                title = stringResource(R.string.library_picker_title),
                useLabel = stringResource(R.string.library_add_this),
                // Next: what the folder holds (concerts, documentaries, home videos).
                onPick = { server, folder -> stack[stack.lastIndex] = Screen.FolderKind(server.id, folder) },
                onBack = { pop() },
            )
            is Screen.FolderKind -> FolderKindScreen(
                path = current.folder,
                kind = app.concertvault.tv.data.LibraryFolderRef.KIND_CONCERTS,
                isNew = true,
                onKind = { kind ->
                    scope.launch {
                        val share = current.folder.substringBefore('/')
                        val path = current.folder.substringAfter('/', "")
                        val ref = app.concertvault.tv.data.LibraryFolderRef(
                            app.concertvault.tv.data.library.ConcertIds.folder(share, path), share, path, java.time.Instant.now().toString(), kind,
                        )
                        val list = settings?.library?.folders.orEmpty().filterNot { it.id == ref.id } + ref
                        repo.setLibraryFolders(list)
                        repo.setShareHosts(settings?.shares?.shareHosts.orEmpty() + (share to current.serverId))
                        // Home at once, filling in while the first scan runs (US1-3/4).
                        refreshShown(list)
                        root(Screen.Home)
                        scanLibrary(list)
                        // The first folder, with lookups off: offer them now, so the scan's end fills the cards.
                        if (list.size == 1 && settings?.library?.lookupsOn != true) push(Screen.LookupsOffer)
                    }
                },
            )
            is Screen.LibraryFolder -> {
                val folder = s?.library?.folders?.firstOrNull { it.id == current.id }
                if (folder == null) {
                    LaunchedEffect(Unit) { pop() }
                } else FolderKindScreen(
                    path = "${folder.share}/${folder.path}".trimEnd('/'),
                    kind = folder.kind,
                    isNew = false,
                    items = libraryCounts[folder.id],
                    onKind = { kind ->
                        if (kind != folder.kind) scope.launch {
                            val list = settings?.library?.folders.orEmpty().map { if (it.id == folder.id) it.copy(kind = kind) else it }
                            repo.setLibraryFolders(list)
                            // The kind decides how the folder is read (home: one item per file): scan it again.
                            scanLibrary(list)
                        }
                    },
                    showEverywhere = folder.showEverywhere,
                    onShowEverywhere = { on ->
                        scope.launch {
                            val list = settings?.library?.folders.orEmpty().map { if (it.id == folder.id) it.copy(showEverywhere = on) else it }
                            repo.setLibraryFolders(list)
                            // Only what's shown changes: rebuild the catalog from the saved list, no scan.
                            showLibrary(list)
                        }
                    },
                    onScan = { scanLibrary(); pop() },
                    onRemove = {
                        scope.launch {
                            val list = settings?.library?.folders.orEmpty().filterNot { it.id == folder.id }
                            repo.setLibraryFolders(list)
                            pop()
                            // Its concerts go at the scan's start (removeFoldersNotIn), also when it was the last one.
                            scanLibrary(list)
                        }
                    },
                )
            }
            Screen.NasTest -> NasTestScreen(server = s?.shares?.servers?.firstOrNull(), last = s?.smbTest.orEmpty(), onPlay = { t, path ->
                smbLogins[t.host] = t.login
                scope.launch { repo.saveSmbTest(t.host, t.login.user, t.login.password, path) }
                push(Screen.Player(t.concert, test = true))
            })
            is Screen.Samples -> SamplesScreen(
                samples = current.items,
                audioMode = s?.audioMode ?: AudioMode.Auto,
                onAudioMode = { mode -> scope.launch { repo.setAudioMode(mode) } },
                onPlay = { push(Screen.Player(it)) },
                onChangeAddress = { root(Screen.Connect()) },
            )
            is Screen.Player -> {
                val b = backend
                if (b == null || s == null) {
                    pop()
                } else key(current.concert.id, current.queue?.index) {
                    // Play next: chosen while this concert plays; a playlist, a show or a single song has its own next.
                    var upNext by remember { mutableStateOf<UpNext?>(null) }
                    val wantsNext = s.playNext && !current.test && !current.extra && current.queue == null && current.next.isEmpty() && current.endAt == null
                    LaunchedEffect(wantsNext) {
                        upNext = if (wantsNext) pickUpNext(b.api, current.concert, home) else null
                    }
                    PlayerScreen(
                        api = b.api,
                        concert = current.concert,
                        audioMode = s.audioMode,
                        startAt = current.startAt,
                        headers = b.api::authFor,
                        smb = smbShares,
                        serverName = { host -> s.shares.servers.firstOrNull { it.host.equals(host, ignoreCase = true) }?.name },
                        // Saved in the background; a failed report is simply replaced by the next one.
                        // A NAS test saves nothing, and its 401 is the NAS login, never this TV's pairing.
                        // An extra never counts as watching the concert itself.
                        // From a playlist it doesn't move the concert's Continue watching position (spec 011).
                        onProgress = { report -> if (!current.test && !current.extra && current.queue == null) scope.launch { b.api.reportProgress(current.concert.id, report) } },
                        onSession = { session ->
                            if (!current.test && !current.extra) {
                                sessionStore.add(session)
                                scope.launch { deliverSessions(b.api, sessionStore) }
                            }
                        },
                        onUnpaired = { if (!current.test && b.api is Api) scope.launch { afterFailure(s.address, ApiResult.Unauthorized) } },
                        audioTrack = s.audioTrack,
                        songNameSeconds = s.songNameSeconds,
                        onPaused = { playerPausedAt = it },
                        wake = playerWake,
                        rememberedAudio = s.audioChoices[current.concert.id],
                        onAudioChoice = { sig -> if (!current.test) scope.launch { repo.setAudioChoice(current.concert.id, sig) } },
                        subtitles = s.subtitles,
                        rememberedSubtitle = if (current.extra) null else s.subtitleChoices[current.concert.id],
                        onSubtitleChoice = { choice -> if (!current.test && !current.extra) scope.launch { repo.setSubtitleChoice(current.concert.id, choice) } },
                        rememberedShape = s.pictureShapes[current.concert.id],
                        onShapeChoice = { shape -> if (!current.test) scope.launch { repo.setPictureShape(current.concert.id, shape) } },
                        onSaveSong = if (current.extra) null else ({ song ->
                            val c = current.concert
                            saving = app.concertvault.tv.data.songItem(c.id, c.playlist, song, app.concertvault.tv.data.songLength(songsOf(c.playlist), song, c.playlist)) to song.title
                        }),
                        onBack = {
                            pop()
                            // Back on the concert's page: reload it once the last report is in, so Resume is current.
                            // Back on Home (played from a card): reload it, so Continue watching shows this concert.
                            val top = stack.last()
                            if (top == Screen.Home) scope.launch {
                                delay(700)
                                refreshHome()
                            }
                            if (top is Screen.Concert) {
                                scope.launch {
                                    delay(700)
                                    call { it.concert(top.detail.id) }?.let { fresh ->
                                        if (stack.last() == top) stack[stack.lastIndex] = Screen.Concert(fresh)
                                    }
                                }
                            }
                            // Back on a show or Documentaries: the episodes' progress, so Play picks the next one.
                            if (top is Screen.PlaylistPage || top == Screen.Documentaries) scope.launch {
                                delay(700)
                                refreshEpisodes()
                            }
                        },
                        // A show's episode ended: the next one starts (spec 013).
                        onEnded = current.queue?.let { q -> { playQueue(q.name, q.items, q.index + 1, replace = true) } }
                            ?: if (current.next.isEmpty()) null else ({ playEpisodes(current.next, replace = true) }),
                        endAt = current.endAt,
                        upNext = upNext,
                        onPlayNext = {
                            val next = upNext
                            scope.launch {
                                val d = next?.let { n -> call { it.concert(n.id) } }
                                if (d != null && d.available && stack.last() === current) stack[stack.lastIndex] = Screen.Player(d, d.resumeAt())
                                else if (stack.last() === current) pop()
                            }
                        },
                        queueLabel = current.queue?.let { q -> res.getString(R.string.playlist_now, q.name, q.index + 1, q.items.size) },
                        // In a playlist, Previous / Next go between its entries.
                        onStepEntry = current.queue?.let { q ->
                            { delta: Int -> if (q.index + delta in q.items.indices) playQueue(q.name, q.items, q.index + delta, replace = true) }
                        },
                    )
                }
            }
        }
    }

    // The sync badge beside the logo: "Syncing…" while it runs, then "Synced" or "Failed" for a few
    // seconds. Only for the shared copy (the Mac's catalog is live).
    val shares = s?.shares
    val onShares = backend?.api is NasSource
    var syncBadge by remember { mutableStateOf<SyncState?>(null) }
    LaunchedEffect(onShares, syncing, shares?.checkedAt, shares?.error, scanState.running) {
        // The TV's own scan (spec 005 US1-4): "Scanning… N found" while it runs.
        if (scanState.running) {
            syncBadge = SyncState.Scanning
            return@LaunchedEffect
        }
        if (syncBadge == SyncState.Scanning) {
            syncBadge = null
            return@LaunchedEffect
        }
        if (!onShares) {
            syncBadge = null
            return@LaunchedEffect
        }
        if (syncing) {
            syncBadge = SyncState.Syncing
            return@LaunchedEffect
        }
        // Only right after a sync this session (not for the stored result at launch).
        if (syncBadge == null) return@LaunchedEffect
        val failed = shares?.error != null
        syncBadge = if (failed) SyncState.Failed else SyncState.Synced
        delay(if (failed) 10_000 else 4_000)
        syncBadge = null
    }

    val b = backend
    // Hold OK on a concert or episode: watched / unwatched without playing.
    val setWatched: suspend (app.concertvault.tv.data.ConcertSummary, Boolean) -> Boolean = { c, watched ->
        val ok = (if (watched) call { it.markWatched(c.id, c.durationSeconds) } else call { it.clearProgress(c.id) }) != null
        if (ok) scope.launch { refreshEpisodes() }
        ok
    }
    CompositionLocalProvider(
        LocalSyncStatus provides syncBadge,
        app.concertvault.tv.ui.LocalSetWatched provides (if (backend != null) setWatched else null),
        app.concertvault.tv.ui.LocalOpenStats provides (if (backend != null) ({ if (stack.lastOrNull() != Screen.Stats) push(Screen.Stats) }) else null),
        app.concertvault.tv.ui.LocalOpenDocumentaries provides (if (backend != null && hasDocumentaries) ({ openDocumentaries() }) else null),
        LocalSyncPercent provides syncProgress?.let { (d, t) -> if (t > 0) (d * 100 / t).toInt() else null },
        app.concertvault.tv.ui.LocalScanFound provides scanState.found,
    ) {
        if (b != null) CompositionLocalProvider(LocalBackend provides b) { content() } else content()
    }

    notice?.let {
        Box(Modifier.fillMaxSize().padding(48.dp), contentAlignment = Alignment.BottomCenter) {
            Text(it, color = Palette.Error)
        }
        LaunchedEffect(it) {
            kotlinx.coroutines.delay(5000)
            notice = null
        }
    }

    if (intro) Intro(ready = current != Screen.Loading, sound = settings?.startupSound, onDone = { intro = false })

    val saver = screensaver
    if (saver != null && b != null) {
        // The screen stays on while it shows, for two hours at most; then the TV may sleep as usual.
        val view = LocalView.current
        DisposableEffect(Unit) {
            view.keepScreenOn = true
            onDispose { view.keepScreenOn = false }
        }
        LaunchedEffect(Unit) {
            delay(2 * 60 * 60 * 1000L)
            view.keepScreenOn = false
        }
        CompositionLocalProvider(LocalBackend provides b) {
            val paused = (current as? Screen.Player)?.concert?.takeIf { overPausedPlayer }
            val hint = paused?.let { c -> stringResource(R.string.screensaver_paused_hint, c.artist ?: c.show.orEmpty(), clock(playerPausedAt ?: 0.0)) }
            Screensaver(saver, saverSteps, clock = s?.screensaverClock != false, shade = s?.screensaverShade != false, hint = hint, onShowing = { onScreen = it })
        }
    }

    // Back walks the history; going back to Home refreshes it (My list may have changed).
    if (stack.size > 1 && current !is Screen.Player) {
        BackHandler {
            pop()
            if (stack.last() == Screen.Home) refreshHome()
        }
    }

    // Back on a root screen would close the app: ask first, so a stray press doesn't quit.
    var confirmExit by remember { mutableStateOf(false) }
    if (stack.size == 1 && current !is Screen.Player) BackHandler {
        // Down the Home rails, Back first goes up to the top; from the top it asks to exit.
        if (current == Screen.Home && homeState.row >= 0 && homeState.hasTop) homeState.toTop++ else confirmExit = true
    }
    if (confirmExit) {
        // The whole task goes: a launcher once stacked a second copy of the app under this one, and Exit
        // only uncovered it (0.16.3; the manifest now keeps one copy, singleTask).
        ExitDialog(onStay = { confirmExit = false }, onExit = { (context as? Activity)?.finishAndRemoveTask() })
    }
    saving?.let { (item, song) ->
        SavePlaylistDialog(
            item = item,
            song = song,
            playlists = playlists.orEmpty().filterNot { it.auto },
            onSave = ::savePlaylist,
            onDismiss = { saving = null },
        )
    }
}

/** A playlist's name for the player. */
@Suppress("UNUSED_PARAMETER")
fun playlistTitle(res: android.content.res.Resources, p: app.concertvault.tv.data.Playlist): String = p.name

/** Hands undelivered viewings to the Mac (spec 007); the rest wait for the next try. */
suspend fun deliverSessions(source: CatalogSource, store: SessionStore) {
    val pending = store.pending()
    if (pending.isEmpty()) return
    for (batch in pending.chunked(50)) {
        val r = source.deliverSessions(batch)
        if (r is ApiResult.Ok) store.markDelivered(r.value) else return
    }
}

/**
 * Play next: the concert to start when [current] ends (PlayNext.pick), as its card shows it; null when
 * nothing fits. Watched and unavailable concerts are skipped, as far as the summaries tell.
 */
private suspend fun pickUpNext(api: CatalogSource, current: ConcertDetail, home: Home?): UpNext? {
    val index = (api.catalogIndex() as? ApiResult.Ok)?.value.orEmpty()
    val shelves = home?.shelves?.flatMap { it.items }.orEmpty().distinctBy { it.id }
    val key = PlayNext.key(current.artist)
    val same = index.filter { key != null && PlayNext.key(it.artist) == key && it.id != current.id && it.home == current.home }.map { it.id }
    // The same artist's concerts and a sample of the rest, for the last resort.
    val sample = index.asSequence().filter { it.home == current.home }.map { it.id }.filter { it != current.id && it !in same }.shuffled().take(40).toList()
    val known = ((api.summaries(same + sample) as? ApiResult.Ok)?.value.orEmpty() + shelves).associateBy { it.id }
    // Spec 018: a home video leads to another home video, a concert never to one.
    val homeIds = index.filter { it.home }.map { it.id }.toSet()
    fun skip(id: String) = (id in homeIds) != current.home || (known[id]?.let { it.progress?.watched == true || !it.available } ?: false)
    // Without summaries the last resort can't tell watched ones apart: only the sampled, known ones.
    val pool = index.filter { it.id in same || known.containsKey(it.id) }
    val id = PlayNext.pick(current.id, key, current.date, pool, shelves, ::skip) ?: return null
    return (known[id] ?: (api.summaries(listOf(id)) as? ApiResult.Ok)?.value?.firstOrNull())?.toUpNext()
}
