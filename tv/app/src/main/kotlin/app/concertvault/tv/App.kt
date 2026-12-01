package app.concertvault.tv

import android.content.res.Resources
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.tv.material3.Text
import app.concertvault.tv.data.API_VERSION
import app.concertvault.tv.data.Api
import app.concertvault.tv.data.ApiResult
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.SettingsRepository
import app.concertvault.tv.data.TvSettings
import app.concertvault.tv.data.apiBase
import app.concertvault.tv.player.PlayerScreen
import app.concertvault.tv.ui.ConnectScreen
import app.concertvault.tv.ui.SamplesScreen
import kotlinx.coroutines.launch

private sealed interface Screen {
    data object Loading : Screen
    data object Connect : Screen
    data object Samples : Screen
    data class Player(val concert: ConcertDetail) : Screen
}

/** Turns a failed call into the message shown on the Connect screen. */
private fun message(res: Resources, address: String, result: ApiResult<*>): String? = when (result) {
    is ApiResult.Ok -> null
    ApiResult.Unreachable -> res.getString(R.string.error_unreachable, address)
    ApiResult.NotConcertVault -> res.getString(R.string.error_not_concert_vault)
    is ApiResult.VersionMismatch -> res.getString(R.string.error_version, API_VERSION, result.server)
    ApiResult.Unauthorized -> res.getString(R.string.error_unauthorized)
    is ApiResult.Failed -> res.getString(R.string.error_generic, result.reason)
}

@Composable
fun App(repo: SettingsRepository) {
    val res = LocalResources.current
    val scope = rememberCoroutineScope()
    val settings by repo.settings.collectAsState(initial = null)
    var screen by remember { mutableStateOf<Screen>(Screen.Loading) }
    var api by remember { mutableStateOf<Api?>(null) }
    var samples by remember { mutableStateOf<List<ConcertDetail>>(emptyList()) }

    /** Connects and loads the sample list; returns an error message or null. */
    suspend fun connect(address: String, token: String): String? {
        val base = apiBase(address) ?: return res.getString(R.string.error_not_concert_vault)
        val candidate = Api(base, token)
        val info = candidate.checkInfo()
        if (info !is ApiResult.Ok) return message(res, address, info)
        val loaded = candidate.samples()
        if (loaded !is ApiResult.Ok) return message(res, address, loaded)
        repo.saveConnection(address, token)
        api = candidate
        samples = loaded.value.items
        screen = Screen.Samples
        return null
    }

    // First launch: reconnect with what was saved, or ask.
    LaunchedEffect(settings == null) {
        val s: TvSettings = settings ?: return@LaunchedEffect
        if (screen != Screen.Loading) return@LaunchedEffect
        screen = if (s.isConnected && connect(s.address, s.token) == null) Screen.Samples else Screen.Connect
    }

    val s = settings
    when (val current = screen) {
        Screen.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(stringResource(R.string.loading)) }
        Screen.Connect -> ConnectScreen(initialAddress = s?.address ?: "", onConnect = ::connect)
        Screen.Samples -> SamplesScreen(
            samples = samples,
            audioMode = s?.audioMode ?: AudioMode.Auto,
            onAudioMode = { mode -> scope.launch { repo.setAudioMode(mode) } },
            onPlay = { screen = Screen.Player(it) },
            onChangeAddress = { screen = Screen.Connect },
        )
        is Screen.Player -> {
            val a = api
            if (a == null || s == null) {
                screen = Screen.Connect
            } else {
                PlayerScreen(api = a, concert = current.concert, audioMode = s.audioMode, onBack = { screen = Screen.Samples })
            }
        }
    }

    if (screen == Screen.Connect && api != null) BackHandler { screen = Screen.Samples }
}
