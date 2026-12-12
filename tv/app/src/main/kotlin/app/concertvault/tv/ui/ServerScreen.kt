package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.SmbServer
import app.concertvault.tv.data.smb.FoundServer
import app.concertvault.tv.data.smb.SmbDiscovery
import kotlinx.coroutines.flow.Flow
import app.concertvault.tv.ui.theme.Palette
import java.util.UUID
import kotlinx.coroutines.launch

/**
 * Add or edit a file server (spec 003 FR-015): name, address, the TV's user and password on it. "Test"
 * makes one login (never retried, so DSM can't lock the account); Save keeps it on this TV only.
 * When adding, servers found on the network ([discover]: any NAS, Mac or PC sharing files) are listed
 * first; picking one fills its name and address. Finding them never logs in.
 */
@Composable
fun ServerScreen(
    current: SmbServer?,
    onTest: suspend (SmbServer) -> NasCheck,
    onSave: (SmbServer) -> Unit,
    onRemove: (id: String) -> Unit,
    discover: (() -> Flow<FoundServer>)? = null,
    savedHosts: Set<String> = emptySet(),
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(current?.name ?: "NAS") }
    var host by remember { mutableStateOf(current?.host ?: "") }
    var user by remember { mutableStateOf(current?.user ?: "") }
    var password by remember { mutableStateOf(current?.password ?: "") }
    var testing by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<NasCheck?>(null) }
    // Why Test can't run yet (a field is empty): said instead of a silent, disabled button.
    var missing by remember { mutableStateOf<Int?>(null) }
    val first = remember { FocusRequester() }
    val userField = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    // Servers on the network (adding only): searching, then the list; stops when the screen closes.
    var found by remember { mutableStateOf(emptyList<FoundServer>()) }
    var searching by remember { mutableStateOf(discover != null && current == null) }
    if (discover != null && current == null) {
        LaunchedEffect(Unit) {
            kotlinx.coroutines.withTimeoutOrNull(20_000) {
                discover().collect { found = SmbDiscovery.merge(found, it) }
            }
            searching = false
        }
    }

    fun server() = SmbServer(current?.id ?: UUID.randomUUID().toString(), name.trim().ifBlank { host.trim() }, host.trim(), user.trim(), password)
    val complete = host.isNotBlank() && user.isNotBlank() && password.isNotEmpty()

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 64.dp, vertical = 40.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(stringResource(if (current == null) R.string.settings_add_server else R.string.server_edit_title), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.server_hint), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.width(720.dp))
        if (discover != null && current == null) {
            Text(
                when {
                    found.isNotEmpty() -> stringResource(R.string.server_found_title)
                    searching -> stringResource(R.string.server_searching)
                    else -> stringResource(R.string.server_none_found)
                },
                style = MaterialTheme.typography.labelLarge,
                color = Palette.TextMuted,
            )
            if (found.isNotEmpty()) {
                FlowRow(Modifier.width(1000.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    for (server in found) {
                        val saved = server.host in savedHosts
                        val label = server.name?.let { "$it · ${server.host}" } ?: server.host
                        PillButton(
                            if (saved) stringResource(R.string.server_found_saved, label) else label,
                            onClick = {
                                name = server.name ?: server.host
                                host = server.host
                                result = null
                                missing = null
                                runCatching { userField.requestFocus() }
                            },
                            icon = Icons.Nas,
                            primary = server.host == host.trim(),
                        )
                    }
                }
            }
        }
        TvTextField(stringResource(R.string.server_name), name, { name = it }, modifier = Modifier.focusRequester(first))
        TvTextField(stringResource(R.string.smb_test_server), host, { host = it; result = null; missing = null }, placeholder = stringResource(R.string.server_address_hint))
        TvTextField(stringResource(R.string.nas_test_user), user, { user = it; result = null; missing = null }, modifier = Modifier.focusRequester(userField))
        TvTextField(stringResource(R.string.nas_test_password), password, { password = it; result = null; missing = null }, secret = true)
        when {
            testing -> Text(stringResource(R.string.server_testing, host.trim()), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
            missing != null -> Text(stringResource(missing!!), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
            result != null -> Text(
                stringResource(if (result == NasCheck.Ok) R.string.server_test_ok else nasCheckMessage(result!!)),
                style = MaterialTheme.typography.bodyMedium,
                color = if (result == NasCheck.Ok) Palette.Text else Palette.Error,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            PillButton(
                stringResource(if (testing) R.string.nas_checking else R.string.server_test),
                onClick = {
                    missing = when {
                        host.isBlank() -> R.string.server_missing_address
                        user.isBlank() -> R.string.server_missing_user
                        password.isEmpty() -> R.string.server_missing_password
                        else -> null
                    }
                    if (missing == null && !testing) {
                        result = null
                        testing = true
                        scope.launch {
                            result = onTest(server())
                            testing = false
                        }
                    }
                },
                enabled = !testing,
            )
            PillButton(stringResource(R.string.server_save), onClick = { onSave(server()) }, primary = true, enabled = complete)
            if (current != null) PillButton(stringResource(R.string.nas_remove), onClick = { onRemove(current.id) })
        }
    }
}
