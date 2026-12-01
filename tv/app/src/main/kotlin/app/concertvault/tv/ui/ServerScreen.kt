package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import app.concertvault.tv.ui.theme.Palette
import java.util.UUID
import kotlinx.coroutines.launch

/**
 * Add or edit a file server (spec 003 FR-015): name, address, the TV's user and password on it. "Test"
 * makes one login (never retried, so DSM can't lock the account); Save keeps it on this TV only.
 */
@Composable
fun ServerScreen(
    current: SmbServer?,
    onTest: suspend (SmbServer) -> NasCheck,
    onSave: (SmbServer) -> Unit,
    onRemove: (id: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(current?.name ?: "NAS") }
    var host by remember { mutableStateOf(current?.host ?: "") }
    var user by remember { mutableStateOf(current?.user ?: "") }
    var password by remember { mutableStateOf(current?.password ?: "") }
    var testing by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<NasCheck?>(null) }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }

    fun server() = SmbServer(current?.id ?: UUID.randomUUID().toString(), name.trim().ifBlank { host.trim() }, host.trim(), user.trim(), password)
    val complete = host.isNotBlank() && user.isNotBlank() && password.isNotEmpty()

    Column(Modifier.fillMaxSize().padding(horizontal = 64.dp, vertical = 40.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(stringResource(if (current == null) R.string.settings_add_server else R.string.server_edit_title), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.server_hint), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.width(720.dp))
        TvTextField(stringResource(R.string.server_name), name, { name = it }, modifier = Modifier.focusRequester(first))
        TvTextField(stringResource(R.string.smb_test_server), host, { host = it; result = null }, placeholder = "10.0.1.12")
        TvTextField(stringResource(R.string.nas_test_user), user, { user = it; result = null })
        TvTextField(stringResource(R.string.nas_test_password), password, { password = it; result = null }, secret = true)
        result?.let {
            Text(stringResource(nasCheckMessage(it)), style = MaterialTheme.typography.bodyMedium, color = if (it == NasCheck.Ok) Palette.Text else Palette.Error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            PillButton(
                stringResource(if (testing) R.string.nas_checking else R.string.server_test),
                onClick = {
                    testing = true
                    scope.launch {
                        result = onTest(server())
                        testing = false
                    }
                },
                enabled = complete && !testing,
            )
            PillButton(stringResource(R.string.server_save), onClick = { onSave(server()) }, primary = true, enabled = complete)
            if (current != null) PillButton(stringResource(R.string.nas_remove), onClick = { onRemove(current.id) })
        }
    }
}

/** The shared folder holding the catalog the Mac publishes (spec 003). */
@Composable
fun SyncShareScreen(current: String, onSave: (String) -> Unit) {
    var share by remember { mutableStateOf(current.ifBlank { "ConcertVaultTV" }) }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(Modifier.fillMaxSize().padding(horizontal = 64.dp, vertical = 48.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(stringResource(R.string.settings_catalog_folder), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.sync_share_hint), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.width(720.dp))
        TvTextField(stringResource(R.string.nas_sync_folder), share, { share = it }, placeholder = "ConcertVaultTV", modifier = Modifier.focusRequester(first))
        PillButton(stringResource(R.string.server_save), onClick = { onSave(share) }, primary = true, enabled = share.isNotBlank())
    }
}
