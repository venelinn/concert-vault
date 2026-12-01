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
import androidx.tv.material3.Button
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.launch

/**
 * Mac address + access code. In Phase 0 the code is the dev token (research T15); with pairing
 * (US1-B) it becomes the 6-digit pairing code. [onConnect] returns an error message or null.
 */
@Composable
fun ConnectScreen(initialAddress: String, onConnect: suspend (address: String, token: String) -> String?) {
    var address by remember { mutableStateOf(initialAddress) }
    var token by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { first.requestFocus() }

    val submit: () -> Unit = {
        if (!busy && address.isNotBlank() && token.isNotBlank()) {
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
                label = stringResource(R.string.connect_token_label),
                value = token,
                onValueChange = { token = it },
                keyboardType = KeyboardType.Password,
                secret = true,
                onDone = submit,
            )
            Button(onClick = submit, enabled = !busy && address.isNotBlank() && token.isNotBlank()) {
                Text(stringResource(if (busy) R.string.connect_checking else R.string.connect_button))
            }
            error?.let { Text(it, color = Palette.Error, style = MaterialTheme.typography.bodyLarge) }
        }
    }
}
