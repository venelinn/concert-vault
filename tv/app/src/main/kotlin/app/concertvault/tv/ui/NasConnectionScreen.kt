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
import app.concertvault.tv.data.NasConnection
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.launch

/**
 * Add or edit the NAS connection (spec 003 FR-010, FR-015). Saved on the TV only; "Save and test"
 * stores it, then makes one check request (never retried, so DSM can't lock the account).
 */
@Composable
fun NasConnectionScreen(
    current: NasConnection?,
    onSave: suspend (NasConnection) -> NasCheck,
    onRemove: () -> Unit,
    onDone: (NasConnection) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var address by remember { mutableStateOf(current?.address ?: "10.0.1.12") }
    var user by remember { mutableStateOf(current?.user ?: "concertvault-tv") }
    var password by remember { mutableStateOf(current?.password ?: "") }
    var folder by remember { mutableStateOf(current?.syncFolder ?: "ConcertVaultTV") }
    var checking by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<NasCheck?>(null) }
    // Start on the password when the rest is filled in (a new NAS), else on the address.
    val firstField = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { firstField.requestFocus() } }
    val passwordFirst = current == null

    fun save() {
        if (checking) return
        checking = true
        result = null
        scope.launch {
            val nas = NasConnection(address.trim(), user.trim(), password, folder.trim().trim('/'))
            val check = onSave(nas)
            checking = false
            result = check
            if (check == NasCheck.Ok) onDone(nas)
        }
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 64.dp, vertical = 48.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(stringResource(if (current == null) R.string.settings_add_nas else R.string.nas_edit_title), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.nas_edit_hint), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.width(720.dp))
        TvTextField(stringResource(R.string.nas_test_address), address, { address = it; result = null }, placeholder = "10.0.1.12", modifier = if (passwordFirst) Modifier else Modifier.focusRequester(firstField))
        TvTextField(stringResource(R.string.nas_test_user), user, { user = it; result = null })
        TvTextField(stringResource(R.string.nas_test_password), password, { password = it; result = null }, secret = true, modifier = if (passwordFirst) Modifier.focusRequester(firstField) else Modifier)
        TvTextField(stringResource(R.string.nas_sync_folder), folder, { folder = it; result = null }, placeholder = "ConcertVaultTV")
        result?.takeIf { it != NasCheck.Ok }?.let {
            Text(stringResource(nasCheckMessage(it)), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            PillButton(
                stringResource(if (checking) R.string.nas_checking else R.string.nas_save_test),
                onClick = ::save,
                primary = true,
                enabled = !checking && address.isNotBlank() && user.isNotBlank() && password.isNotEmpty() && folder.isNotBlank(),
            )
            if (current != null) PillButton(stringResource(R.string.nas_remove), onClick = onRemove)
        }
    }
}
