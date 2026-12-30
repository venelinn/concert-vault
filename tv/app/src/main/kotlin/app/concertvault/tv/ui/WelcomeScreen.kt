package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette

/**
 * First run (spec 005 US1, FR-001): the TV is complete with just a file server. Adding one is the main
 * step; a Concertio Manager catalog folder and pairing with a Mac are there as the other ways in.
 */
@Composable
fun WelcomeScreen(
    /** The file server already added (step 1 done), or null. */
    serverName: String?,
    onAddServer: () -> Unit,
    onPickFolders: () -> Unit,
    onUseCatalog: () -> Unit,
    onPairMac: () -> Unit,
) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(
        Modifier.fillMaxSize().padding(start = 112.dp, top = 64.dp, end = 112.dp, bottom = 40.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(stringResource(R.string.welcome_title), style = MaterialTheme.typography.displaySmall)
        Text(stringResource(R.string.welcome_lead), style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.width(860.dp))
        Column(Modifier.padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Step(1, if (serverName != null) stringResource(R.string.welcome_step_server_done, serverName) else stringResource(R.string.welcome_step_server), done = serverName != null)
            Step(2, stringResource(R.string.welcome_step_folders), current = serverName != null)
            Step(3, stringResource(R.string.welcome_step_watch))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            if (serverName == null) {
                PillButton(stringResource(R.string.welcome_add_server), onClick = onAddServer, icon = Icons.Nas, primary = true, modifier = Modifier.focusRequester(first))
            } else {
                PillButton(stringResource(R.string.welcome_pick_folders), onClick = onPickFolders, icon = Icons.Folder, primary = true, modifier = Modifier.focusRequester(first))
                PillButton(stringResource(R.string.welcome_add_another), onClick = onAddServer, icon = Icons.Plus)
            }
        }
        Text(stringResource(R.string.welcome_other_ways), style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted, modifier = Modifier.padding(top = 10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            PillButton(stringResource(R.string.welcome_use_catalog), onClick = onUseCatalog, icon = Icons.Setlist)
            PillButton(stringResource(R.string.welcome_pair_mac), onClick = onPairMac, icon = Icons.Plus)
        }
        Text(stringResource(R.string.welcome_private), style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, modifier = Modifier.width(1100.dp).padding(top = 10.dp))
    }
}

@Composable
private fun Step(number: Int, text: String, done: Boolean = false, current: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        // Done: a green check; the step to do now: the accent; later steps: muted.
        val fill = when {
            done -> Palette.Hd
            current || number == 1 -> Palette.Accent
            else -> Palette.SurfaceRaised
        }
        Box(Modifier.size(34.dp).background(fill, CircleShape), contentAlignment = Alignment.Center) {
            if (done) androidx.tv.material3.Icon(Icons.Check, contentDescription = null, tint = Palette.Text, modifier = Modifier.size(18.dp))
            else Text(number.toString(), style = MaterialTheme.typography.titleMedium, color = Palette.Text)
        }
        Text(text, style = MaterialTheme.typography.titleMedium, color = if (done) Palette.TextMuted else Palette.Text)
    }
}
