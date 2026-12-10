package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.launch

/**
 * Pairing (research T2): the Mac's address + the 6-digit code from Settings → TV. [onConnect]
 * returns an error message or null. [initialError] explains why we're here (e.g. unpaired).
 */
@Composable
fun ConnectScreen(
    initialAddress: String,
    initialError: String? = null,
    onConnect: suspend (address: String, code: String) -> String?,
    /** Set up a file server (NAS) instead of pairing with the Mac (spec 003): opens Settings. */
    onUseFileServer: (() -> Unit)? = null,
) {
    var address by remember { mutableStateOf(initialAddress) }
    var token by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf(initialError) }
    val scope = rememberCoroutineScope()
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { first.requestFocus() }

    val submit: () -> Unit = {
        if (!busy && address.isNotBlank() && token.length == 6) {
            busy = true
            error = null
            scope.launch {
                error = onConnect(address.trim(), token.trim())
                busy = false
            }
        }
    }

    Box(Modifier.fillMaxSize().padding(64.dp), contentAlignment = Alignment.CenterStart) {
        Column(Modifier.width(640.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Text(stringResource(R.string.connect_title), style = MaterialTheme.typography.headlineMedium)
            Text(stringResource(R.string.connect_intro), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted)
            TvTextField(
                label = stringResource(R.string.connect_address_label),
                value = address,
                onValueChange = { address = it },
                placeholder = stringResource(R.string.connect_address_hint),
                keyboardType = KeyboardType.Uri,
                modifier = Modifier.focusRequester(first),
            )
            TvTextField(
                label = stringResource(R.string.connect_code_label),
                value = token,
                onValueChange = { token = it.filter(Char::isDigit).take(6) },
                placeholder = stringResource(R.string.connect_code_hint),
                keyboardType = KeyboardType.NumberPassword,
                onDone = submit,
            )
            PillButton(
                stringResource(if (busy) R.string.connect_checking else R.string.connect_button),
                onClick = submit,
                primary = true,
                enabled = !busy && address.isNotBlank() && token.length == 6,
            )
            error?.let { Text(it, color = Palette.Error, style = MaterialTheme.typography.bodyLarge) }
            onUseFileServer?.let { open ->
                Text(stringResource(R.string.connect_or_nas), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
                PillButton(stringResource(R.string.connect_use_nas), onClick = open, icon = Icons.Nas)
            }
        }
    }
}
