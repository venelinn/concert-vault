package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Button
import androidx.tv.material3.ListItem
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedButton
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.ui.theme.Palette

/** Phase 0 (research T15): one concert per container × codec combination, plus the audio mode. */
@Composable
fun SamplesScreen(
    samples: List<ConcertDetail>,
    audioMode: AudioMode,
    onAudioMode: (AudioMode) -> Unit,
    onPlay: (ConcertDetail) -> Unit,
    onChangeAddress: () -> Unit,
) {
    Column(Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 32.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(stringResource(R.string.samples_title), style = MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.samples_intro), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.audio_mode_label), style = MaterialTheme.typography.labelLarge)
            for (mode in AudioMode.entries) {
                val label = stringResource(if (mode == AudioMode.Auto) R.string.audio_mode_auto else R.string.audio_mode_decode)
                if (mode == audioMode) Button(onClick = {}) { Text(label) } else OutlinedButton(onClick = { onAudioMode(mode) }) { Text(label) }
            }
            OutlinedButton(onClick = onChangeAddress) { Text(stringResource(R.string.change_address)) }
        }
        if (samples.isEmpty()) {
            Text(stringResource(R.string.samples_empty), style = MaterialTheme.typography.bodyLarge)
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            itemsIndexed(samples, key = { _, c -> c.id }) { _, concert ->
                ListItem(
                    selected = false,
                    enabled = concert.available,
                    onClick = { onPlay(concert) },
                    headlineContent = { Text(concert.heading) },
                    supportingContent = {
                        Text(if (concert.available) concert.formatLabel else "${concert.formatLabel} · ${stringResource(R.string.unavailable)}")
                    },
                    trailingContent = { concert.quality?.let { Text(it) } },
                )
            }
        }
    }
}
