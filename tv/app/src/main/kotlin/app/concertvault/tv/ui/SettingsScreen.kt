package app.concertvault.tv.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.ui.graphics.Brush
import app.concertvault.tv.player.applyLook
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.BuildConfig
import app.concertvault.tv.R
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.SetlistStyle
import app.concertvault.tv.data.FileShares
import app.concertvault.tv.data.NasCheck
import app.concertvault.tv.data.SCREENSAVER_CHOICES
import app.concertvault.tv.data.SONG_NAME_CHOICES
import app.concertvault.tv.data.SONG_NAME_RANGE
import app.concertvault.tv.player.AudioChoice
import app.concertvault.tv.player.AudioOutput
import app.concertvault.tv.player.AudioTrackPref
import app.concertvault.tv.ui.theme.Palette

private enum class Section { Connection, Playback, Screensaver, Backup, Tests, About }

private val Ok = Color(0xFF3DD68C)
private val CardShape = RoundedCornerShape(14.dp)
private val PanelWidth = 420.dp

/** One option in a choice panel. */
private data class Option(val label: String, val hint: String?, val selected: Boolean, val onPick: () -> Unit)

/** The choice panel that slides in from the right: a setting's options, the current one ticked. */
private class Picker(
    val title: String,
    val options: List<Option>,
    /** The row that opened it, to get focus back on close. */
    val opener: FocusRequester,
    /** An extra row under the options (the song name's custom seconds). */
    val extra: (@Composable (close: () -> Unit) -> Unit)? = null,
)

/**
 * Which setting's panel is open. Its row hands in a fresh [Picker] on every recomposition, so the
 * panel shows the current choice while it's open (the custom seconds step without closing it).
 */
private class Pickers {
    var open by mutableStateOf<String?>(null)
    var shown by mutableStateOf<Picker?>(null)

    @Composable
    fun offer(picker: Picker) {
        if (open == picker.title) SideEffect { shown = picker }
    }

    fun show(picker: Picker) {
        open = picker.title
        shown = picker
    }
}

