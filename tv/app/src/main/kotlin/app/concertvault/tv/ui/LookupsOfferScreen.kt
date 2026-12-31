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
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette

/**
 * Right after the first folder is added, while its scan runs: posters and band info need online lookups,
 * which stay off until the user turns them on (constitution "TV online lookups"). Asked once here so the
 * first scan already fills the cards, instead of the user finding the switch in Settings later.
 */
@Composable
fun LookupsOfferScreen(onTurnOn: () -> Unit, onNotNow: () -> Unit) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(Modifier.fillMaxSize().padding(start = 96.dp, top = 96.dp, end = 96.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(stringResource(R.string.lookup_offer_title), style = MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.lookup_offer_body), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted, modifier = Modifier.width(860.dp))
        Text(stringResource(R.string.lookup_offer_privacy), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, modifier = Modifier.width(860.dp))
        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            PillButton(stringResource(R.string.lookup_offer_yes), onClick = onTurnOn, primary = true, modifier = Modifier.focusRequester(first))
            PillButton(stringResource(R.string.lookup_offer_no), onClick = onNotNow)
        }
    }
}
