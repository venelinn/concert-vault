package app.concertvault.tv

import app.concertvault.tv.data.nas.ViewingLog
import app.concertvault.tv.data.nas.SyncResult
import app.concertvault.tv.data.nas.SnapshotStore
import app.concertvault.tv.data.nas.NasSource
import app.concertvault.tv.data.NasConnection
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.CatalogSource
import java.io.File
import app.concertvault.tv.data.smb.SmbLogin
import app.concertvault.tv.data.smb.SmbShares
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
import app.concertvault.tv.data.AudioMode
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
import app.concertvault.tv.ui.ConcertsScreen
import app.concertvault.tv.ui.ConcertsState
import app.concertvault.tv.ui.ConnectScreen
import app.concertvault.tv.ui.HomeScreen
import app.concertvault.tv.ui.HomeState
import app.concertvault.tv.ui.LocalBackend
import app.concertvault.tv.ui.OfflineScreen
import app.concertvault.tv.data.nas.NasClient
import app.concertvault.tv.ui.NasConnectionScreen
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

private sealed interface Screen {
    data object Loading : Screen
    data class Connect(val error: String? = null) : Screen
    data class Offline(val address: String) : Screen
    data object Home : Screen
    data class Concert(val detail: ConcertDetail) : Screen
    data object Search : Screen
    data object Concerts : Screen
    data object Settings : Screen
    data class Samples(val items: List<ConcertDetail>) : Screen
    /** [test]: a spec 003 SMB test: the file is on a share, no progress saved anywhere. */
    data class Player(val concert: ConcertDetail, val startAt: StartAt? = null, val test: Boolean = false) : Screen
    data object NasTest : Screen
    data object NasConnection : Screen
    /** The first download of the NAS copy. */
    data object Syncing : Screen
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
fun App(repo: SettingsRepository) {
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
    val concertsState = remember { ConcertsState() }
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
        val api = Api(base, token)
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

    // ---- NAS route (spec 003): the TV's copy of the NAS snapshot; media straight from the NAS.
    val nasDir = remember { File(context.filesDir, "nas") }
    val snapshots = remember { SnapshotStore(nasDir) }
    val viewingLog = remember { ViewingLog(File(context.filesDir, "nas-viewing.json")) }
    // SMB logins by server (spec 003): the saved NAS, plus any typed in the SMB test.
    val smbLogins = remember { mutableMapOf<String, SmbLogin>() }
    val smbShares = remember {
        SmbShares { host -> smbLogins[host] ?: settings?.nas?.takeIf { it.address.substringBefore(':') == host }?.let { SmbLogin(it.user, it.password) } }
    }
    val shelfTitles = NasSource.ShelfTitles(stringResource(R.string.shelf_continue_watching), stringResource(R.string.shelf_my_list))

    /** Shows the copy we have as the catalog; false if there's none yet. */
    suspend fun showNas(nas: NasConnection): Boolean {
        val catalog = snapshots.catalog() ?: return false
        // The paired Mac too, for concerts on drives attached to it (they play when the Mac is on).
        val mac = settings?.takeIf { it.isConnected }?.let { m -> apiBase(m.address)?.let { Api(it, m.token) } }
        val source = NasSource(catalog, snapshots, NasClient(nas), viewingLog, shelfTitles, mac)
        backend = Backend(source, imageLoaderFor(context, source))
        (source.home() as? ApiResult.Ok)?.let { home = it.value }
        return true
    }

    /** Syncs with the NAS; a new copy replaces the catalog in place (the current screen stays). */
    suspend fun syncNas(nas: NasConnection): SyncResult {
        val result = snapshots.sync(NasClient(nas))
        repo.setNasCheck(if (result is SyncResult.Failed) result.check else NasCheck.Ok)
        snapshots.manifest()?.merged?.get(viewingLog.deviceId)?.let { viewingLog.dropThrough(it) }
        if (result == SyncResult.Updated) showNas(nas)
        return result
    }

    /** Opens the NAS route: the local copy at once (then a sync), or a first sync. False if neither works. */
    suspend fun openNas(nas: NasConnection): Boolean {
        if (showNas(nas)) {
            root(Screen.Home)
            scope.launch { syncNas(nas) }
            return true
        }
        root(Screen.Syncing)
        val result = syncNas(nas)
        if (result is SyncResult.Failed || !showNas(nas)) return false
        root(Screen.Home)
        return true
    }

    // First launch: the NAS copy when a NAS is set up (spec 003), else the saved Mac pairing, else pair.
    LaunchedEffect(settings == null) {
        val s: TvSettings = settings ?: return@LaunchedEffect
        if (stack.lastOrNull() != Screen.Loading) return@LaunchedEffect
        val nas = s.nas
        if (nas != null && openNas(nas)) return@LaunchedEffect
        if (!s.isConnected) {
            root(Screen.Connect())
            return@LaunchedEffect
        }
        val result = open(s.address, s.token)
        if (result !is ApiResult.Ok) afterFailure(s.address, result)
    }

    // While the NAS copy is in use: check the NAS every 15 minutes (spec 003 FR-011).
    val usingNas = backend?.api is NasSource
    LaunchedEffect(usingNas, settings?.nas) {
        val nas = settings?.nas ?: return@LaunchedEffect
        while (usingNas) {
            delay(15 * 60 * 1000L)
            syncNas(nas)
        }
    }

    val s = settings
    val current = stack.last()
    val content: @Composable () -> Unit = {
        when (current) {
            Screen.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(R.string.loading)) }
            Screen.Syncing -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(R.string.nas_syncing)) }
            is Screen.Connect -> key(current) {
                ConnectScreen(initialAddress = s?.address ?: "", initialError = current.error, onConnect = ::pairAndOpen)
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
                if (h == null || h.shelves.isEmpty() && h.featured == null) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(R.string.home_empty)) }
                } else {
                    HomeScreen(
                        home = h,
                        state = homeState,
                        onOpen = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Concert(it)) } } },
                        onPlay = { push(Screen.Player(it, it.resumeAt())) },
                        onPlayId = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Player(it, it.resumeAt())) } } },
                        onToggleList = { id, inList -> call { it.setInMyList(id, inList) } != null },
                        onSearch = { push(Screen.Search) },
                        onConcerts = { push(Screen.Concerts) },
                        onSettings = { push(Screen.Settings) },
                    )
                }
            }
            is Screen.Concert -> ConcertScreen(
                concert = current.detail,
                onPlay = { start -> push(Screen.Player(current.detail, start)) },
                onStartOver = {
                    backend?.api?.let { api -> scope.launch { api.clearProgress(current.detail.id) } }
                    push(Screen.Player(current.detail, null))
                },
                onToggleList = { inList -> call { it.setInMyList(current.detail.id, inList) } != null },
            )
            Screen.Search -> SearchScreen(
                state = searchState,
                onSearch = { q -> call { it.search(q) } },
                onOpen = { id -> scope.launch { call { it.concert(id) }?.let { push(Screen.Concert(it)) } } },
            )
            Screen.Concerts -> ConcertsScreen(
                state = concertsState,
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
                nas = s?.nas,
                audioMode = s?.audioMode ?: AudioMode.Auto,
                onAudioMode = { mode -> scope.launch { repo.setAudioMode(mode) } },
                onEditNas = { push(Screen.NasConnection) },
                onPairMac = { root(Screen.Connect()) },
                onUnpair = {
                    scope.launch {
                        repo.forgetToken()
                        backend = null
                        home = null
                        root(Screen.Connect())
                    }
                },
                onPlaybackTest = { scope.launch { call { it.samples() }?.let { push(Screen.Samples(it.items)) } } },
                onNasTest = { push(Screen.NasTest) },
            )
            Screen.NasConnection -> NasConnectionScreen(
                current = s?.nas,
                onSave = { nas ->
                    repo.saveNas(nas)
                    NasClient(nas).check().also { repo.setNasCheck(it) }
                },
                onRemove = {
                    scope.launch {
                        repo.forgetNas()
                        snapshots.clear()
                        viewingLog.clear()
                        val mac = settings
                        if (mac != null && mac.isConnected) open(mac.address, mac.token) else root(Screen.Connect())
                    }
                },
                // Saved and reachable: use the NAS copy from now on.
                onDone = { nas -> scope.launch { if (!openNas(nas)) pop() } },
            )
            Screen.NasTest -> NasTestScreen(nas = s?.nas, last = s?.smbTest.orEmpty(), onPlay = { t, path ->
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
                } else {
                    PlayerScreen(
                        api = b.api,
                        concert = current.concert,
                        audioMode = s.audioMode,
                        startAt = current.startAt,
                        headers = b.api::authFor,
                        smb = smbShares,
                        // Saved in the background; a failed report is simply replaced by the next one.
                        // A NAS test saves nothing, and its 401 is the NAS login, never this TV's pairing.
                        onProgress = { report -> if (!current.test) scope.launch { b.api.reportProgress(current.concert.id, report) } },
                        onUnpaired = { if (!current.test && b.api is Api) scope.launch { afterFailure(s.address, ApiResult.Unauthorized) } },
                        onBack = {
                            pop()
                            // Back on the concert's page: reload it once the last report is in, so Resume is current.
                            val top = stack.last()
                            if (top is Screen.Concert) {
                                scope.launch {
                                    delay(700)
                                    call { it.concert(top.detail.id) }?.let { fresh ->
                                        if (stack.last() == top) stack[stack.lastIndex] = Screen.Concert(fresh)
                                    }
                                }
                            }
                        },
                    )
                }
            }
        }
    }

    val b = backend
    if (b != null) CompositionLocalProvider(LocalBackend provides b) { content() } else content()

    notice?.let {
        Box(Modifier.fillMaxSize().padding(48.dp), contentAlignment = Alignment.BottomCenter) {
            Text(it, color = Palette.Error)
        }
        LaunchedEffect(it) {
            kotlinx.coroutines.delay(5000)
            notice = null
        }
    }

    if (intro) Intro(ready = current != Screen.Loading, onDone = { intro = false })

    // Back walks the history; going back to Home refreshes it (My list may have changed).
    if (stack.size > 1 && current !is Screen.Player) {
        BackHandler {
            pop()
            if (stack.last() == Screen.Home) refreshHome()
        }
    }
}