/**
 * TV settings: sections on the left (focus picks one), its settings on the right in cards. Each
 * setting is one row with its current value; OK opens a panel from the right with the choices.
 * Connection lists the file servers, the catalog folder with Sync now and the shares the catalog needs
 * (spec 003), and the Mac pairing (spec 002), like a media player's sources page.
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
    /** Subtitles (spec 014): on by default for documentaries, language, look. */
    subtitles: app.concertvault.tv.player.SubtitleSettings,
    onSubtitles: (app.concertvault.tv.player.SubtitleSettings) -> Unit,
    /** Screensaver (spec 008): minutes before it starts (0 = never), surround-only, and Start now. */
    screensaverMinutes: Int,
    onScreensaverMinutes: (Int) -> Unit,
    screensaverBetterSound: Boolean,
    onScreensaverBetterSound: (Boolean) -> Unit,
    screensaverClock: Boolean,
    onScreensaverClock: (Boolean) -> Unit,
    screensaverShade: Boolean,
    onScreensaverShade: (Boolean) -> Unit,
    /** Settings → Screensaver → Use every background (not only sharp, full-screen ones). */
    screensaverAnyBackdrop: Boolean = false,
    onScreensaverAnyBackdrop: (Boolean) -> Unit = {},
    /** Player: seconds the song name shows when a new song starts (0 = off). */
    songNameSeconds: Int,
    onSongNameSeconds: (Int) -> Unit,
    /** Concert page: how the setlist shows. */
    setlistStyle: SetlistStyle,
    onSetlistStyle: (SetlistStyle) -> Unit,
    /** Concert page: the band's members below the setlist (spec 017). */
    showMembers: Boolean = true,
    onShowMembers: (Boolean) -> Unit = {},
    /** The sound with the opening animation. */
    startupSound: Boolean,
    onStartupSound: (Boolean) -> Unit,
    /** Play next: when a concert ends, the next one starts after a countdown. */
    playNext: Boolean = true,
    onPlayNext: (Boolean) -> Unit = {},
    /** Collections (spec 012) under Playlists. */
    showCollections: Boolean,
    onShowCollections: (Boolean) -> Unit,
    /** How many concerts it would show; null while the catalog loads. */
    screensaverCount: Int?,
    onStartScreensaver: () -> Unit,
    onAddServer: () -> Unit,
    onEditServer: (id: String) -> Unit,
    onEditSyncShare: () -> Unit,
    onSyncNow: () -> Unit,
    /** The TV's own library folders (spec 005): how many, and the Library screen. */
    libraryFolders: Int = 0,
    libraryStatus: String? = null,
    onOpenLibrary: () -> Unit = {},
    /** Online lookups for the library (spec 005 US4): off by default. */
    lookupsOn: Boolean = false,
    lookupStatus: String? = null,
    lookupKeysSet: Boolean = false,
    /** Keys built into the app: "Built in" when none were typed on this TV. */
    lookupKeysBuiltIn: Boolean = false,
    onLookups: (Boolean) -> Unit = {},
    onLookUpAgain: () -> Unit = {},
    onLookupKeys: () -> Unit = {},
    onPairMac: () -> Unit,
    onUnpair: () -> Unit,
    onPlaybackTest: () -> Unit,
    onNasTest: () -> Unit,
    /** Settings backup in the catalog folder (spec 007): save now / restore; null hides the rows. */
    onSaveBackup: (() -> Unit)? = null,
    onRestoreBackup: (() -> Unit)? = null,
    /** The last save/restore attempt's result, shown next to the rows. */
    backupStatus: String? = null,
    /** Settings → About: the app's own updates (checked only when the user asks). */
    update: app.concertvault.tv.data.update.AppUpdates.State = app.concertvault.tv.data.update.AppUpdates.State.Idle,
    onCheckUpdate: () -> Unit = {},
    onInstallUpdate: (app.concertvault.tv.data.update.AppUpdates.Release) -> Unit = {},
    onUpdatePermission: (app.concertvault.tv.data.update.AppUpdates.Release) -> Unit = {},
) {
    var section by rememberSaveable { mutableStateOf(Section.Connection) }
    val pickers = remember { Pickers() }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }

    // Focus goes back to the row that opened the panel once the panel has let go of it.
    var restore by remember { mutableStateOf<FocusRequester?>(null) }
    fun close() {
        restore = pickers.shown?.opener
        pickers.open = null
    }
    LaunchedEffect(restore) {
        val back = restore ?: return@LaunchedEffect
        withFrameNanos { }
        runCatching { back.requestFocus() }
        restore = null
    }

    Box(Modifier.fillMaxSize().background(Palette.Background)) {
        Row(Modifier.fillMaxSize().padding(top = 44.dp, bottom = 28.dp)) {
            // Sections.
            Column(Modifier.width(280.dp).fillMaxHeight().padding(start = 44.dp, end = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineMedium, modifier = Modifier.padding(start = 14.dp, bottom = 26.dp))
                SectionTab(Icons.Nas, stringResource(R.string.settings_connection), section == Section.Connection, Modifier.focusRequester(first)) { section = Section.Connection }
                SectionTab(Icons.Play, stringResource(R.string.settings_playback), section == Section.Playback) { section = Section.Playback }
                SectionTab(Icons.Rails, stringResource(R.string.screensaver_title), section == Section.Screensaver) { section = Section.Screensaver }
                SectionTab(Icons.Folder, stringResource(R.string.settings_backup), section == Section.Backup) { section = Section.Backup }
                SectionTab(Icons.Check, stringResource(R.string.settings_tests), section == Section.Tests) { section = Section.Tests }
                SectionTab(Icons.Info, stringResource(R.string.settings_about), section == Section.About) { section = Section.About }
                Spacer(Modifier.weight(1f))
                Text("v${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, modifier = Modifier.padding(start = 14.dp))
            }
            // The section's settings.
            Column(
                Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 64.dp, top = 6.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(28.dp),
            ) {
                when (section) {
                    Section.Connection -> {
                        // File servers the TV reads over SMB (spec 003): the NAS, a Mac sharing a drive.
                        Group(stringResource(R.string.settings_servers)) {
                            for (server in shares.servers) {
                                val serves = shares.shareHosts.filterValues { it == server.id }.keys.sorted()
                                val status = if (server.password.isEmpty()) Status(stringResource(R.string.settings_password_needed), Palette.Error)
                                    else serves.takeIf { it.isNotEmpty() }?.let { Status(it.joinToString(" · "), Ok) }
                                SettingRow(server.name, "${server.host} · ${server.user}", icon = Icons.Nas, status = status) { onEditServer(server.id) }
                            }
                            SettingRow(stringResource(R.string.settings_add_server), icon = Icons.Plus, chevron = false, onClick = onAddServer)
                        }
                        // Concert folders this TV scans itself (spec 005): the main way, no Mac needed.
                        Group(stringResource(R.string.settings_library)) {
                            SettingRow(
                                stringResource(R.string.settings_library_folders),
                                libraryStatus ?: if (libraryFolders == 0) stringResource(R.string.settings_not_set)
                                    else pluralStringResource(R.plurals.library_folder_count, libraryFolders, libraryFolders),
                                icon = Icons.Setlist,
                                onClick = onOpenLibrary,
                            )
                            if (libraryFolders > 0) {
                                SettingRow(stringResource(R.string.lookup_switch), stringResource(R.string.lookup_switch_hint), toggle = lookupsOn, onClick = { onLookups(!lookupsOn) })
                                if (lookupsOn) {
                                    SettingRow(
                                        stringResource(R.string.lookup_keys_title),
                                        stringResource(R.string.lookup_keys_row_hint),
                                        value = stringResource(if (lookupKeysSet) R.string.lookup_keys_set else if (lookupKeysBuiltIn) R.string.lookup_keys_built_in else R.string.lookup_keys_none),
                                        onClick = onLookupKeys,
                                    )
                                    // While a run is going: greyed out with what's happening, never skipped by focus.
                                    SettingRow(
                                        stringResource(R.string.lookup_again),
                                        lookupStatus ?: stringResource(R.string.lookup_again_hint),
                                        chevron = false,
                                        busy = lookupStatus != null,
                                        onClick = onLookUpAgain,
                                    )
                                }
                            }
                        }
                        // The catalog the Mac publishes, and syncing it.
                        Group(stringResource(R.string.settings_catalog)) {
                            SettingRow(
                                stringResource(R.string.settings_catalog_folder),
                                shares.syncShare.ifBlank { stringResource(R.string.settings_not_set) },
                                icon = Icons.Setlist,
                                status = if (syncing) Status(stringResource(R.string.settings_syncing), Ok) else syncStatus(shares),
                                onClick = onEditSyncShare,
                            )
                            SettingRow(stringResource(R.string.settings_sync_now), icon = Icons.Next, chevron = false, onClick = if (shares.configured && !syncing) onSyncNow else null)
                        }
                        if (neededShares.isNotEmpty()) {
                            Group(stringResource(R.string.settings_shares)) {
                                for ((share, found) in neededShares) {
                                    SettingRow(
                                        share,
                                        status = if (found) Status(shares.server(shares.shareHosts[share])?.name ?: "", Ok) else Status(stringResource(R.string.settings_share_missing), Palette.Error),
                                        onClick = null,
                                    )
                                }
                            }
                        }
                        Group(stringResource(R.string.settings_mac)) {
                            if (macPaired) {
                                SettingRow(stringResource(R.string.settings_mac), macAddress, icon = Icons.Computer, status = Status(stringResource(R.string.settings_paired), Ok), onClick = null)
                                SettingRow(stringResource(R.string.settings_unpair), stringResource(R.string.settings_unpair_hint), icon = Icons.Close, chevron = false, onClick = onUnpair)
                            } else {
                                SettingRow(stringResource(R.string.settings_pair_mac), icon = Icons.Plus, onClick = onPairMac)
                            }
                        }
                    }
                    Section.Playback -> {
                        val context = androidx.compose.ui.platform.LocalContext.current
                        val output = remember { AudioOutput.info(context) }
                        Group(
                            stringResource(R.string.settings_audio),
                            // What the sound system says it plays.
                            footnote = if (output.surround) {
                                stringResource(R.string.audio_output_surround, AudioChoice.channelsLabel(output.maxChannels) ?: "${output.maxChannels} ch", output.formats.joinToString(", ").ifEmpty { "PCM" })
                            } else {
                                stringResource(R.string.audio_output_stereo)
                            },
                        ) {
                            // Which track plays when a file has several.
                            val tracks = AudioTrackPref.entries.map { pref ->
                                val (title, hint) = when (pref) {
                                    AudioTrackPref.Best -> R.string.audio_track_best to R.string.audio_track_best_hint
                                    AudioTrackPref.Stereo -> R.string.audio_track_stereo to R.string.audio_track_stereo_hint
                                    AudioTrackPref.FileDefault -> R.string.audio_track_file to R.string.audio_track_file_hint
                                }
                                Option(stringResource(title), stringResource(hint), pref == audioTrack) { onAudioTrack(pref) }
                            }
                            ChoiceRow(stringResource(R.string.audio_track_label), tracks, pickers = pickers)
                            val modes = AudioMode.entries.map { mode ->
                                val label = stringResource(if (mode == AudioMode.Auto) R.string.audio_mode_auto else R.string.audio_mode_decode)
                                Option(label, null, mode == audioMode) { onAudioMode(mode) }
                            }
                            ChoiceRow(
                                stringResource(R.string.audio_mode_label),
                                modes,
                                value = stringResource(if (audioMode == AudioMode.Auto) R.string.audio_mode_auto_short else R.string.audio_mode_decode_short),
                                pickers = pickers,
                            )
                        }
                        SubtitlesGroup(subtitles, onSubtitles, pickers)
                        Group(stringResource(R.string.settings_player)) {
                            SongNameRow(songNameSeconds, onSongNameSeconds, pickers = pickers)
                            SettingRow(stringResource(R.string.play_next), stringResource(R.string.play_next_hint), toggle = playNext, onClick = { onPlayNext(!playNext) })
                            SettingRow(stringResource(R.string.startup_sound), stringResource(R.string.startup_sound_hint), toggle = startupSound, onClick = { onStartupSound(!startupSound) })
                        }
                        Group(stringResource(R.string.settings_concert_page)) {
                            val styles = SetlistStyle.entries.map { st ->
                                val (title, hint) = when (st) {
                                    SetlistStyle.Cards -> R.string.setlist_style_cards to R.string.setlist_style_cards_hint
                                    SetlistStyle.Pills -> R.string.setlist_style_pills to R.string.setlist_style_pills_hint
                                    SetlistStyle.Timeline -> R.string.setlist_style_timeline to R.string.setlist_style_timeline_hint
                                }
                                Option(stringResource(title), stringResource(hint), st == setlistStyle) { onSetlistStyle(st) }
                            }
                            ChoiceRow(stringResource(R.string.setlist_style_label), styles, pickers = pickers)
                            SettingRow(stringResource(R.string.members_show), stringResource(R.string.members_show_hint), toggle = showMembers, onClick = { onShowMembers(!showMembers) })
                        }
                        Group(stringResource(R.string.nav_playlists)) {
                            SettingRow(stringResource(R.string.collections_show), stringResource(R.string.collections_show_hint), toggle = showCollections, onClick = { onShowCollections(!showCollections) })
                        }
                    }
                    Section.Screensaver -> {
                        Group(stringResource(R.string.screensaver_title)) {
                            SettingRow(
                                stringResource(R.string.screensaver_start),
                                screensaverCount?.let { pluralStringResource(R.plurals.screensaver_count, it, it) },
                                icon = Icons.Play,
                                chevron = false,
                                onClick = onStartScreensaver,
                            )
                        }
                        Group(stringResource(R.string.screensaver_options)) {
                            val after = SCREENSAVER_CHOICES.map { m ->
                                val label = if (m == 0) stringResource(R.string.screensaver_never) else pluralStringResource(R.plurals.screensaver_minutes, m, m)
                                Option(label, null, m == screensaverMinutes) { onScreensaverMinutes(m) }
                            }
                            ChoiceRow(stringResource(R.string.screensaver_after), after, pickers = pickers)
                            val which = listOf(false, true).map { better ->
                                val (title, hint) = if (better) R.string.screensaver_better_sound to R.string.screensaver_better_sound_hint else R.string.screensaver_all to R.string.screensaver_all_hint
                                Option(stringResource(title), stringResource(hint), better == screensaverBetterSound) { onScreensaverBetterSound(better) }
                            }
                            ChoiceRow(stringResource(R.string.screensaver_which), which, pickers = pickers)
                            SettingRow(stringResource(R.string.screensaver_any_backdrop), stringResource(R.string.screensaver_any_backdrop_hint), toggle = screensaverAnyBackdrop, onClick = { onScreensaverAnyBackdrop(!screensaverAnyBackdrop) })
                            SettingRow(stringResource(R.string.screensaver_clock), toggle = screensaverClock, onClick = { onScreensaverClock(!screensaverClock) })
                            SettingRow(stringResource(R.string.screensaver_shade), stringResource(R.string.screensaver_shade_hint), toggle = screensaverShade, onClick = { onScreensaverShade(!screensaverShade) })
                        }
                    }
                    // Settings backup (spec 007 FR-025–FR-028); room for more import/export later.
                    Section.Backup -> {
                        Group(stringResource(R.string.settings_backup)) {
                            if (shares.configured && onSaveBackup != null && onRestoreBackup != null) {
                                SettingRow(stringResource(R.string.settings_backup_save), stringResource(R.string.settings_backup_save_hint), icon = Icons.Check, status = backupStatus?.let { Status(it, Ok) }, chevron = false, onClick = onSaveBackup)
                                SettingRow(stringResource(R.string.settings_backup_restore), icon = Icons.Folder, onClick = onRestoreBackup)
                            } else {
                                SettingRow(stringResource(R.string.settings_backup_needs_folder), onClick = null)
                            }
                        }
                    }
                    Section.Tests -> {
                        Group(stringResource(R.string.settings_tests)) {
                            SettingRow(stringResource(R.string.settings_playback_test), stringResource(R.string.settings_playback_test_hint), icon = Icons.Play, onClick = onPlaybackTest)
                            SettingRow(stringResource(R.string.nas_test_title), stringResource(R.string.settings_nas_test_hint), icon = Icons.Nas, onClick = onNasTest)
                        }
                    }
                    Section.About -> UpdatesGroup(update, onCheckUpdate, onInstallUpdate, onUpdatePermission)
                }
            }
        }
        ChoicePanel(pickers.shown.takeIf { pickers.open != null }, onClose = ::close)
    }
}

