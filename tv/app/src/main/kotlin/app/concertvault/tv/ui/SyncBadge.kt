package app.concertvault.tv.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette

/** The shared copy's sync, shown beside the logo while it runs and for a few seconds after. */
enum class SyncState { Syncing, Synced, Failed, Scanning }

/** Set by the app shell while the badge should show; null hides it. */
val LocalSyncStatus = compositionLocalOf<SyncState?> { null }

/** How far the running sync's downloads are (0–100), or null. */
val LocalSyncPercent = compositionLocalOf<Int?> { null }

/** Concerts found so far while the TV scans its own library folders (spec 005 US1-4). */
val LocalScanFound = compositionLocalOf { 0 }

private val SyncedDot = Color(0xFF3DD68C)
private val BusyDot = Color(0xFFFFC857)

/** "● Syncing…", "● Synced", "● Failed": fades in and out with [state]. */
@Composable
fun SyncBadge(state: SyncState?, modifier: Modifier = Modifier) {
    // The last state stays drawn while it fades out.
    var shown by remember { mutableStateOf(state) }
    if (state != null) shown = state
    AnimatedVisibility(state != null, modifier = modifier, enter = fadeIn(), exit = fadeOut()) {
        val s = shown ?: return@AnimatedVisibility
        val (dot, text) = when (s) {
            SyncState.Syncing -> BusyDot to (LocalSyncPercent.current?.let { stringResource(R.string.sync_syncing_percent, it) } ?: stringResource(R.string.sync_syncing))
            SyncState.Synced -> SyncedDot to stringResource(R.string.sync_synced)
            SyncState.Failed -> Palette.Error to stringResource(R.string.sync_failed)
            SyncState.Scanning -> BusyDot to stringResource(R.string.scan_scanning, LocalScanFound.current)
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.size(6.dp).background(dot, CircleShape))
            Text(text, style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, maxLines = 1)
        }
    }
}
