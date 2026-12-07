package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette

/**
 * Asked when Back would leave the app (a stray press on Home shouldn't quit). Stay is picked, so a
 * second accidental OK keeps the app open; Back again also stays.
 */
@Composable
fun ExitDialog(onStay: () -> Unit, onExit: () -> Unit) {
    val stay = remember { FocusRequester() }
    Dialog(onDismissRequest = onStay) {
        Column(
            Modifier.widthIn(min = 360.dp)
                .background(Palette.SurfaceRaised, RoundedCornerShape(16.dp))
                .padding(horizontal = 32.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(stringResource(R.string.exit_title), style = MaterialTheme.typography.headlineSmall, color = Palette.Text)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PillButton(stringResource(R.string.exit_stay), onClick = onStay, primary = true, modifier = Modifier.focusRequester(stay))
                PillButton(stringResource(R.string.exit_confirm), onClick = onExit)
            }
        }
    }
    LaunchedEffect(Unit) { runCatching { stay.requestFocus() } }
}