/** Settings → About: the version, Check for updates, and installing a newer release. */
@Composable
private fun UpdatesGroup(
    state: app.concertvault.tv.data.update.AppUpdates.State,
    onCheck: () -> Unit,
    onInstall: (app.concertvault.tv.data.update.AppUpdates.Release) -> Unit,
    onPermission: (app.concertvault.tv.data.update.AppUpdates.Release) -> Unit,
) {
    val version = BuildConfig.VERSION_NAME
    val failed = Color(0xFFFF6B6B)
    // One row for every state (not one per state): a row that's replaced loses focus, which falls back to
    // the first tab and switches the section.
    data class Row(val title: String, val hint: String?, val status: Status?, val onClick: () -> Unit)
    val row = when (state) {
        is app.concertvault.tv.data.update.AppUpdates.State.Available -> Row(
            stringResource(R.string.update_install, state.release.version),
            stringResource(R.string.update_install_hint),
            Status(stringResource(R.string.update_available, state.release.version), Ok),
        ) { onInstall(state.release) }
        is app.concertvault.tv.data.update.AppUpdates.State.Downloading ->
            Row(stringResource(R.string.update_downloading, state.release.version, state.percent), null, null) {}
        app.concertvault.tv.data.update.AppUpdates.State.Installing ->
            Row(stringResource(R.string.update_installing), null, null) {}
        is app.concertvault.tv.data.update.AppUpdates.State.NeedsPermission ->
            Row(stringResource(R.string.update_permission), stringResource(R.string.update_permission_hint), null) { onPermission(state.release) }
        else -> Row(
            stringResource(R.string.update_check),
            stringResource(R.string.update_check_hint),
            when (state) {
                app.concertvault.tv.data.update.AppUpdates.State.Checking -> Status(stringResource(R.string.update_checking), Palette.TextMuted)
                app.concertvault.tv.data.update.AppUpdates.State.UpToDate -> Status(stringResource(R.string.update_up_to_date, version), Ok)
                is app.concertvault.tv.data.update.AppUpdates.State.Failed -> Status(
                    stringResource(
                        when (state.reason) {
                            app.concertvault.tv.data.update.AppUpdates.Reason.Offline -> R.string.update_failed_offline
                            app.concertvault.tv.data.update.AppUpdates.Reason.NoApk -> R.string.update_failed_no_apk
                            app.concertvault.tv.data.update.AppUpdates.Reason.Corrupt -> R.string.update_failed_corrupt
                            app.concertvault.tv.data.update.AppUpdates.Reason.Refused -> R.string.update_failed_refused
                        },
                    ),
                    failed,
                )
                else -> null
            },
        ) { if (state != app.concertvault.tv.data.update.AppUpdates.State.Checking) onCheck() }
    }
    Group(stringResource(R.string.update_group)) {
        SettingRow(stringResource(R.string.settings_version), value = version, onClick = null)
        SettingRow(row.title, row.hint, icon = Icons.Next, status = row.status, chevron = false, onClick = row.onClick)
    }
    // Credits the services ask for (TMDb's terms; fanart.tv, TheAudioDB, MusicBrainz, Wikimedia).
    Group(stringResource(R.string.about_credits)) {
        SettingRow(stringResource(R.string.about_credits_tmdb), stringResource(R.string.about_credits_others), onClick = null)
    }
    // The release notes of a newer version, as plain text (GitHub's Markdown without its marks).
    val notes = (state as? app.concertvault.tv.data.update.AppUpdates.State.Available)?.release?.notes
        ?: (state as? app.concertvault.tv.data.update.AppUpdates.State.Downloading)?.release?.notes
    if (!notes.isNullOrBlank()) {
        Group(stringResource(R.string.update_whats_new)) {
            Text(
                notes.substringAfter("**New since", "").let { if (it.isEmpty()) notes else "New since$it" }.substringBefore("**Verify").replace("**", "").replace("`", "").replace(Regex("(?m)^#+\\s*"), "").trim(),
                style = MaterialTheme.typography.bodyMedium,
                color = Palette.TextMuted,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            )
        }
    }
}

