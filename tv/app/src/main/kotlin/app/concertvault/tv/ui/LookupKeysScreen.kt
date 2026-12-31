package app.concertvault.tv.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette

/**
 * Optional TMDb and fanart.tv keys for online lookups (spec 005 FR-016a). They stay on this TV: never in
 * a settings copy, the Concertio folder or a backup. Without them, lookups use the free services.
 */
@Composable
fun LookupKeysScreen(tmdbKey: String, fanartKey: String, onSave: (tmdb: String, fanart: String) -> Unit, onCancel: () -> Unit) {
    var tmdb by rememberSaveable { mutableStateOf(tmdbKey) }
    var fanart by rememberSaveable { mutableStateOf(fanartKey) }
    val first = remember { FocusRequester() }
    val save = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 64.dp, vertical = 40.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(stringResource(R.string.lookup_keys_title), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.lookup_keys_hint), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.width(720.dp))
        // Shown as typed while typing (a 32-letter key typed with a remote needs checking), then as dots and
        // its last 4 characters (constitution: keys are never shown in full).
        TvTextField(stringResource(R.string.lookup_key_tmdb), tmdb, { tmdb = it }, modifier = Modifier.focusRequester(first), tail = 4)
        // Down from the last field goes to Save, never Cancel (which threw a typed key away).
        TvTextField(stringResource(R.string.lookup_key_fanart), fanart, { fanart = it }, modifier = Modifier.focusProperties { down = save }, tail = 4)
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            PillButton(stringResource(R.string.server_save), onClick = { onSave(tmdb.trim(), fanart.trim()) }, primary = true, modifier = Modifier.focusRequester(save))
            PillButton(stringResource(R.string.lookup_keys_cancel), onClick = onCancel)
        }
    }
}
