package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Button
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedButton
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.launch

/** The Mac didn't answer (asleep, Concert Vault closed, TV access off). The pairing is kept. */
@Composable
fun OfflineScreen(message: String, onRetry: suspend () -> Unit, onChangeAddress: () -> Unit) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    val retry = remember { FocusRequester() }
    LaunchedEffect(Unit) { retry.requestFocus() }

    Box(Modifier.fillMaxSize().padding(64.dp), contentAlignment = Alignment.CenterStart) {
        Column(Modifier.width(720.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Text(stringResource(R.string.offline_title), style = MaterialTheme.typography.headlineMedium)
            Text(message, style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted)
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Button(
                    onClick = {
                        if (!busy) scope.launch {
                            busy = true
                            onRetry()
                            busy = false
                        }
                    },
                    modifier = Modifier.focusRequester(retry),
                ) { Text(stringResource(if (busy) R.string.connect_checking else R.string.retry)) }
                OutlinedButton(onClick = onChangeAddress) { Text(stringResource(R.string.change_address)) }
            }
        }
    }
}