/** A row whose value is one of [options]; OK opens the choice panel. */
/** Settings → Playback → Subtitles (spec 014), with a sample line drawn the way the player will. */
@Composable
private fun SubtitlesGroup(subs: app.concertvault.tv.player.SubtitleSettings, onChange: (app.concertvault.tv.player.SubtitleSettings) -> Unit, pickers: Pickers) {
    Group(stringResource(R.string.settings_subtitles), footnote = stringResource(R.string.subtitles_footnote)) {
        SettingRow(stringResource(R.string.subtitles_default_on), stringResource(R.string.subtitles_default_on_hint), toggle = subs.defaultOn, onClick = { onChange(subs.copy(defaultOn = !subs.defaultOn)) })
        val languages = app.concertvault.tv.player.SUBTITLE_LANGUAGES
            .map { code -> code to java.util.Locale.forLanguageTag(code).getDisplayLanguage(java.util.Locale.forLanguageTag(code)).replaceFirstChar { it.titlecase() } }
            .sortedBy { it.second }
            .map { (code, name) -> Option(name, null, code == subs.language) { onChange(subs.copy(language = code)) } }
        ChoiceRow(stringResource(R.string.subtitles_language), languages, pickers = pickers)
        val looks = app.concertvault.tv.player.SubtitleLook.entries.map { look ->
            val label = when (look) {
                app.concertvault.tv.player.SubtitleLook.Outline -> R.string.subtitles_look_outline
                app.concertvault.tv.player.SubtitleLook.Box -> R.string.subtitles_look_box
                app.concertvault.tv.player.SubtitleLook.Yellow -> R.string.subtitles_look_yellow
                app.concertvault.tv.player.SubtitleLook.Shadow -> R.string.subtitles_look_shadow
            }
            Option(stringResource(label), null, look == subs.look) { onChange(subs.copy(look = look)) }
        }
        ChoiceRow(stringResource(R.string.subtitles_look), looks, pickers = pickers)
        val sizes = app.concertvault.tv.player.SubtitleSize.entries.map { size ->
            val label = when (size) {
                app.concertvault.tv.player.SubtitleSize.Small -> R.string.subtitles_size_small
                app.concertvault.tv.player.SubtitleSize.Medium -> R.string.subtitles_size_medium
                app.concertvault.tv.player.SubtitleSize.Large -> R.string.subtitles_size_large
                app.concertvault.tv.player.SubtitleSize.ExtraLarge -> R.string.subtitles_size_extra_large
            }
            Option(stringResource(label), null, size == subs.size) { onChange(subs.copy(size = size)) }
        }
        ChoiceRow(stringResource(R.string.subtitles_size), sizes, pickers = pickers)
        val positions = app.concertvault.tv.player.SubtitlePosition.entries.map { pos ->
            val (label, hint) = when (pos) {
                app.concertvault.tv.player.SubtitlePosition.Low -> R.string.subtitles_position_low to R.string.subtitles_position_low_hint
                app.concertvault.tv.player.SubtitlePosition.Standard -> R.string.subtitles_position_standard to null
                app.concertvault.tv.player.SubtitlePosition.High -> R.string.subtitles_position_high to R.string.subtitles_position_high_hint
            }
            Option(stringResource(label), hint?.let { stringResource(it) }, pos == subs.position) { onChange(subs.copy(position = pos)) }
        }
        ChoiceRow(stringResource(R.string.subtitles_position), positions, pickers = pickers)
        SettingRow(stringResource(R.string.subtitles_bold), toggle = subs.bold, onClick = { onChange(subs.copy(bold = !subs.bold)) })
        // Under the rows, so it stays in view while the look is being chosen.
        SubtitlePreview(subs)
    }
}

