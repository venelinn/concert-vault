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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.LibraryFolderRef
import app.concertvault.tv.data.library.ScanState
import app.concertvault.tv.ui.theme.Palette

/**
 * The TV's own library folders (spec 005 US1, US3): add one from a file server, remove one, scan now.
 * Removing a folder drops its concerts and their My list and progress on this TV; nothing on the server
 * is touched.
 */
@Composable
fun LibraryScreen(
    folders: List<LibraryFolderRef>,
    scan: ScanState,
    hasServers: Boolean,
    onAddFolder: () -> Unit,
    onAddServer: () -> Unit,
    /** Items found per folder id (concerts, films or videos). */
    counts: Map<String, Int>,
    onOpen: (LibraryFolderRef) -> Unit,
    onScanNow: () -> Unit,
    onDone: () -> Unit,
    /** No folders yet: the way out to Settings (servers, the Manager catalog, pairing). */
    onSettings: () -> Unit,
    /** The Concertio folder (spec 005 FR-005a): optional; "" when not chosen. */
    concertioFolder: String = "",
    onConcertioFolder: () -> Unit = {},
) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 96.dp, vertical = 64.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(stringResource(R.string.library_title), style = MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.library_hint), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted, modifier = Modifier.width(860.dp))
        val status = when {
            scan.running -> stringResource(R.string.scan_scanning, scan.found)
            scan.finishedAt != null -> pluralStringResource(R.plurals.scan_done, scan.found, scan.found)
            else -> null
        }
        status?.let { Text(it, style = MaterialTheme.typography.titleMedium) }
        for (u in scan.unreachable) Text(stringResource(R.string.scan_unreachable, u), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
        for (r in scan.refused) Text(stringResource(R.string.scan_refused, r), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)

        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            if (hasServers) {
                PillButton(stringResource(R.string.library_add_folder), onClick = onAddFolder, icon = Icons.Plus, primary = true, modifier = Modifier.focusRequester(first))
            } else {
                PillButton(stringResource(R.string.settings_add_server), onClick = onAddServer, icon = Icons.Nas, primary = true, modifier = Modifier.focusRequester(first))
            }
            PillButton(stringResource(R.string.library_scan_now), onClick = onScanNow, enabled = folders.isNotEmpty() && !scan.running)
            if (folders.isNotEmpty()) PillButton(stringResource(R.string.library_done), onClick = onDone)
            else PillButton(stringResource(R.string.settings_title), onClick = onSettings, icon = Icons.Settings)
        }

        if (folders.isEmpty()) {
            Text(stringResource(R.string.library_empty), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted)
        }
        for (folder in folders) {
            // One row per folder: its place, what it holds and how many items; OK opens its options.
            val items = counts[folder.id]
            LibraryCard(
                Icons.Folder,
                "${folder.share}/${folder.path}".trimEnd('/'),
                folderKindLabel(folder.kind) + (items?.let { " · " + pluralStringResource(R.plurals.library_items, it, it) } ?: ""),
            ) { onOpen(folder) }
        }
        if (folders.isNotEmpty()) {
            // Optional: where My list, progress and playlists are kept on the server (FR-005a).
            Text(
                stringResource(R.string.library_concertio_folder_hint),
                style = MaterialTheme.typography.bodyMedium,
                color = Palette.TextMuted,
                modifier = Modifier.width(1100.dp).padding(top = 18.dp),
            )
            LibraryCard(
                Icons.Setlist,
                stringResource(R.string.library_concertio_folder),
                concertioFolder.ifBlank { stringResource(R.string.library_concertio_folder_none) },
                onClick = onConcertioFolder,
            )
        }
    }
}

/** A card on the Library screen: an icon, a title and a line under it; OK opens it. */
@Composable
private fun LibraryCard(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    run {
            androidx.tv.material3.Surface(
                onClick = onClick,
                modifier = Modifier.width(1100.dp),
                shape = androidx.tv.material3.ClickableSurfaceDefaults.shape(androidx.compose.foundation.shape.RoundedCornerShape(12.dp)),
                scale = androidx.tv.material3.ClickableSurfaceDefaults.scale(focusedScale = 1f),
                colors = androidx.tv.material3.ClickableSurfaceDefaults.colors(
                    containerColor = Palette.Surface,
                    focusedContainerColor = Palette.SurfaceRaised,
                    contentColor = Palette.Text,
                    focusedContentColor = Palette.Text,
                ),
            ) {
                Row(Modifier.padding(horizontal = 22.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    androidx.tv.material3.Icon(icon, contentDescription = null, tint = Palette.TextMuted)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(title, style = MaterialTheme.typography.titleMedium)
                        Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
                    }
                    androidx.tv.material3.Icon(Icons.ChevronRight, contentDescription = null, tint = Palette.TextMuted)
                }
            }
        }
    }
