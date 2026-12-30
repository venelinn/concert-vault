package app.concertvault.tv.ui

import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.SmbServer
import app.concertvault.tv.ui.theme.Palette

/** Where the picker is: a server, then a share, then folders inside it. */
private data class Place(val server: SmbServer? = null, val share: String? = null, val path: List<String> = emptyList())

/**
 * Pick a folder on the file servers (spec 003, Catalog folder): servers → their shares → folders.
 * "Use this folder" picks the current share or folder; Back goes up a level (or leaves at the top).
 * [listShares] / [listFolders] run on the server (one login per server, never retried).
 */
@Composable
fun FolderPicker(
    servers: List<SmbServer>,
    listShares: suspend (SmbServer) -> Result<List<String>>,
    listFolders: suspend (SmbServer, share: String, path: String) -> Result<List<String>>,
    onPick: (server: SmbServer, folder: String) -> Unit,
    onBack: () -> Unit,
    /** Heading and pick button; the catalog folder's by default (spec 005 reuses it for library folders). */
    title: String? = null,
    useLabel: String? = null,
) {
    var place by remember { mutableStateOf(Place()) }
    var entries by remember { mutableStateOf<List<String>?>(null) }
    var error by remember { mutableStateOf(false) }
    val first = remember { FocusRequester() }

    LaunchedEffect(place) {
        entries = null
        error = false
        val server = place.server
        val result = when {
            server == null -> Result.success(servers.map { it.name })
            place.share == null -> listShares(server)
            else -> listFolders(server, place.share!!, place.path.joinToString("/"))
        }
        entries = result.getOrNull() ?: emptyList()
        error = result.isFailure
    }
    // Focus the first row once it's on screen (or "Use this folder" when the level is empty).
    val use = remember { FocusRequester() }
    LaunchedEffect(entries) {
        if (entries == null) return@LaunchedEffect
        withFrameNanos { }
        runCatching { if (entries!!.isNotEmpty()) first.requestFocus() else use.requestFocus() }
    }

    fun up() {
        place = when {
            place.path.isNotEmpty() -> place.copy(path = place.path.dropLast(1))
            place.share != null -> place.copy(share = null)
            place.server != null -> Place()
            else -> return onBack()
        }
    }

    val where = listOfNotNull(place.server?.name, place.share, *place.path.toTypedArray()).joinToString(" / ")
    Column(
        Modifier.fillMaxSize().padding(horizontal = 64.dp, vertical = 40.dp)
            .onPreviewKeyEvent { e ->
                if (e.key == Key.Back && e.type == KeyEventType.KeyUp) { up(); true } else e.key == Key.Back
            },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title ?: stringResource(R.string.picker_title), style = MaterialTheme.typography.headlineSmall)
        Text(where.ifBlank { stringResource(R.string.picker_choose_server) }, style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted)
        if (place.share != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PillButton(
                    useLabel ?: stringResource(R.string.picker_use),
                    onClick = { onPick(place.server!!, (listOf(place.share!!) + place.path).joinToString("/")) },
                    primary = true,
                    modifier = Modifier.focusRequester(use),
                )
            }
        }
        when {
            entries == null -> Text(stringResource(R.string.loading), color = Palette.TextMuted)
            // A server that logs in but won't list its shares isn't a login problem: the hint below says what to do.
            error && place.server != null && place.share == null -> {}
            error -> Text(stringResource(R.string.picker_error), color = Palette.Error)
            entries!!.isEmpty() -> Text(stringResource(R.string.picker_empty), color = Palette.TextMuted)
        }
        // Some servers (a Mac with a Sharing Only user) won't list their shares: type the share's name.
        if (error && place.server != null && place.share == null) {
            var typed by remember { mutableStateOf("") }
            val scope = androidx.compose.runtime.rememberCoroutineScope()
            // A Mac names its shares with a curly apostrophe ("Venelin’s Public Folder"): a typed ' also
            // finds it, so the name can be typed on any keyboard.
            fun open() {
                val name = typed.trim().trim('/').takeIf { it.isNotEmpty() } ?: return
                val server = place.server ?: return
                scope.launch {
                    val candidates = listOf(name, name.replace('\'', '’')).distinct()
                    val found = candidates.firstOrNull { listFolders(server, it, "").isSuccess } ?: name
                    place = place.copy(share = found)
                }
            }
            Text(stringResource(R.string.picker_type_share_hint), color = Palette.TextMuted, modifier = Modifier.width(760.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Bottom) {
                TvTextField(
                    stringResource(R.string.picker_share_name),
                    typed,
                    { typed = it },
                    placeholder = stringResource(R.string.picker_share_example),
                    width = 420.dp,
                    onDone = { open() },
                )
                PillButton(
                    stringResource(R.string.picker_open_share),
                    onClick = { open() },
                    enabled = typed.isNotBlank(),
                )
            }
        }
        LazyColumn(Modifier.width(760.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            items(entries.orEmpty(), key = { it }) { name ->
                val isFirst = name == entries?.firstOrNull()
                Surface(
                    onClick = {
                        place = when {
                            place.server == null -> Place(server = servers.first { it.name == name })
                            place.share == null -> place.copy(share = name)
                            else -> place.copy(path = place.path + name)
                        }
                    },
                    modifier = Modifier.fillMaxWidth().then(if (isFirst) Modifier.focusRequester(first) else Modifier),
                    shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(10.dp)),
                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
                    colors = ClickableSurfaceDefaults.colors(
                        containerColor = Color.Transparent,
                        focusedContainerColor = Palette.Text.copy(alpha = 0.1f),
                        contentColor = Palette.Text,
                        focusedContentColor = Palette.Text,
                    ),
                ) {
                    Row(Modifier.padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        Icon(if (place.server == null) Icons.Nas else Icons.Folder, contentDescription = null, modifier = androidx.compose.ui.Modifier.padding(0.dp))
                        Text(name, style = MaterialTheme.typography.titleSmall)
                    }
                }
            }
        }
    }
}