/** A 16:9 strip of "picture" with one subtitle line, drawn by the player's own subtitle view. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
private fun SubtitlePreview(subs: app.concertvault.tv.player.SubtitleSettings) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val font = remember { runCatching { androidx.core.content.res.ResourcesCompat.getFont(context, R.font.figtree) }.getOrNull() }
    val line = stringResource(R.string.subtitles_preview)
    Box(
        Modifier
            .padding(start = 18.dp, end = 18.dp, top = 6.dp, bottom = 14.dp)
            .width(320.dp)
            .aspectRatio(16f / 9f)
            .clip(RoundedCornerShape(12.dp))
            // A lighter "picture", so an outline or a shadow can be seen.
            .background(Brush.verticalGradient(listOf(Palette.TextMuted, Palette.SurfaceRaised))),
    ) {
        androidx.compose.ui.viewinterop.AndroidView(
            factory = { androidx.media3.ui.SubtitleView(it) },
            update = { view ->
                view.applyLook(subs, font)
                view.setCues(listOf(androidx.media3.common.text.Cue.Builder().setText(line).build()))
            },
            modifier = Modifier.fillMaxSize(),
        )
    }
}

@Composable
private fun ChoiceRow(title: String, options: List<Option>, value: String? = null, pickers: Pickers) {
    val me = remember { FocusRequester() }
    val current = options.firstOrNull { it.selected }
    val picker = Picker(title, options, me)
    pickers.offer(picker)
    SettingRow(title, current?.hint, value = value ?: current?.label, modifier = Modifier.focusRequester(me)) { pickers.show(picker) }
}

/**
 * Player → how long the song name shows when a new song starts: Off, a few presets, or Custom, whose
 * seconds change with left and right in the panel.
 */
