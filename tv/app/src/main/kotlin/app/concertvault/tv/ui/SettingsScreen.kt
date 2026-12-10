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
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import app.concertvault.tv.data.SCREENSAVER_CHOICES
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.BuildConfig
import app.concertvault.tv.R
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.player.AudioChoice
import app.concertvault.tv.player.AudioOutput
import app.concertvault.tv.player.AudioTrackPref
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.FileShares
import app.concertvault.tv.ui.theme.Palette

private enum class Section { Connection, Playback, Screensaver, Backup, Tests }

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
    audioTrack: AudioTrackPref,
    onAudioTrack: (AudioTrackPref) -> Unit,
    /** Screensaver (spec 008): minutes before it starts (0 = never), surround-only, and Start now. */
    screensaverMinutes: Int,
    onScreensaverMinutes: (Int) -> Unit,
    screensaverBetterSound: Boolean,
    onScreensaverBetterSound: (Boolean) -> Unit,
    /** How many concerts it would show; null while the catalog loads. */
    screensaverCount: Int?,
    onStartScreensaver: () -> Unit,
    onAddServer: () -> Unit,
    onEditServer: (id: String) -> Unit,
    onEditSyncShare: () -> Unit,
    onSyncNow: () -> Unit,
    onPairMac: () -> Unit,
    onUnpair: () -> Unit,
    onPlaybackTest: () -> Unit,
    onNasTest: () -> Unit,
    /** Settings backup in the catalog folder (spec 007): save now / restore; null hides the rows. */
    onSaveBackup: (() -> Unit)? = null,
    onRestoreBackup: (() -> Unit)? = null,
    /** The last save/restore attempt's result, shown next to the rows. */
    backupStatus: String? = null,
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
            SectionTab(stringResource(R.string.screensaver_title), section == Section.Screensaver) { section = Section.Screensaver }
            SectionTab(stringResource(R.string.settings_backup), section == Section.Backup) { section = Section.Backup }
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
                        val status = if (server.password.isEmpty()) Status(stringResource(R.string.settings_password_needed), Palette.Error)
                            else serves.takeIf { it.isNotEmpty() }?.let { Status(it.joinToString(" · "), Ok) }
                        SourceRow(Icons.Nas, server.name, "${server.host} · ${server.user}", status) { onEditServer(server.id) }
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
                    // Which track plays when a file has several, and what the sound system says it plays.
                    val context = androidx.compose.ui.platform.LocalContext.current
                    val output = remember { AudioOutput.info(context) }
                    Heading(stringResource(R.string.audio_track_label))
                    for (pref in AudioTrackPref.entries) {
                        val (title, hint) = when (pref) {
                            AudioTrackPref.Best -> R.string.audio_track_best to R.string.audio_track_best_hint
                            AudioTrackPref.Stereo -> R.string.audio_track_stereo to R.string.audio_track_stereo_hint
                            AudioTrackPref.FileDefault -> R.string.audio_track_file to R.string.audio_track_file_hint
                        }
                        SourceRow(null, stringResource(title), stringResource(hint), if (pref == audioTrack) Status(stringResource(R.string.settings_selected), Ok) else null) { onAudioTrack(pref) }
                    }
                    Text(
                        if (output.surround) {
                            stringResource(R.string.audio_output_surround, AudioChoice.channelsLabel(output.maxChannels) ?: "${output.maxChannels} ch", output.formats.joinToString(", ").ifEmpty { "PCM" })
                        } else {
                            stringResource(R.string.audio_output_stereo)
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = Palette.TextMuted,
                        modifier = Modifier.padding(start = 14.dp, top = 4.dp, bottom = 10.dp),
                    )
                    Heading(stringResource(R.string.audio_mode_label))
                    for (mode in AudioMode.entries) {
                        val label = stringResource(if (mode == AudioMode.Auto) R.string.audio_mode_auto else R.string.audio_mode_decode)
                        SourceRow(null, label, null, if (mode == audioMode) Status(stringResource(R.string.settings_selected), Ok) else null) { onAudioMode(mode) }
                    }
                }
                Section.Screensaver -> {
                    Heading(stringResource(R.string.screensaver_title))
                    SourceRow(
                        Icons.Play,
                        stringResource(R.string.screensaver_start),
                        screensaverCount?.let { pluralStringResource(R.plurals.screensaver_count, it, it) },
                        null,
                        onStartScreensaver,
                    )
                    Spacer(Modifier.height(14.dp))
                    Heading(stringResource(R.string.screensaver_after))
                    for (m in SCREENSAVER_CHOICES) {
                        val label = if (m == 0) stringResource(R.string.screensaver_never) else pluralStringResource(R.plurals.screensaver_minutes, m, m)
                        SourceRow(null, label, null, if (m == screensaverMinutes) Status(stringResource(R.string.settings_selected), Ok) else null) { onScreensaverMinutes(m) }
                    }
                    Spacer(Modifier.height(14.dp))
                    Heading(stringResource(R.string.screensaver_which))
                    for (better in listOf(false, true)) {
                        val (title, hint) = if (better) R.string.screensaver_better_sound to R.string.screensaver_better_sound_hint else R.string.screensaver_all to R.string.screensaver_all_hint
                        SourceRow(null, stringResource(title), stringResource(hint), if (better == screensaverBetterSound) Status(stringResource(R.string.settings_selected), Ok) else null) { onScreensaverBetterSound(better) }
                    }
                }
                // Settings backup (spec 007 FR-025–FR-028); room for more import/export later.
                Section.Backup -> {
                    Heading(stringResource(R.string.settings_backup))
                    if (shares.configured && onSaveBackup != null && onRestoreBackup != null) {
                        SourceRow(Icons.Check, stringResource(R.string.settings_backup_save), stringResource(R.string.settings_backup_save_hint), backupStatus?.let { Status(it, Ok) }, onSaveBackup)
                        SourceRow(Icons.Folder, stringResource(R.string.settings_backup_restore), null, null, onRestoreBackup)
                    } else {
                        Text(stringResource(R.string.settings_backup_needs_folder), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
                    }
                }
                Section.Tests -> {
                    Heading(stringResource(R.string.settings_tests))
                    SourceRow(null, stringResource(R.string.settings_playback_test), stringResource(R.string.settings_playback_test_hint), null, onPlaybackTest)
                    SourceRow(null, stringResource(R.string.nas_test_title), stringResource(R.string.settings_nas_test_hint), null, onNasTest)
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
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                Box(Modifier.size(28.dp).background(Palette.Text.copy(alpha = 0.1f), RoundedCornerShape(7.dp)), contentAlignment = Alignment.Center) {
                    Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp))
                }
                Spacer(Modifier.width(14.dp))
            }
            Text(title, style = MaterialTheme.typography.titleSmall)
            // The detail takes the rest of the row, so every status ends at the right edge.
            Text(detail.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 14.dp).weight(1f))
            status?.let {
                Text(it.text, modifier = Modifier.padding(start = 16.dp), style = MaterialTheme.typography.labelLarge, color = if (it.color == Ok) Palette.Text else it.color)
                Box(Modifier.padding(start = 10.dp).size(9.dp).background(it.color, RoundedCornerShape(50)))
            }
        }
    }
}
