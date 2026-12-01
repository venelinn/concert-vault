package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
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
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.ui.theme.Palette

/** TV settings: audio output, the playback test, and unpairing. */
@Composable
fun SettingsScreen(
    address: String,
    audioMode: AudioMode,
    onAudioMode: (AudioMode) -> Unit,
    onPlaybackTest: () -> Unit,
    onUnpair: () -> Unit,
) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }

    Column(Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 32.dp), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineMedium)
            Text(stringResource(R.string.settings_connected_to, address), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted)
        }

        Section(stringResource(R.string.audio_mode_label), null) {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                for (mode in AudioMode.entries) {
                    val label = stringResource(if (mode == AudioMode.Auto) R.string.audio_mode_auto else R.string.audio_mode_decode)
                    val m = if (mode == AudioMode.Auto) Modifier.focusRequester(first) else Modifier
                    if (mode == audioMode) Button(onClick = {}, modifier = m) { Text(label) } else OutlinedButton(onClick = { onAudioMode(mode) }, modifier = m) { Text(label) }
                }
            }
        }

        Section(stringResource(R.string.settings_playback_test), stringResource(R.string.settings_playback_test_hint)) {
            OutlinedButton(onClick = onPlaybackTest) { Text(stringResource(R.string.settings_playback_test)) }
        }

        Section(stringResource(R.string.settings_unpair), stringResource(R.string.settings_unpair_hint)) {
            OutlinedButton(onClick = onUnpair) { Text(stringResource(R.string.settings_unpair)) }
        }
    }
}

@Composable
private fun Section(title: String, hint: String?, content: @Composable () -> Unit) {
    Column(Modifier.width(760.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        hint?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted) }
        content()
    }
}