@Composable
private fun SongNameRow(seconds: Int, onChange: (Int) -> Unit, pickers: Pickers) {
    val me = remember { FocusRequester() }
    val isCustom = seconds !in SONG_NAME_CHOICES
    // The custom value survives picking a preset, so going back to Custom restores it.
    var custom by rememberSaveable { mutableStateOf(if (isCustom) seconds else 10) }
    val title = stringResource(R.string.song_name_label)
    val presets = SONG_NAME_CHOICES.map { s ->
        val label = if (s == 0) stringResource(R.string.song_name_off) else pluralStringResource(R.plurals.song_name_seconds, s, s)
        Option(label, null, s == seconds) { onChange(s) }
    }
    val value = if (seconds == 0) stringResource(R.string.song_name_off) else pluralStringResource(R.plurals.song_name_seconds, seconds, seconds)
    val picker = Picker(title, presets, me) { close ->
        SettingRow(
            stringResource(R.string.song_name_custom),
            stringResource(R.string.song_name_custom_hint),
            value = "‹  " + pluralStringResource(R.plurals.song_name_seconds, custom, custom) + "  ›",
            selected = isCustom,
            chevron = false,
            modifier = Modifier.onPreviewKeyEvent { e ->
                val step = when (e.key) {
                    Key.DirectionLeft -> -1
                    Key.DirectionRight -> 1
                    else -> return@onPreviewKeyEvent false
                }
                if (e.type == KeyEventType.KeyDown) {
                    custom = (custom + step).coerceIn(SONG_NAME_RANGE)
                    onChange(custom)
                }
                true
            },
        ) { onChange(custom); close() }
    }
    pickers.offer(picker)
    SettingRow(title, value = value, modifier = Modifier.focusRequester(me)) { pickers.show(picker) }
}

