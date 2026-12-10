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
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.backup.SettingsBackup
import app.concertvault.tv.ui.theme.Palette
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/** Offers the settings saved in the catalog folder (spec 007 FR-027): what's in it, then Restore or Not now. */
@Composable
fun RestoreScreen(backup: SettingsBackup, onRestore: () -> Unit, onSkip: () -> Unit) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    val saved = runCatching {
        DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM).withZone(ZoneId.systemDefault()).format(Instant.parse(backup.savedAt))
    }.getOrDefault(backup.savedAt)
    Column(Modifier.fillMaxSize().padding(start = 96.dp, top = 72.dp, end = 96.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(stringResource(R.string.restore_title), style = MaterialTheme.typography.headlineMedium)
        Text(
            stringResource(R.string.restore_from, backup.deviceName.ifBlank { stringResource(R.string.restore_another_tv) }, saved),
            style = MaterialTheme.typography.bodyLarge,
            color = Palette.TextMuted,
            modifier = Modifier.width(820.dp),
        )
        Text(pluralStringResource(R.plurals.restore_servers, backup.servers.size, backup.servers.size), style = MaterialTheme.typography.titleMedium)
        for (server in backup.servers) {
            Text("•  ${server.name} — ${server.host} (${server.user})", style = MaterialTheme.typography.bodyLarge)
        }
        if (backup.syncShare.isNotBlank()) Text(stringResource(R.string.restore_catalog, backup.syncShare), style = MaterialTheme.typography.bodyLarge)
        Text(stringResource(R.string.restore_passwords), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.width(820.dp))
        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            PillButton(stringResource(R.string.restore_button), onClick = onRestore, primary = true, modifier = Modifier.focusRequester(first))
            PillButton(stringResource(R.string.restore_skip), onClick = onSkip)
        }
    }
}
