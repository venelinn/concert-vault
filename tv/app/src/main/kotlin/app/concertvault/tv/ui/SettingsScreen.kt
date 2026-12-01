package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.BuildConfig
import app.concertvault.tv.R
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.FileShares
import app.concertvault.tv.ui.theme.Palette

private enum class Section { Connection, Playback, Tests }

private val Ok = Color(0xFF3DD68C)

/**
 * TV settings: sections on the left (focus picks one), its rows on the right. Connection lists the
 * file servers, the catalog folder with Sync now and the shares the catalog needs (spec 003), and the
 * Mac pairing (spec 002), like a media player's sources page.
 */
@Composable
fun SettingsScreen(
    macAddress: String,
    macPaired: Boolean,
    shares: FileShares,
    /** Shares the catalog needs, and whether a server serves each. */
    neededShares: List<Pair<String, Boolean>>,
    syncing: Boolean,
    audioMode: AudioMode,
    onAudioMode: (AudioMode) -> Unit,
    onAddServer: () -> Unit,
    onEditServer: (id: String) -> Unit,
    onEditSyncShare: () -> Unit,
    onSyncNow: () -> Unit,
    onPairMac: () -> Unit,
    onUnpair: () -> Unit,
    onPlaybackTest: () -> Unit,
    onNasTest: () -> Unit,
    onWatchNextTest: () -> Unit,
) {
    var section by rememberSaveable { mutableStateOf(Section.Connection) }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }

    Row(Modifier.fillMaxSize().background(Palette.Background).padding(top = 48.dp, bottom = 32.dp)) {
        // Sections.
        Column(Modifier.width(260.dp).fillMaxHeight().padding(start = 40.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(start = 14.dp, bottom = 22.dp))
            SectionTab(stringResource(R.string.settings_connection), section == Section.Connection, Modifier.focusRequester(first)) { section = Section.Connection }
            SectionTab(stringResource(R.string.settings_playback), section == Section.Playback) { section = Section.Playback }
            SectionTab(stringResource(R.string.settings_tests), section == Section.Tests) { section = Section.Tests }
            Spacer(Modifier.weight(1f))
            Text("v${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, modifier = Modifier.padding(start = 14.dp))
        }
        // The section's rows.
        Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(start = 24.dp, end = 56.dp, top = 58.dp, bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            when (section) {
                Section.Connection -> {
                    // File servers the TV reads over SMB (spec 003): the NAS, a Mac sharing a drive.
                    Heading(stringResource(R.string.settings_servers))
                    for (server in shares.servers) {
                        val serves = shares.shareHosts.filterValues { it == server.id }.keys.sorted()
                        SourceRow(Icons.Nas, server.name, server.host, serves.takeIf { it.isNotEmpty() }?.let { Status(it.joinToString(" · "), Ok) }) { onEditServer(server.id) }
                    }
                    SourceRow(Icons.Plus, stringResource(R.string.settings_add_server), null, null, onAddServer)
                    Spacer(Modifier.height(14.dp))
                    // The catalog the Mac publishes, and syncing it.
                    Heading(stringResource(R.string.settings_catalog))
                    SourceRow(
                        Icons.Setlist,
                        stringResource(R.string.settings_catalog_folder),
                        shares.syncShare.ifBlank { stringResource(R.string.settings_not_set) },
                        when {
                            syncing -> Status(stringResource(R.string.settings_syncing), Ok)
                            else -> syncStatus(shares)
                        },
                        onEditSyncShare,
                    )
                    Row(Modifier.padding(start = 52.dp, top = 4.dp)) {
                        PillButton(stringResource(R.string.settings_sync_now), onClick = onSyncNow, enabled = shares.configured && !syncing)
                    }
                    if (neededShares.isNotEmpty()) {
                        Spacer(Modifier.height(14.dp))
                        Heading(stringResource(R.string.settings_shares))
                        for ((share, found) in neededShares) {
                            SourceRow(null, share, null, if (found) Status(shares.server(shares.shareHosts[share])?.name ?: "", Ok) else Status(stringResource(R.string.settings_share_missing), Palette.Error), null)
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    Heading(stringResource(R.string.settings_mac))
                    if (macPaired) {
                        SourceRow(Icons.Computer, stringResource(R.string.settings_mac), macAddress, Status(stringResource(R.string.settings_paired), Ok), null)
                        Row(Modifier.padding(start = 52.dp, top = 6.dp)) {
                            PillButton(stringResource(R.string.settings_unpair), onClick = onUnpair)
                        }
                    } else {
                        SourceRow(Icons.Plus, stringResource(R.string.settings_pair_mac), null, null, onPairMac)
                    }
                }
                Section.Playback -> {
                    Heading(stringResource(R.string.audio_mode_label))
                    for (mode in AudioMode.entries) {
                        val label = stringResource(if (mode == AudioMode.Auto) R.string.audio_mode_auto else R.string.audio_mode_decode)
                        SourceRow(null, label, null, if (mode == audioMode) Status(stringResource(R.string.settings_selected), Ok) else null) { onAudioMode(mode) }
                    }
                }
                Section.Tests -> {
                    Heading(stringResource(R.string.settings_tests))
                    SourceRow(null, stringResource(R.string.settings_playback_test), stringResource(R.string.settings_playback_test_hint), null, onPlaybackTest)
                    SourceRow(null, stringResource(R.string.nas_test_title), stringResource(R.string.settings_nas_test_hint), null, onNasTest)
                    SourceRow(null, stringResource(R.string.watch_next_test_title), stringResource(R.string.watch_next_test_hint), null, onWatchNextTest)
                }
            }
        }
    }
}

private data class Status(val text: String, val color: Color)

@Composable
private fun syncStatus(shares: FileShares): Status? = when {
    shares.error != null -> Status(stringResource(nasCheckMessage(shares.error)), Palette.Error)
    shares.checkedAt != null -> Status(ago(shares.checkedAt), Ok)
    else -> null
}

/** The sentence for a failed NAS check. */
fun nasCheckMessage(check: NasCheck): Int = when (check) {
    NasCheck.Ok -> R.string.nas_check_ok
    NasCheck.Unreachable -> R.string.nas_check_unreachable
    NasCheck.WrongLogin -> R.string.nas_check_login
    NasCheck.NoFolder -> R.string.nas_check_folder
    NasCheck.NoCatalog -> R.string.nas_check_no_catalog
    NasCheck.BadFormat -> R.string.nas_check_format
    NasCheck.Failed -> R.string.nas_check_failed
}

@Composable
private fun ago(at: Long): String {
    val minutes = ((System.currentTimeMillis() - at) / 60_000).toInt()
    return when {
        minutes < 1 -> stringResource(R.string.just_now)
        minutes < 60 -> stringResource(R.string.minutes_ago, minutes)
        minutes < 48 * 60 -> stringResource(R.string.hours_ago, minutes / 60)
        else -> stringResource(R.string.days_ago, minutes / (24 * 60))
    }
}

@Composable
private fun Heading(text: String) {
    Text(text, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = Palette.TextMuted, modifier = Modifier.padding(start = 14.dp, bottom = 4.dp))
}

/** A section in the left column: red bar and text when chosen; focusing it shows its rows. */
@Composable
private fun SectionTab(label: String, selected: Boolean, modifier: Modifier = Modifier, onSelect: () -> Unit) {
    Surface(
        onClick = onSelect,
        modifier = modifier.fillMaxWidth().onFocusChanged { if (it.isFocused) onSelect() },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(10.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            focusedContainerColor = Palette.Text.copy(alpha = 0.1f),
            contentColor = if (selected) Palette.Accent else Palette.Text,
            focusedContentColor = if (selected) Palette.Accent else Palette.Text,
        ),
    ) {
        Row(Modifier.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(3.dp).height(20.dp).background(if (selected) Palette.Accent else Color.Transparent, RoundedCornerShape(2.dp)))
            Text(label, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(start = 12.dp))
        }
    }
}

/** A row on the right: icon, name, detail, and a status at the far right with a coloured dot. */
@Composable
private fun SourceRow(icon: ImageVector?, title: String, detail: String?, status: Status?, onClick: (() -> Unit)?) {
    Surface(
        onClick = onClick ?: {},
        enabled = onClick != null,
        modifier = Modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(10.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            focusedContainerColor = Palette.Text.copy(alpha = 0.1f),
            contentColor = Palette.Text,
            focusedContentColor = Palette.Text,
            disabledContainerColor = Color.Transparent,
            disabledContentColor = Palette.Text,
        ),
    ) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                Box(Modifier.size(28.dp).background(Palette.Text.copy(alpha = 0.1f), RoundedCornerShape(7.dp)), contentAlignment = Alignment.Center) {
                    Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp))
                }
                Spacer(Modifier.width(14.dp))
            }
            Text(title, style = MaterialTheme.typography.titleSmall)
            detail?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, modifier = Modifier.padding(start = 14.dp).weight(1f, fill = false)) }
            Spacer(Modifier.weight(1f))
            status?.let {
                Text(it.text, style = MaterialTheme.typography.labelLarge, color = if (it.color == Ok) Palette.Text else it.color)
                Box(Modifier.padding(start = 10.dp).size(9.dp).background(it.color, RoundedCornerShape(50)))
            }
        }
    }
}