/** The choices of one setting, sliding in from the right over a dimmed page. Back closes it. */
@Composable
private fun ChoicePanel(picker: Picker?, onClose: () -> Unit) {
    // Keeps the content while it slides out.
    var last by remember { mutableStateOf(picker) }
    if (picker != null) last = picker
    val visible = picker != null
    val first = remember { FocusRequester() }
    Box(Modifier.fillMaxSize()) {
        AnimatedVisibility(visible, enter = fadeIn(), exit = fadeOut()) {
            Box(Modifier.fillMaxSize().background(Palette.Background.copy(alpha = 0.65f)))
        }
        AnimatedVisibility(visible, modifier = Modifier.align(Alignment.CenterEnd), enter = slideInHorizontally { it }, exit = slideOutHorizontally { it }) {
            val p = last ?: return@AnimatedVisibility
            LaunchedEffect(p) { runCatching { first.requestFocus() } }
            Column(
                Modifier
                    .width(PanelWidth)
                    .fillMaxHeight()
                    .background(Palette.Surface)
                    .onPreviewKeyEvent { e ->
                        if (e.key != Key.Back) return@onPreviewKeyEvent false
                        if (e.type == KeyEventType.KeyUp) onClose()
                        true
                    }
                    // Focus stays inside while open.
                    .focusProperties { onExit = { if (visible) cancelFocusChange() } }
                    .focusGroup()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 28.dp, end = 28.dp, top = 44.dp, bottom = 32.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(p.title, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(start = 16.dp, bottom = 18.dp))
                val focusAt = p.options.indexOfFirst { it.selected }.coerceAtLeast(0)
                p.options.forEachIndexed { i, o ->
                    SettingRow(
                        o.label,
                        o.hint,
                        selected = o.selected,
                        chevron = false,
                        modifier = if (i == focusAt) Modifier.focusRequester(first) else Modifier,
                    ) { o.onPick(); onClose() }
                }
                p.extra?.let { extra ->
                    Spacer(Modifier.height(10.dp))
                    extra(onClose)
                }
            }
        }
    }
}

/** A heading, then its rows in one rounded card; an optional note under the card. */
@Composable
private fun Group(title: String, footnote: String? = null, content: @Composable ColumnScope.() -> Unit) {
    Column {
        Text(
            title.uppercase(),
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
            color = Palette.TextMuted,
            modifier = Modifier.padding(start = 18.dp, bottom = 10.dp),
        )
        Column(Modifier.fillMaxWidth().clip(CardShape).background(Palette.Surface).padding(6.dp), verticalArrangement = Arrangement.spacedBy(2.dp), content = content)
        footnote?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, modifier = Modifier.padding(start = 18.dp, top = 10.dp))
        }
    }
}

/** A section in the left column: icon and name; the chosen one is tinted, the focused one white. */
@Composable
private fun SectionTab(icon: ImageVector, label: String, selected: Boolean, modifier: Modifier = Modifier, onSelect: () -> Unit) {
    Surface(
        onClick = onSelect,
        modifier = modifier.fillMaxWidth().onFocusChanged { if (it.isFocused) onSelect() },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Palette.Text.copy(alpha = 0.08f) else Color.Transparent,
            contentColor = if (selected) Palette.Text else Palette.TextMuted,
            focusedContainerColor = Palette.Text,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
            // The active section's icon is the accent red, also on the white focused pill.
            Icon(icon, contentDescription = null, tint = if (selected) Palette.Accent else LocalContentColor.current, modifier = Modifier.size(17.dp))
            Text(label, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(start = 14.dp))
        }
    }
}

private data class Status(val text: String, val color: Color)

/**
 * One setting: an optional icon, the name with a hint under it, and on the right its value, a status
 * with a coloured dot, a tick when [selected], an on/off switch when [toggle] is set (OK flips it), or a
 * chevron when it opens something. White when focused.
 */
@Composable
private fun SettingRow(
    title: String,
    hint: String? = null,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    value: String? = null,
    status: Status? = null,
    selected: Boolean = false,
    chevron: Boolean = true,
    toggle: Boolean? = null,
    /** Working on it: still focusable (moving down doesn't skip it) but greyed out, and OK does nothing. */
    busy: Boolean = false,
    onClick: (() -> Unit)?,
) {
    if (onClick == null) {
        // Information only: not focusable, and not dimmed like a disabled row.
        CompositionLocalProvider(LocalContentColor provides Palette.Text) {
            RowContent(modifier, title, hint, icon, value, status, selected, chevron = false, toggle = toggle)
        }
        return
    }
    Surface(
        onClick = if (busy) ({}) else onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(10.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = if (busy) {
            ClickableSurfaceDefaults.colors(
                containerColor = Color.Transparent,
                contentColor = Palette.TextMuted,
                focusedContainerColor = Palette.Text.copy(alpha = 0.14f),
                focusedContentColor = Palette.TextMuted,
            )
        } else {
            ClickableSurfaceDefaults.colors(
                containerColor = Color.Transparent,
                contentColor = Palette.Text,
                focusedContainerColor = Palette.Text,
                focusedContentColor = Palette.Background,
            )
        },
    ) {
        RowContent(Modifier, title, hint, icon, value, status, selected, chevron = chevron && toggle == null, toggle = toggle)
    }
}

@Composable
private fun RowContent(modifier: Modifier, title: String, hint: String?, icon: ImageVector?, value: String?, status: Status?, selected: Boolean, chevron: Boolean, toggle: Boolean? = null) {
    run {
        val muted = LocalContentColor.current.copy(alpha = 0.62f)
        Row(modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                Icon(icon, contentDescription = null, tint = muted, modifier = Modifier.size(17.dp))
                Spacer(Modifier.width(16.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.titleSmall)
                hint?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = muted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
            }
            value?.let {
                Text(it, style = MaterialTheme.typography.labelLarge, color = muted, maxLines = 1, modifier = Modifier.padding(start = 20.dp))
            }
            status?.let {
                Text(it.text, style = MaterialTheme.typography.labelLarge, color = if (it.color == Ok) muted else it.color, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 20.dp))
                Box(Modifier.padding(start = 10.dp).size(8.dp).background(it.color, RoundedCornerShape(50)))
            }
            toggle?.let { Switch(it) }
            if (selected) {
                Icon(Icons.Check, contentDescription = null, tint = if (LocalContentColor.current == Palette.Background) Palette.Background else Palette.Accent, modifier = Modifier.padding(start = 16.dp).size(18.dp))
            } else if (chevron) {
                Icon(Icons.ChevronRight, contentDescription = null, tint = muted, modifier = Modifier.padding(start = 12.dp).size(16.dp))
            }
        }
    }
}

/** An on/off switch: red track with the knob right when on, a grey track when off. */
@Composable
private fun Switch(on: Boolean) {
    val focused = LocalContentColor.current == Palette.Background
    val track = when {
        on -> Palette.Accent
        focused -> Palette.Background.copy(alpha = 0.25f)
        else -> Palette.Text.copy(alpha = 0.25f)
    }
    Box(Modifier.padding(start = 20.dp).size(width = 40.dp, height = 22.dp).background(track, RoundedCornerShape(50))) {
        Box(Modifier.offset(x = if (on) 21.dp else 3.dp, y = 3.dp).size(16.dp).background(Color.White, RoundedCornerShape(50)))
    }
}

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
