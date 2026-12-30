package app.concertvault.tv.player

import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.MarqueeSpacing
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.layout.Box
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.util.Util
import androidx.media3.exoplayer.DecoderReuseEvaluation
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.common.C
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackGroup
import androidx.media3.common.Tracks
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.CatalogSource
import app.concertvault.tv.data.soundLabel
import app.concertvault.tv.data.smb.SmbShares
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.DEFAULT_SONG_NAME_SECONDS
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.ProgressReport
import app.concertvault.tv.data.ApiResult
import app.concertvault.tv.data.FlagReason
import app.concertvault.tv.data.ReviewMark
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.StartAt
import app.concertvault.tv.data.playedAcross
import app.concertvault.tv.data.totalSeconds
import app.concertvault.tv.data.clock
import app.concertvault.tv.data.songAt
import app.concertvault.tv.data.songsOf
import app.concertvault.tv.ui.BandTitle
import app.concertvault.tv.ui.Chip
import app.concertvault.tv.ui.OutlineChip
import app.concertvault.tv.ui.ResolutionChip
import app.concertvault.tv.ui.durationLabel
import app.concertvault.tv.data.PlayableFile
import app.concertvault.tv.ui.Icons
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.delay
import android.os.SystemClock
import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.history.SessionTracker

private const val HIDE_AFTER_MS = 5_000L
/** The setlist panel closes after this long without a key. */
private const val SETLIST_HIDE_AFTER_MS = 10_000L

/** The screensaver over a paused concert closed ([n] makes each one new): show where it stopped, or [resume] it. */
data class PlayerWake(val n: Int, val resume: Boolean)
private const val SEEK_STEP_MS = 10_000L

/**
 * Full-screen playback (FR-015, FR-017). The picture stays clean until a key is pressed:
 * - Hidden: OK pauses/plays, Left/Right start seeking, Up shows the controls, Down opens the setlist.
 * - Controls: a progress bar split into songs (focused first: Left/Right seek with a time + song
 *   preview, faster when held; OK plays/pauses), and under it Play/Pause, time, the current song
 *   (opens the setlist), Previous/Next song, Setlist, Stats.
 * - Back: cancels a seek, closes the setlist, hides the controls, then leaves — always.
 * - Remote media keys: play/pause, rewind/fast-forward, previous/next song.
 * When a new song starts with the controls hidden, its name shows briefly in the corner.
 */
@OptIn(UnstableApi::class)
@Composable
fun PlayerScreen(
    api: CatalogSource,
    concert: ConcertDetail,
    audioMode: AudioMode,
    startAt: StartAt? = null,
    /** Request headers for a media URL: the source's login for that host, unless a test overrides them. */
    headers: ((String) -> Map<String, String>) = api::authFor,
    /** SMB connections for smb:// files (spec 003). */
    smb: SmbShares? = null,
    /** The saved name of a file server by its address, for the Info panel. */
    serverName: (String) -> String? = { null },
    onProgress: (ProgressReport) -> Unit = {},
    /** One finished viewing (spec 007): at least 30 s actually played. */
    onSession: (Session) -> Unit = {},
    onUnpaired: () -> Unit = {},
    /** Settings → Playback → Audio track, and the track chosen for this concert before (its signature). */
    audioTrack: AudioTrackPref = AudioTrackPref.Best,
    rememberedAudio: String? = null,
    /** A track was chosen in the Audio panel (null: back to automatic). */
    onAudioChoice: (String?) -> Unit = {},
    /** Settings → Playback → Subtitles, and what was chosen for this concert before (spec 014). */
    subtitles: SubtitleSettings = SubtitleSettings(),
    rememberedSubtitle: String? = null,
    /** Subtitles were chosen in the Subtitles panel: a track's signature or [SubtitleChoice.OFF]. */
    onSubtitleChoice: (String) -> Unit = {},
    /** The picture shape chosen for this concert before ([PictureShape] name; null = Automatic). */
    rememberedShape: String? = null,
    /** A shape was chosen in the Picture shape panel (null: back to Automatic). */
    onShapeChoice: (String?) -> Unit = {},
    /** Settings → Playback: seconds the song name shows when a new song starts; 0 = off. */
    songNameSeconds: Int = DEFAULT_SONG_NAME_SECONDS,
    /** Paused by the viewer (not buffering): the position in seconds, so the screensaver can start over it (spec 008 FR-010); null while playing. */
    onPaused: (Double?) -> Unit = {},
    /** Set when the screensaver over this paused concert closes: show the controls with Play focused, or play on. */
    wake: PlayerWake? = null,
    /** Holding OK on a song in the setlist panel: save it to a playlist (spec 011); null = nothing. */
    onSaveSong: ((Song) -> Unit)? = null,
    /** The end reached: what comes next (a show's next episode); null = back, as for a concert. */
    onEnded: (() -> Unit)? = null,
    /** Stop here and end (a playlist's song stops at the next chapter); null = the playlist's end. */
    endAt: StartAt? = null,
    /** Playing a playlist: "Blues nights · 2 of 7", above the title. */
    queueLabel: String? = null,
    /** Playing a playlist: Previous / Next (buttons and remote) move between its entries instead of songs. */
    onStepEntry: ((Int) -> Unit)? = null,
    /** Play next: the concert that starts when this one ends (after a countdown); null = none. */
    upNext: UpNext? = null,
    /** Start [upNext] now (the countdown ran out, OK on its card, or the end was reached). */
    onPlayNext: () -> Unit = {},
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val songs = remember(concert.id) { songsOf(concert.playlist) }
    var error by remember { mutableStateOf<String?>(null) }
    // The same failure in plain words (a moved file, a refused login, a server that's off); the raw error
    // stays in the log and the stats overlay.
    var errorHint by remember { mutableStateOf<Int?>(null) }
    var audioIn by remember { mutableStateOf<AudioIn?>(null) }
    var audioPath by remember { mutableStateOf<String?>(null) }
    var videoIn by remember { mutableStateOf<VideoIn?>(null) }
    var droppedFrames by remember { mutableStateOf(0) }
    val passthrough = stringResource(R.string.player_audio_passthrough)
    val decoded = stringResource(R.string.player_audio_decoded)

    val selector = remember {
        PreferringTrackSelector(context, audioTrack, AudioOutput.info(context).surround).also {
            it.remembered = rememberedAudio
            it.subtitles = SubtitleChoice.want(rememberedSubtitle, concert.film, subtitles)
        }
    }
    var audioOptions by remember { mutableStateOf<List<AudioOption>>(emptyList()) }
    var audioChosen by remember { mutableStateOf(rememberedAudio) }
    val player = remember {
        buildPlayer(context, headers, audioMode, smb, selector).apply {
            setMediaItems(concert.playlist.map { MediaItem.Builder().setMediaId(it.id).setUri(api.resolve(it.url)).build() })
            if (startAt != null) seekTo(startAt.fileIndex, (startAt.seconds * 1000).toLong())
            // Text tracks stay off unless subtitles are wanted now: one switched on later needs a reload (spec 014).
            trackSelectionParameters = trackSelectionParameters.buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, selector.subtitles == SubtitleWant.Off)
                .build()
            prepare()
            playWhenReady = true
        }
    }

    var playing by remember { mutableStateOf(true) }
    var position by remember { mutableLongStateOf(0L) }
    var duration by remember { mutableLongStateOf(0L) }
    var fileIndex by remember { mutableStateOf(startAt?.fileIndex ?: 0) }
    var controls by remember { mutableStateOf(false) }
    // Up during playback: the controls with the paused screen's details (when and where, picture and
    // sound, the plot), until the controls hide again.
    var details by remember { mutableStateOf(false) }
    LaunchedEffect(controls) { if (!controls) details = false }
    var setlistOpen by remember { mutableStateOf(false) }
    var audioOpen by remember { mutableStateOf(false) }
    var subtitlesOpen by remember { mutableStateOf(false) }
    var shapeOpen by remember { mutableStateOf(false) }
    var shape by remember(concert.id) { mutableStateOf(PictureShape.of(rememberedShape)) }
    // The file's own shape (width × pixel shape ÷ height), for "As the file says: 4:3".
    var fileRatio by remember(concert.id) { mutableStateOf<Float?>(null) }
    // "What's wrong?": the Flag button's reasons (spec 010).
    var flagOpen by remember { mutableStateOf(false) }
    // Subtitles on screen: a track is selected and shown ("Off" only hides it, so turning it back on is instant).
    var subtitlesShown by remember { mutableStateOf(selector.subtitles != SubtitleWant.Off) }
    var subtitleOptions by remember { mutableStateOf<List<SubtitleOption>>(emptyList()) }
    val subtitleFont = remember { runCatching { androidx.core.content.res.ResourcesCompat.getFont(context, R.font.figtree) }.getOrNull() }
    var stats by remember { mutableStateOf(false) }
    var lastInput by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var toast by remember { mutableStateOf<Song?>(null) }
    var controlsFocused by remember { mutableStateOf(false) }
    // Seeking: Left/Right move a target; playback jumps there once the presses stop.
    var scrubTarget by remember { mutableStateOf<Long?>(null) }
    // A Left/Right press waiting for its release: -1/1, or 0 (spec 007 US6).
    var tapPending by remember { mutableIntStateOf(0) }
    // The last quick jump ("+10 s"), shown for a moment on that side; 0 = none.
    var jumped by remember { mutableLongStateOf(0L) }
    var jumpTick by remember { mutableLongStateOf(0L) }
    var scrubTick by remember { mutableLongStateOf(0L) }
    // The last move of the seek target ("+10 s"), shown above it while seeking.
    var scrubStep by remember { mutableLongStateOf(0L) }
    var barFocused by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    // Flagged on the Mac, and why (spec 010: wrong chapters, won't play, sound…); the line confirming a press.
    var flags by remember(concert.id) { mutableStateOf(concert.flagReasons) }
    var flagNotice by remember { mutableStateOf<FlagNotice?>(null) }

    // Progress for resume and Continue watching (FR-020): every 15 s while playing, on pause, at the end, on leaving.
    val total = remember(concert.id) { concert.totalSeconds() }
    // The viewing for the watch history (spec 007 research R1), fed by the clock below.
    val tracker = remember(concert.id) { SessionTracker(concert.id, songs, concert.playlist.map { it.durationSeconds }, total) }
    // Play next jumped over the credits: from then on the concert counts as played to its end.
    var finishedEarly by remember { mutableStateOf(false) }
    fun report() {
        val index = player.currentMediaItemIndex
        val file = concert.playlist.getOrNull(index) ?: return
        val position = player.currentPosition / 1000.0
        val played = playedAcross(concert.playlist, index, position)
        onProgress(ProgressReport(file.id, position, if (finishedEarly && total != null) maxOf(played, total) else played, total))
    }

    // Play next: the card shows at the credits (or 15 s before the end) and counts down while playing.
    val cue = remember(concert.id) {
        PlayNext.cueAt(songs, concert.playlist.indices.map { playedAcross(concert.playlist, it, 0.0) }, total)
    }
    var nextShown by remember { mutableStateOf(false) }
    var nextDismissed by remember { mutableStateOf(false) }
    var nextPlayedMs by remember { mutableLongStateOf(0L) }
    var nextGone by remember { mutableStateOf(false) }
    // Chosen after the player opens: read fresh by the clock and the end listener.
    val upNextNow by rememberUpdatedState(upNext)
    val playNextNow by rememberUpdatedState(onPlayNext)
    fun goNext() {
        if (nextGone) return
        nextGone = true
        finishedEarly = true
        total?.let { tracker.reachEnd(it) }
        player.pause()
        report()
        playNextNow()
    }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlayerError(e: PlaybackException) {
                // The TV was removed on the Mac: back to pairing rather than a raw error.
                val http = generateSequence(e.cause) { it.cause }.filterIsInstance<androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException>().firstOrNull()
                if (http?.responseCode == 401) return onUnpaired()
                error = listOfNotNull(e.errorCodeName, e.cause?.message).joinToString(" — ")
                android.util.Log.w("Player", "playback error: $error", e)
                val causes = generateSequence<Throwable>(e) { it.cause }.mapNotNull { it.message }.joinToString(" ")
                errorHint = when {
                    "OBJECT_PATH_NOT_FOUND" in causes || "OBJECT_NAME_NOT_FOUND" in causes || e.errorCode == PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND -> app.concertvault.tv.R.string.player_error_moved
                    "LOGON_FAILURE" in causes || "Login refused" in causes || "No login for" in causes -> app.concertvault.tv.R.string.player_error_login
                    e.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED || e.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ||
                        "ConnectException" in causes || "SocketTimeout" in causes -> app.concertvault.tv.R.string.player_error_unreachable
                    else -> null
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                playing = isPlaying
                // Paused (by any key, the remote's or the on-screen one): show the controls with the concert's details.
                if (!isPlaying && player.playbackState == Player.STATE_READY && !player.playWhenReady) controls = true
                if (!isPlaying && player.playbackState == Player.STATE_READY) report()
            }

            override fun onVideoSizeChanged(videoSize: androidx.media3.common.VideoSize) {
                if (videoSize.width > 0 && videoSize.height > 0) fileRatio = videoSize.width * videoSize.pixelWidthHeightRatio / videoSize.height
            }

            override fun onTracksChanged(tracks: Tracks) {
                audioOptions = audioOptionsOf(tracks)
                subtitleOptions = subtitleOptionsOf(tracks)
            }

            override fun onPlaybackStateChanged(state: Int) {
                // The end of the concert: save it (now watched) and go back to its page.
                if (state == Player.STATE_ENDED) {
                    if (onEnded == null && upNextNow != null && !nextDismissed) return goNext()
                    report()
                    (onEnded ?: onBack)()
                }
            }
        }
        val analytics = object : AnalyticsListener {
            override fun onAudioInputFormatChanged(eventTime: AnalyticsListener.EventTime, format: Format, decoderReuseEvaluation: DecoderReuseEvaluation?) {
                audioIn = AudioIn(format.channelCount.takeIf { it > 0 }, format.sampleRate.takeIf { it > 0 })
            }

            override fun onVideoInputFormatChanged(eventTime: AnalyticsListener.EventTime, format: Format, decoderReuseEvaluation: DecoderReuseEvaluation?) {
                videoIn = VideoIn(format.width, format.height, format.frameRate.takeIf { it > 0 }, videoIn?.decoder)
            }

            override fun onVideoDecoderInitialized(eventTime: AnalyticsListener.EventTime, decoderName: String, initializedTimestampMs: Long, initializationDurationMs: Long) {
                videoIn = (videoIn ?: VideoIn(0, 0, null, null)).copy(decoder = decoderName)
            }

            override fun onDroppedVideoFrames(eventTime: AnalyticsListener.EventTime, count: Int, elapsedMs: Long) {
                droppedFrames += count
            }

            override fun onAudioDecoderInitialized(eventTime: AnalyticsListener.EventTime, decoderName: String, initializedTimestampMs: Long, initializationDurationMs: Long) {
                audioPath = "$decoded · $decoderName"
            }

            override fun onAudioTrackInitialized(eventTime: AnalyticsListener.EventTime, audioTrackConfig: AudioSink.AudioTrackConfig) {
                if (!Util.isEncodingLinearPcm(audioTrackConfig.encoding)) audioPath = passthrough
            }
        }
        player.addListener(listener)
        // The size may be known already (the listener comes after the player starts preparing).
        listener.onVideoSizeChanged(player.videoSize)
        player.addAnalyticsListener(analytics)
        onDispose {
            report()
            tracker.tick(player.currentMediaItemIndex, player.currentPosition / 1000.0, player.isPlaying, SystemClock.elapsedRealtime())
            tracker.finish()?.let(onSession)
            player.removeListener(listener)
            player.removeAnalyticsListener(analytics)
            player.release()
        }
    }

    LaunchedEffect(player) {
        while (true) {
            delay(15_000)
            if (player.isPlaying) report()
        }
    }

    // Clock: position for the bar and the current song; hide the controls after a while.
    val pausedListener by rememberUpdatedState(onPaused)
    DisposableEffect(player) { onDispose { pausedListener(null) } }
    var endReached by remember { mutableStateOf(false) }
    LaunchedEffect(player) {
        var pausedAt: Double? = null
        while (true) {
            val paused = !player.isPlaying && !player.playWhenReady && player.playbackState == Player.STATE_READY
            val at = if (paused) player.currentPosition / 1000.0 else null
            if (at != pausedAt) {
                pausedAt = at
                pausedListener(at)
            }
            position = player.currentPosition
            // A playlist's song: past its end (or into a later file), go on to the next entry.
            if (endAt != null && !endReached && (player.currentMediaItemIndex > endAt.fileIndex ||
                    (player.currentMediaItemIndex == endAt.fileIndex && player.currentPosition / 1000.0 >= endAt.seconds))) {
                endReached = true
                player.pause()
                (onEnded ?: onBack)()
            }
            duration = player.duration.takeIf { it > 0 } ?: ((concert.playlist.getOrNull(player.currentMediaItemIndex)?.durationSeconds ?: 0.0) * 1000).toLong()
            fileIndex = player.currentMediaItemIndex
            tracker.tick(fileIndex, position / 1000.0, player.isPlaying, SystemClock.elapsedRealtime())
            if (upNextNow != null && cue != null && !nextDismissed && !nextGone) {
                val across = playedAcross(concert.playlist, fileIndex, position / 1000.0)
                if (across >= cue) {
                    if (!nextShown) {
                        nextShown = true
                        nextPlayedMs = 0L
                    } else if (player.isPlaying) {
                        nextPlayedMs += 250
                        if (nextPlayedMs >= UP_NEXT_SECONDS * 1000L) goNext()
                    }
                } else if (nextShown) {
                    // Seeked back before the credits: the card goes, and comes again later.
                    nextShown = false
                }
            }
            if (controls && playing && System.currentTimeMillis() - lastInput > HIDE_AFTER_MS && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)) controls = false
            // The chapters / setlist panel closes after 10 s without a key, back to a clean picture.
            if (setlistOpen && System.currentTimeMillis() - lastInput > SETLIST_HIDE_AFTER_MS) {
                setlistOpen = false
                controls = false
            }
            delay(250)
        }
    }

    val current = songAt(songs, fileIndex, position / 1000.0)
    // One callback for the setlist's whole life: a new lambda each clock tick (250 ms) would rebuild
    // every row of the open panel.
    val pickSong = remember(player) {
        { song: Song ->
            player.seekTo(song.fileIndex, (song.startSeconds * 1000).toLong())
            player.play()
            setlistOpen = false
            controls = false
        }
    }
    // A new song while the picture is clean: show its name for as long as Settings says.
    LaunchedEffect(current?.number) {
        // A jump to another song cancels the last name's wait before it cleared: clear it here, or the
        // old name ("Intro") stays up for good when the new one isn't shown (controls open after a seek).
        toast = null
        if (songNameSeconds > 0 && current != null && !controls && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen) && position > 1500) {
            toast = current
            delay(songNameSeconds * 1000L)
            toast = null
        }
    }

    LaunchedEffect(flagNotice) {
        if (flagNotice != null) {
            delay(FLAG_NOTICE_MS)
            flagNotice = null
        }
    }

    /**
     * What the player saw, for the Mac's list: file, picture and decoder, sound and how it plays, where
     * playback is and any error. Lets a "won't play" or "sound" flag be looked into from the Mac.
     */
    fun flagDetail(): String {
        val file = concert.playlist.getOrNull(fileIndex)
        val sound = soundLabel(file?.audioCodec, audioIn?.channels ?: file?.audioChannels)
        return listOfNotNull(
            listOfNotNull(file?.container?.uppercase(), file?.videoCodec).joinToString(" ").ifBlank { null },
            videoIn?.takeIf { it.width > 0 }?.let { v -> listOfNotNull("${v.width}×${v.height}", v.decoder).joinToString(" ") },
            listOfNotNull(sound, audioIn?.sampleRate?.let { "${it / 1000} kHz" }).joinToString(" ").ifBlank { null },
            audioPath,
            "at ${clock(position / 1000.0)}" + (if (playing) "" else " (paused)"),
            droppedFrames.takeIf { it > 0 }?.let { "$it dropped frames" },
            error?.let { "error: $it" },
        ).joinToString(" · ").take(400)
    }

    /** Flags the concert for [reason], or takes that reason off, with where playback is (spec 010). */
    fun toggleFlag(reason: FlagReason) {
        val flag = reason.key !in flags
        val at = position / 1000.0
        val mark = ReviewMark(positionSeconds = at, song = songAt(songs, fileIndex, at)?.title, detail = flagDetail())
        val before = flags
        flags = if (flag) FlagReason.ordered(flags + reason.key) else flags - reason.key
        lastInput = System.currentTimeMillis()
        scope.launch {
            val ok = api.setFlag(concert.id, reason.key, flag, mark) is ApiResult.Ok
            if (!ok) flags = before
            flagNotice = FlagNotice(if (!ok) FlagNotice.Kind.Failed else if (flag) FlagNotice.Kind.Flagged else FlagNotice.Kind.Unflagged, reason)
        }
    }

    fun seekBy(ms: Long) {
        player.seekTo((player.currentPosition + ms).coerceIn(0L, (player.duration.takeIf { it > 0 } ?: Long.MAX_VALUE)))
        position = player.currentPosition
    }
    /** A quick press of Left/Right on the clean picture: 10 s back or on, right away, with a hint. */
    fun jump(direction: Int) {
        val ms = direction * SEEK_STEP_MS
        seekBy(ms)
        jumped = ms
        val tick = System.nanoTime()
        jumpTick = tick
        scope.launch {
            delay(JUMP_HINT_MS)
            if (jumpTick == tick) jumped = 0L
        }
    }
    fun jumpTo(song: Song) {
        player.seekTo(song.fileIndex, (song.startSeconds * 1000).toLong())
        player.play()
    }
    fun step(delta: Int) {
        onStepEntry?.let { return it(delta) }
        if (songs.isEmpty()) return seekBy(delta * 30_000L)
        val now = current
        val target = when {
            now == null -> songs.first()
            // "Previous" restarts the song unless it just began.
            delta < 0 && position / 1000.0 - now.startSeconds > 3 && now.fileIndex == fileIndex -> now
            else -> songs.getOrNull((now.number - 1) + delta) ?: return
        }
        jumpTo(target)
    }
    fun togglePlay() = if (player.isPlaying) player.pause() else player.play()

    fun commitScrub() {
        scrubTarget?.let { player.seekTo(it); position = it }
        scrubTarget = null
    }
    /** Moves the seek target; a held key ([repeat]) goes faster. Playback jumps 700 ms after the last press. */
    fun scrub(direction: Int, repeat: Int) {
        val step = when {
            repeat > 20 -> 120_000L
            repeat > 6 -> 30_000L
            else -> SEEK_STEP_MS
        }
        val limit = player.duration.takeIf { it > 0 } ?: Long.MAX_VALUE
        scrubTarget = ((scrubTarget ?: player.currentPosition) + direction * step).coerceIn(0L, limit)
        scrubStep = direction * step
        val tick = System.nanoTime()
        scrubTick = tick
        scope.launch {
            delay(700)
            if (scrubTick == tick) commitScrub()
        }
    }
    /**
     * Plays the same spot again from a fresh start of the file. Media3 1.9.0 crashes when a text track
     * that wasn't selected is selected later in the same playback, so a new subtitle track needs this.
     */
    fun reload() {
        val index = player.currentMediaItemIndex
        val at = player.currentPosition
        val items = (0 until player.mediaItemCount).map(player::getMediaItemAt)
        player.setMediaItems(items, index, at)
        // Only now (the old playback is gone): text tracks on, so the new one picks its subtitles.
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false).build()
        player.prepare()
    }

    /** The Subtitles panel: Off hides them; a track shows it (at once if it's the selected one, else after a reload). */
    fun chooseSubtitles(option: SubtitleOption?) {
        subtitlesOpen = false
        controls = false
        if (option == null) {
            subtitlesShown = false
            onSubtitleChoice(SubtitleChoice.OFF)
            return
        }
        onSubtitleChoice(option.signature)
        subtitlesShown = true
        if (option.selected) return
        selector.subtitles = SubtitleWant.Track(option.signature, null)
        reload()
    }

    /** Back undoes the last thing opened: a seek, the setlist, the Info panel, the controls; then leaves. */
    fun back() {
        when {
            scrubTarget != null -> scrubTarget = null
            setlistOpen -> setlistOpen = false
            audioOpen -> audioOpen = false
            subtitlesOpen -> subtitlesOpen = false
            flagOpen -> flagOpen = false
            shapeOpen -> shapeOpen = false
            stats -> stats = false
            controls -> controls = false
            nextShown && !nextDismissed -> {
                nextDismissed = true
                nextShown = false
            }
            else -> onBack()
        }
    }

    val root = remember { FocusRequester() }
    val bar = remember { FocusRequester() }
    val playPause = remember { FocusRequester() }
    LaunchedEffect(controls, setlistOpen, audioOpen, subtitlesOpen, flagOpen, shapeOpen) {
        if (!controls && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)) runCatching { root.requestFocus() }
        if (controls && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)) runCatching { bar.requestFocus() }
    }

    // Back from the screensaver over this paused concert: where it stopped, with Play ready (or playing on).
    LaunchedEffect(wake) {
        val w = wake ?: return@LaunchedEffect
        lastInput = System.currentTimeMillis()
        if (w.resume) {
            player.play()
        } else {
            controls = true
            withFrameNanos { }
            if (!(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)) runCatching { playPause.requestFocus() }
        }
    }

    // Fallback if a key ever reaches the activity instead of Compose; normally Back is handled below.
    BackHandler { back() }

    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black)
            .focusRequester(root)
            .focusable()
            .onPreviewKeyEvent { e ->
                // Back always works, whatever has focus: act on release, swallow the press.
                if (e.key == Key.Back || e.key == Key.Escape) {
                    if (e.type == KeyEventType.KeyUp) back()
                    return@onPreviewKeyEvent true
                }
                // Clean picture: a short press of Left/Right jumps 10 s back or on when released; holding it
                // scrubs as before. Songs are a step away with the remote's previous/next keys and the buttons.
                val sideways = e.key == Key.DirectionLeft || e.key == Key.DirectionRight
                if (sideways && (tapPending != 0 || (!controls && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)))) {
                    val direction = if (e.key == Key.DirectionRight) 1 else -1
                    when {
                        e.type == KeyEventType.KeyDown && e.nativeKeyEvent.repeatCount == 0 && tapPending == 0 -> tapPending = direction
                        e.type == KeyEventType.KeyDown && tapPending == direction -> {
                            // Held: scrub from the first repeat on.
                            controls = true
                            scrub(direction, e.nativeKeyEvent.repeatCount)
                        }
                        e.type == KeyEventType.KeyUp && tapPending == direction -> {
                            if (!controls) jump(direction)
                            tapPending = 0
                        }
                        e.type == KeyEventType.KeyUp -> tapPending = 0
                        else -> {}
                    }
                    lastInput = System.currentTimeMillis()
                    return@onPreviewKeyEvent true
                }
                // Up on the progress bar (nothing is above it): hide everything for a clean picture, paused or
                // not. Left/Right then jump 10 s, Up brings the controls back.
                if (e.key == Key.DirectionUp && barFocused && controls && scrubTarget == null && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)) {
                    if (e.type == KeyEventType.KeyDown) {
                        controls = false
                        stats = false
                    }
                    return@onPreviewKeyEvent true
                }
                if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                lastInput = System.currentTimeMillis()
                when (e.key) {
                    Key.MediaPlayPause, Key.MediaPlay, Key.MediaPause -> { togglePlay(); true }
                    Key.MediaFastForward -> { seekBy(30_000); controls = true; true }
                    Key.MediaRewind -> { seekBy(-30_000); controls = true; true }
                    Key.MediaNext -> { step(1); true }
                    Key.MediaPrevious -> { step(-1); true }
                    // Controls showing but nothing focused (e.g. keys pressed mid-fade): put focus on the bar.
                    else -> if (controls && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen) && !controlsFocused) {
                        runCatching { bar.requestFocus() }
                        true
                    } else if (controls || (setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)) false else when (e.key) {
                        Key.DirectionCenter, Key.Enter -> {
                            if (nextShown && !nextDismissed) goNext() else {
                                togglePlay()
                                controls = true
                            }
                            true
                        }
                        Key.DirectionLeft -> { controls = true; scrub(-1, e.nativeKeyEvent.repeatCount); true }
                        Key.DirectionRight -> { controls = true; scrub(1, e.nativeKeyEvent.repeatCount); true }
                        Key.DirectionUp -> { controls = true; details = true; true }
                        Key.DirectionDown -> { if (songs.isNotEmpty()) setlistOpen = true else controls = true; true }
                        else -> false
                    }
                }
            },
    ) {
        val boxRatio = shape.ratio ?: fileRatio
        if (concert.playlist.isEmpty()) {
            Text(stringResource(R.string.player_nothing), Modifier.align(Alignment.Center), style = MaterialTheme.typography.headlineSmall)
        } else {
            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        this.player = player
                        useController = false
                        isFocusable = false
                        descendantFocusability = android.view.ViewGroup.FOCUS_BLOCK_DESCENDANTS
                        keepScreenOn = true
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                    }
                },
                update = { view ->
                    // The box below has the picture's shape (the chosen one, else the file's) and the picture
                    // fills it. Automatic used to leave the shape to PlayerView, whose re-layout inside Compose
                    // could lag: a 4:3 video started stretched wide until a pause or skip redrew it.
                    view.resizeMode = if (boxRatio == null) AspectRatioFrameLayout.RESIZE_MODE_FIT else AspectRatioFrameLayout.RESIZE_MODE_FILL
                    // The video surface takes a new size only when the window next draws; with nothing else
                    // changing on screen it kept the old one (1920 wide) until a pause showed the controls.
                    if (view.getTag(R.id.player_box_ratio) != boxRatio) {
                        view.setTag(R.id.player_box_ratio, boxRatio)
                        val redraw = Runnable {
                            view.videoSurfaceView?.requestLayout()
                            view.videoSurfaceView?.invalidate()
                            view.invalidate()
                        }
                        view.post(redraw)
                        view.postDelayed(redraw, 300)
                    }
                    view.subtitleView?.let { sv ->
                        sv.applyLook(subtitles, subtitleFont, lifted = controls)
                        sv.visibility = if (subtitlesShown) android.view.View.VISIBLE else android.view.View.GONE
                    }
                },
                modifier = boxRatio?.let { Modifier.fillMaxSize().wrapContentSize(Alignment.Center).aspectRatio(it) } ?: Modifier.fillMaxSize(),
            )
        }

        // Controls: title at the top left, transport and progress at the bottom.
        AnimatedVisibility(controls || (setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen), enter = fadeIn(), exit = fadeOut()) {
            Box(Modifier.fillMaxSize()) {
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.7f), 0.35f to Color.Transparent, 0.6f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.85f))))
                // Paused, or details asked for with Up: dim the picture from the left so the details read.
                AnimatedVisibility(!playing || details, enter = fadeIn(), exit = fadeOut()) {
                    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Color.Black.copy(alpha = 0.75f), 0.55f to Color.Black.copy(alpha = 0.25f), 1f to Color.Transparent)))
                }
                Column(Modifier.align(Alignment.TopStart).padding(start = 40.dp, top = 28.dp).width(520.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    queueLabel?.let { Text(it, style = MaterialTheme.typography.labelLarge, color = Color.White.copy(alpha = 0.75f), maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    BandTitle(concert.artist, concert.logo, maxWidth = 300.dp, maxHeight = 90.dp)
                    concert.show?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    current?.let {
                        Text(
                            stringResource(if (concert.film) R.string.player_now_chapter else R.string.player_now_playing, it.title, it.number, songs.size),
                            style = MaterialTheme.typography.bodyMedium.copy(shadow = androidx.compose.ui.graphics.Shadow(Color.Black, blurRadius = 8f)),
                            color = Color.White.copy(alpha = 0.85f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    // Paused, or Up while playing: when and where, the picture and sound, and the plot.
                    AnimatedVisibility((!playing || details) && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen), enter = fadeIn(), exit = fadeOut()) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
                            if (concert.metaLine.isNotBlank()) Text(concert.metaLine, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.8f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                concert.quality?.let { ResolutionChip(it) }
                                if (concert.subtitles) OutlineChip(stringResource(R.string.closed_captions))
                                concert.soundLabel?.let { OutlineChip(it) }
                                durationLabel(concert.durationSeconds)?.let { Chip(it) }
                            }
                            concert.plot?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.85f), maxLines = 4, overflow = TextOverflow.Ellipsis) }
                        }
                    }
                }
                if (!(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)) {
                    Column(
                        Modifier.align(Alignment.BottomStart).fillMaxWidth().onFocusChanged { controlsFocused = it.hasFocus }.padding(horizontal = 40.dp, vertical = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        val shown = scrubTarget ?: position
                        val fileSongs = songs.filter { it.fileIndex == fileIndex }
                        SeekBar(
                            position = shown,
                            duration = duration,
                            starts = fileSongs.map { (it.startSeconds * 1000).toLong() },
                            preview = scrubTarget?.let { t ->
                                val song = songAt(songs, fileIndex, t / 1000.0)
                                listOfNotNull(clock(t / 1000.0), song?.title).joinToString(" · ")
                            },
                            step = scrubTarget?.let { scrubStep } ?: 0L,
                            modifier = Modifier.focusRequester(bar).focusProperties { down = playPause }.onFocusChanged { barFocused = it.hasFocus },
                            onScrub = { dir, repeat -> scrub(dir, repeat); lastInput = System.currentTimeMillis() },
                            onSelect = { if (scrubTarget != null) commitScrub() else togglePlay() },
                        )
                        // Under the bar, YouTube-style glass pills: playback (previous, play, next), the time, the
                        // current song; on the right one pill holding the view buttons.
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            // Playback on the left: previous song, play/pause, next song.
                            GlassPill {
                                if (songs.isNotEmpty()) IconControl(Icons.Previous, stringResource(R.string.player_previous_song), Modifier.focusProperties { up = bar }.stopAt(Key.DirectionLeft)) { step(-1) }
                                IconControl(
                                    if (playing) Icons.Pause else Icons.Play,
                                    stringResource(if (playing) R.string.player_pause else R.string.play),
                                    Modifier.focusRequester(playPause).focusProperties { up = bar }.let { if (songs.isEmpty()) it.stopAt(Key.DirectionLeft) else it },
                                ) { togglePlay() }
                                if (songs.isNotEmpty()) IconControl(Icons.Next, stringResource(R.string.player_next_song), Modifier.focusProperties { up = bar }) { step(1) }
                            }
                            GlassPill {
                                Text(
                                    clock(shown / 1000.0) + " / " + clock(duration / 1000.0),
                                    style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
                                    color = Color.White,
                                    modifier = Modifier.padding(horizontal = 12.dp),
                                )
                            }
                            val playingSong = songAt(songs, fileIndex, shown / 1000.0)
                            if (playingSong != null) SongPill(playingSong.title) { setlistOpen = true }
                            Box(Modifier.weight(1f))
                            GlassPill {
                                if (songs.isNotEmpty()) IconControl(Icons.Setlist, stringResource(if (concert.film) R.string.chapters else R.string.setlist)) { setlistOpen = true }
                                if (audioOptions.size > 1) IconControl(Icons.Audio, stringResource(R.string.player_audio)) { audioOpen = true }
                                if (subtitleOptions.isNotEmpty()) {
                                    IconControl(Icons.Subtitles, stringResource(R.string.player_subtitles), selected = subtitlesShown && subtitleOptions.any { it.selected }) { subtitlesOpen = true }
                                }
                                if (concert.mediaType == "video") {
                                    IconControl(Icons.Ratio, stringResource(R.string.player_shape), selected = shape != PictureShape.Auto) { shapeOpen = true }
                                }
                                if (concert.mediaType == "video") {
                                    IconControl(Icons.Flag, stringResource(if (flags.isEmpty()) R.string.player_flag else R.string.player_flagged), selected = flags.isNotEmpty()) { flagOpen = true }
                                }
                                // The last button: Right stops here instead of wrapping round to the first.
                                IconControl(Icons.Info, stringResource(R.string.player_stats), Modifier.stopAt(Key.DirectionRight), selected = stats) { stats = !stats }
                            }
                        }
                    }
                }
            }
        }

        // Setlist panel on the right; the picture keeps playing beside it.
        AnimatedVisibility(
            setlistOpen,
            modifier = Modifier.align(Alignment.CenterEnd),
            enter = slideInHorizontally { it / 3 } + fadeIn(),
            exit = slideOutHorizontally { it / 3 } + fadeOut(),
        ) {
            SetlistPanel(songs = songs, files = concert.playlist, currentNumber = current?.number, title = stringResource(if (concert.film) R.string.chapters else R.string.setlist), onHold = if (concert.film) null else onSaveSong, onPick = pickSong)
        }

        // Audio tracks, on the right like the setlist.
        AnimatedVisibility(
            audioOpen,
            modifier = Modifier.align(Alignment.CenterEnd),
            enter = slideInHorizontally { it / 3 } + fadeIn(),
            exit = slideOutHorizontally { it / 3 } + fadeOut(),
        ) {
            AudioPanel(
                options = audioOptions,
                chosen = audioChosen,
                onPick = { option ->
                    selector.remembered = option?.signature
                    audioChosen = option?.signature
                    player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().apply {
                        if (option == null) clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                        else setOverrideForType(TrackSelectionOverride(option.group, option.index))
                    }.build()
                    onAudioChoice(option?.signature)
                    audioOpen = false
                    controls = false
                },
            )
        }

        // Subtitles, on the right like the audio tracks (spec 014).
        AnimatedVisibility(
            subtitlesOpen,
            modifier = Modifier.align(Alignment.CenterEnd),
            enter = slideInHorizontally { it / 3 } + fadeIn(),
            exit = slideOutHorizontally { it / 3 } + fadeOut(),
        ) {
            SubtitlePanel(options = subtitleOptions, shown = subtitlesShown, onPick = ::chooseSubtitles)
        }

        // Picture shape, on the right like the audio tracks.
        AnimatedVisibility(
            shapeOpen,
            modifier = Modifier.align(Alignment.CenterEnd),
            enter = slideInHorizontally { it / 3 } + fadeIn(),
            exit = slideOutHorizontally { it / 3 } + fadeOut(),
        ) {
            ShapePanel(
                chosen = shape,
                fileShape = fileRatio?.let { PictureShape.describe(it) },
                onPick = { picked ->
                    shape = picked
                    onShapeChoice(picked.takeIf { it != PictureShape.Auto }?.name)
                    shapeOpen = false
                    controls = false
                },
            )
        }

        // What's wrong: the reasons to flag, on the right like the audio tracks (spec 010).
        AnimatedVisibility(
            flagOpen,
            modifier = Modifier.align(Alignment.CenterEnd),
            enter = slideInHorizontally { it / 3 } + fadeIn(),
            exit = slideOutHorizontally { it / 3 } + fadeOut(),
        ) {
            FlagPanel(flagged = flags, film = concert.film, onPick = ::toggleFlag)
        }

        // "Sound problem flagged" after a reason is picked, above the controls (spec 010).
        // Top right; at the foot of the flag panel while it is open, clear of its title.
        AnimatedVisibility(flagNotice != null, modifier = Modifier.align(if (flagOpen) Alignment.BottomEnd else Alignment.TopEnd), enter = fadeIn(), exit = fadeOut()) {
            flagNotice?.let { notice ->
                Row(
                    Modifier.padding(top = 32.dp, end = 48.dp, bottom = if (flagOpen) 48.dp else 0.dp).background(Color.Black.copy(alpha = 0.72f), RoundedCornerShape(24.dp)).padding(horizontal = 18.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Flag, contentDescription = null, tint = if (notice.kind == FlagNotice.Kind.Failed) Palette.Error else Palette.Accent, modifier = Modifier.size(18.dp))
                    val reason = stringResource(flagLabel(notice.reason))
                    Text(
                        when (notice.kind) {
                            FlagNotice.Kind.Flagged -> stringResource(R.string.player_flagged_reason, reason)
                            FlagNotice.Kind.Unflagged -> stringResource(R.string.player_unflagged_reason, reason)
                            FlagNotice.Kind.Failed -> stringResource(R.string.player_chapters_flag_failed)
                        },
                        style = MaterialTheme.typography.titleSmall,
                        color = Color.White,
                    )
                }
            }
        }

        // A quick jump: "−10 s" on the left or "+10 s" on the right, added up over quick presses.
        val jumpShown = jumped != 0L && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen)
        AnimatedVisibility(jumpShown && jumped < 0, modifier = Modifier.align(Alignment.CenterStart), enter = fadeIn(), exit = fadeOut()) {
            JumpHint(stringResource(R.string.player_jump_back, -jumped / 1000), Modifier.padding(start = 72.dp))
        }
        AnimatedVisibility(jumpShown && jumped > 0, modifier = Modifier.align(Alignment.CenterEnd), enter = fadeIn(), exit = fadeOut()) {
            JumpHint(stringResource(R.string.player_jump_forward, jumped / 1000), Modifier.padding(end = 72.dp))
        }

        // The song that just started, while the controls are hidden.
        AnimatedVisibility(
            nextShown && !nextDismissed && upNext != null && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen),
            modifier = Modifier.align(Alignment.BottomEnd).padding(end = 40.dp, bottom = if (controls) 130.dp else 40.dp),
            enter = fadeIn() + slideInHorizontally { it / 3 },
            exit = fadeOut(),
        ) {
            upNext?.let { next ->
                val left = UP_NEXT_SECONDS - (nextPlayedMs / 1000).toInt()
                UpNextCard(next, left.coerceAtLeast(0), 1f - nextPlayedMs / (UP_NEXT_SECONDS * 1000f))
            }
        }
        AnimatedVisibility(toast != null && !controls && !(setlistOpen || audioOpen || subtitlesOpen || flagOpen || shapeOpen), modifier = Modifier.align(Alignment.BottomStart), enter = fadeIn(), exit = fadeOut()) {
            toast?.let {
                Row(
                    Modifier.padding(32.dp).background(Color.Black.copy(alpha = 0.65f), RoundedCornerShape(24.dp)).padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Setlist, contentDescription = null, tint = Palette.Accent, modifier = Modifier.size(18.dp))
                    Text(it.title, style = MaterialTheme.typography.titleSmall, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }

        // File information: where the file is, what it is and how it plays (the Info button), off by default.
        AnimatedVisibility(
            stats,
            modifier = Modifier.align(Alignment.TopEnd),
            enter = slideInHorizontally { it / 3 } + fadeIn(),
            exit = slideOutHorizontally { it / 3 } + fadeOut(),
        ) {
            val file = concert.playlist.getOrNull(fileIndex)
            InfoPanel(
                file = file,
                url = api.resolve(file?.url ?: ""),
                serverName = serverName,
                video = videoIn,
                audio = audioIn,
                audioPath = audioPath,
                // Re-read with each position tick (every 250 ms).
                buffered = position.let { player.totalBufferedDuration / 1000 },
                dropped = droppedFrames,
                error = error,
            )
        }
        if (!stats && error != null) {
            Text(
                errorHint?.let { stringResource(it) } ?: stringResource(R.string.player_error, error.orEmpty()),
                style = MaterialTheme.typography.labelMedium,
                color = Palette.Error,
                modifier = Modifier.align(Alignment.TopEnd).padding(24.dp).background(Color.Black.copy(alpha = 0.7f), RoundedCornerShape(8.dp)).padding(12.dp),
            )
        }
    }
}

/** "17.1 GB", "850 MB": decimal units, as Finder shows file sizes. */
private fun fileSize(bytes: Long): String = when {
    bytes >= 1_000_000_000L -> "%.1f GB".format(java.util.Locale.ROOT, bytes / 1e9)
    bytes >= 1_000_000L -> "%.0f MB".format(java.util.Locale.ROOT, bytes / 1e6)
    else -> "%.0f KB".format(java.util.Locale.ROOT, bytes / 1e3)
}

/** The picture as the decoder gets it. */
private data class VideoIn(val width: Int, val height: Int, val fps: Float?, val decoder: String?)

/** The sound as the decoder (or the receiver) gets it. */
private data class AudioIn(val channels: Int?, val sampleRate: Int?)

private val VIDEO_CODECS = mapOf("h264" to "H.264", "hevc" to "HEVC", "mpeg2video" to "MPEG-2", "mpeg4" to "MPEG-4", "av1" to "AV1", "vp9" to "VP9")

/**
 * The Info button's panel, on the right like the setlist: a title, then labelled rows (label above
 * value) in two groups, the file (where it comes from, its name and folder, container) and how it
 * plays (picture, frame rate, sound, sound output, buffer and dropped frames). Short values pair up.
 */
@Composable
private fun InfoPanel(
    file: PlayableFile?,
    url: String,
    serverName: (String) -> String?,
    video: VideoIn?,
    audio: AudioIn?,
    audioPath: String?,
    buffered: Long,
    dropped: Int,
    error: String?,
) {
    val uri = remember(url) { android.net.Uri.parse(url) }
    val smb = uri.scheme.equals("smb", ignoreCase = true)
    val segments = uri.pathSegments.orEmpty()
    Column(
        // A third of the screen, as tall as its rows, top right: clear of the screen edge and of the
        // controls bar underneath.
        Modifier
            .padding(top = 32.dp, end = 48.dp, bottom = 100.dp)
            .width(300.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(Color.Black.copy(alpha = 0.72f))
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(stringResource(R.string.player_info_title), style = MaterialTheme.typography.titleMedium, color = Color.White)
        error?.let { Text(stringResource(R.string.player_error, it), style = MaterialTheme.typography.bodySmall, color = Palette.Error) }

        // Where it comes from.
        InfoLabel(stringResource(R.string.player_info_source)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                val icon = when {
                    smb -> Icons.Nas
                    uri.scheme.equals("file", ignoreCase = true) -> Icons.Folder
                    else -> Icons.Computer
                }
                Box(Modifier.size(24.dp).background(Color.White.copy(alpha = 0.14f), RoundedCornerShape(6.dp)), contentAlignment = Alignment.Center) {
                    Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                }
                val name = when {
                    smb -> serverName(uri.host.orEmpty()) ?: uri.host.orEmpty()
                    uri.scheme.equals("file", ignoreCase = true) -> stringResource(R.string.player_source_local)
                    else -> stringResource(R.string.player_source_mac)
                }
                InfoValue(name)
            }
        }
        if (smb && segments.isNotEmpty()) {
            InfoRow(stringResource(R.string.player_info_file), segments.last())
            if (segments.size > 1) InfoRow(stringResource(R.string.player_info_folder), segments.dropLast(1).joinToString("/"))
        }

        // How it plays.
        InfoPair(
            stringResource(R.string.player_info_format) to listOfNotNull(file?.container?.uppercase(), file?.videoCodec?.let { VIDEO_CODECS[it] ?: it.uppercase() }).joinToString(" · ").ifBlank { null },
            stringResource(R.string.player_info_picture) to video?.takeIf { it.width > 0 }?.let { "${it.width}×${it.height}" },
        )
        file?.bytes?.takeIf { it > 0 }?.let { InfoRow(stringResource(R.string.player_info_size), fileSize(it)) }
        InfoPair(
            stringResource(R.string.player_info_frame_rate) to video?.fps?.let { "%.3f fps".format(it) },
            stringResource(R.string.player_info_sound) to (soundLabel(file?.audioCodec, audio?.channels ?: file?.audioChannels)?.let { s ->
                listOfNotNull(s, audio?.sampleRate?.let { "%.1f kHz".format(it / 1000.0).replace(".0 kHz", " kHz") }).joinToString(" · ")
            }),
        )
        audioPath?.let { InfoRow(stringResource(R.string.player_info_output), it) }
        InfoPair(
            stringResource(R.string.player_info_buffered) to "$buffered s",
            stringResource(R.string.player_info_dropped) to dropped.toString(),
        )
        video?.decoder?.let { InfoRow(stringResource(R.string.player_info_decoder), it, small = true) }
    }
}

@Composable
private fun InfoLabel(label: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted)
        content()
    }
}

@Composable
private fun InfoValue(value: String, small: Boolean = false) {
    Text(value, style = if (small) MaterialTheme.typography.bodySmall else MaterialTheme.typography.bodyMedium, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
}

@Composable
private fun InfoRow(label: String, value: String, small: Boolean = false) = InfoLabel(label) { InfoValue(value, small) }

/** Two short rows side by side; a missing value leaves its half empty (or the row out, when both are). */
@Composable
private fun InfoPair(left: Pair<String, String?>, right: Pair<String, String?>) {
    val shown = listOf(left, right).mapNotNull { (label, value) -> value?.let { label to it } }
    // One of the two unknown (e.g. no frame rate yet): the other takes the whole row, no gap beside it.
    shown.singleOrNull()?.let { (label, value) -> return InfoRow(label, value) }
    if (shown.isEmpty()) return
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        for ((label, value) in shown) Box(Modifier.weight(1f)) { InfoRow(label, value) }
    }
}

private val Glass = Color.Black.copy(alpha = 0.42f)

/** A dark translucent pill grouping controls, as under YouTube's progress bar. */
@Composable
internal fun GlassPill(content: @Composable () -> Unit) {
    Row(
        Modifier.height(40.dp).background(Glass, RoundedCornerShape(50)).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) { content() }
}

private data class FlagNotice(val kind: Kind, val reason: FlagReason) {
    enum class Kind { Flagged, Unflagged, Failed }
}

/** The name of a reason, as the panel and the confirmation show it. */
fun flagLabel(reason: FlagReason): Int = when (reason) {
    FlagReason.Chapters -> R.string.flag_chapters
    FlagReason.Playback -> R.string.flag_playback
    FlagReason.Sound -> R.string.flag_sound
    FlagReason.Picture -> R.string.flag_picture
    FlagReason.Subtitles -> R.string.flag_subtitles
    FlagReason.Info -> R.string.flag_info
}

private fun flagHint(reason: FlagReason, film: Boolean): Int = when (reason) {
    FlagReason.Chapters -> if (film) R.string.flag_chapters_hint_film else R.string.flag_chapters_hint
    FlagReason.Playback -> R.string.flag_playback_hint
    FlagReason.Sound -> R.string.flag_sound_hint
    FlagReason.Picture -> R.string.flag_picture_hint
    FlagReason.Subtitles -> R.string.flag_subtitles_hint
    FlagReason.Info -> R.string.flag_info_hint
}

/**
 * The Flag button's panel: what's wrong, one row per reason with a line saying what it covers; OK flags
 * it (marked, sent to the Mac with where playback is) or takes it off again. Several can be flagged.
 */
@Composable
private fun FlagPanel(flagged: List<String>, film: Boolean, onPick: (FlagReason) -> Unit) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(
        Modifier
            .fillMaxHeight()
            .width(420.dp)
            .padding(vertical = 16.dp, horizontal = 16.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(Color.Black.copy(alpha = 0.62f))
            .padding(vertical = 12.dp, horizontal = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(stringResource(R.string.player_flag_title), style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
        FlagReason.entries.forEachIndexed { i, r ->
            AudioRow(
                stringResource(flagLabel(r)),
                stringResource(flagHint(r, film)),
                marked = r.key in flagged,
                if (i == 0) Modifier.focusRequester(first) else Modifier,
            ) { onPick(r) }
        }
        Text(stringResource(R.string.player_flag_note), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.55f), modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
    }
}

/** How long the "+10 s" hint stays after the last quick jump. */
private const val JUMP_HINT_MS = 900L

@Composable
private fun JumpHint(label: String, modifier: Modifier = Modifier) {
    Text(
        label,
        style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
        color = Color.White,
        modifier = modifier.background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(50)).padding(horizontal = 18.dp, vertical = 10.dp),
    )
}

/** Swallows [key] here, so focus doesn't wrap round from the end of a row to its other end. */
internal fun Modifier.stopAt(key: Key) = onKeyEvent { it.key == key }

private const val FLAG_NOTICE_MS = 4_000L

/** A bare icon inside a [GlassPill]; focus fills it white. [selected] keeps a faint fill (Stats on). */
@Composable
internal fun IconControl(icon: ImageVector, label: String, modifier: Modifier = Modifier, selected: Boolean = false, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = modifier.size(32.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Color.White.copy(alpha = 0.12f) else Color.Transparent,
            focusedContainerColor = Color.White.copy(alpha = 0.26f),
            contentColor = Color.White,
            focusedContentColor = Color.White,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = label, modifier = Modifier.size(18.dp))
        }
    }
}

/**
 * Progress split into one segment per song (YouTube-style chapters). Focused: taller, the current
 * segment taller still, with a thumb; Left/Right move the seek target ([preview] shows its time and
 * song above the thumb, with how much it just moved beside it: before going back, after going on); OK plays/pauses or confirms the seek.
 */
@Composable
internal fun SeekBar(
    position: Long,
    duration: Long,
    starts: List<Long>,
    preview: String?,
    /** The last move of the target in ms ("+10 s" / "−10 s" beside [preview]); 0 = none. */
    step: Long = 0L,
    modifier: Modifier = Modifier,
    onScrub: (direction: Int, repeat: Int) -> Unit,
    onSelect: () -> Unit,
) {
    var focused by remember { mutableStateOf(false) }
    val fraction = if (duration > 0) (position.toFloat() / duration).coerceIn(0f, 1f) else 0f
    // Segment edges in ms: [0, s1), [s1, s2) … [sn, duration].
    val edges = remember(starts, duration) { (listOf(0L) + starts.filter { it in 1 until duration } + listOf(duration)).distinct().sorted() }
    // The dot: small while the bar is picked, bigger while Left/Right move it (a seek preview shows).
    val dot by androidx.compose.animation.core.animateDpAsState(if (preview != null) 7.dp else 4.dp, label = "seekDot")

    BoxWithConstraints(modifier.fillMaxWidth().height(if (preview != null) 56.dp else 18.dp)) {
        val width = maxWidth
        if (preview != null) {
            // One row above the thumb, kept on screen: the time (and song) centred on it, the step on
            // the side it moved to ("−10 s" before it, "+10 s" after it).
            val side = 84.dp
            val bubbleWidth = 220.dp
            val rowWidth = bubbleWidth + side * 2
            val x = (width * fraction - rowWidth / 2).coerceIn(-side, width - rowWidth + side)
            val label = if (step == 0L) null else stringResource(if (step > 0) R.string.player_jump_forward else R.string.player_jump_back, kotlin.math.abs(step) / 1000)
            Box(Modifier.offset(x = x).width(rowWidth), contentAlignment = Alignment.Center) {
                // The chip on both sides, the unused one invisible, so the time stays centred on the thumb.
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (label != null) StepChip(label, Modifier.graphicsLayer { alpha = if (step < 0) 1f else 0f })
                    Text(
                        preview,
                        style = MaterialTheme.typography.labelLarge,
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.widthIn(max = bubbleWidth).background(Color.Black.copy(alpha = 0.75f), RoundedCornerShape(8.dp)).padding(horizontal = 10.dp, vertical = 5.dp),
                    )
                    if (label != null) StepChip(label, Modifier.graphicsLayer { alpha = if (step > 0) 1f else 0f })
                }
            }
        }
        Canvas(
            Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .height(18.dp)
                .onFocusChanged { focused = it.isFocused }
                .focusable()
                .onKeyEvent {
                    if (it.type != KeyEventType.KeyDown) return@onKeyEvent false
                    when (it.key) {
                        Key.DirectionLeft -> { onScrub(-1, it.nativeKeyEvent.repeatCount); true }
                        Key.DirectionRight -> { onScrub(1, it.nativeKeyEvent.repeatCount); true }
                        Key.DirectionCenter, Key.Enter -> { onSelect(); true }
                        else -> false
                    }
                },
        ) {
            if (duration <= 0) return@Canvas
            val gap = if (edges.size > 2) 3.dp.toPx() else 0f
            val base = if (focused) 1.5.dp.toPx() else 1.dp.toPx()
            val playedX = size.width * fraction
            for (i in 0 until edges.size - 1) {
                val x0 = size.width * edges[i] / duration
                val x1 = size.width * edges[i + 1] / duration - gap
                if (x1 <= x0) continue
                val current = playedX >= x0 && playedX < x1 + gap
                val h = if (focused && current) base * 1.6f else base
                val top = (size.height - h) / 2
                val radius = CornerRadius(h / 2)
                drawRoundRect(Color.White.copy(alpha = 0.3f), Offset(x0, top), Size(x1 - x0, h), radius)
                val filled = (playedX.coerceIn(x0, x1) - x0)
                if (filled > 0) drawRoundRect(Palette.Progress, Offset(x0, top), Size(filled, h), radius)
            }
            if (focused) drawCircle(Palette.Progress, radius = dot.toPx(), center = Offset(playedX, size.height / 2))
        }
    }
}

/** How far a seek step moved ("+10 s"), beside the time above the progress bar. */
@Composable
private fun StepChip(label: String, modifier: Modifier = Modifier) {
    Text(
        label,
        style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
        color = Color.White,
        maxLines = 1,
        modifier = modifier.background(Palette.Progress, RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 5.dp),
    )
}

/** The current song as a pill under the bar ("Animal ›"); OK opens the setlist. */
@Composable
private fun SongPill(title: String, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = Modifier.height(40.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Glass,
            focusedContainerColor = Color.White.copy(alpha = 0.26f),
            contentColor = Color.White,
            focusedContentColor = Color.White,
        ),
    ) {
        Row(Modifier.fillMaxHeight().padding(start = 16.dp, end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            // A title too long for the pill slides slowly while the controls are up.
            Text(title, style = MaterialTheme.typography.labelLarge, maxLines = 1, modifier = Modifier.widthIn(max = 300.dp).slowMarquee())
            Icon(Icons.ChevronRight, contentDescription = null, modifier = Modifier.padding(start = 4.dp).size(16.dp))
        }
    }
}

/**
 * Slides text that doesn't fit, slowly enough to read: a pause, then it scrolls through and starts
 * again after a gap. Text that fits stays still.
 */
private fun Modifier.slowMarquee(): Modifier =
    basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1_200, repeatDelayMillis = 2_000, spacing = MarqueeSpacing(40.dp), velocity = 28.dp)

/** The songs, with the current one marked; OK on a song plays from there. */
/** Fastest a held Up/Down steps through the setlist. */
private const val HELD_STEP_MS = 110L

@Composable
private fun SetlistPanel(songs: List<Song>, files: List<PlayableFile>, currentNumber: Int?, title: String, onHold: ((Song) -> Unit)? = null, onPick: (Song) -> Unit) {
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = ((currentNumber ?: 1) - 3).coerceAtLeast(0))
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    // Start times across the whole concert, worked out once (so a one-file-per-song folder still reads
    // 0:00, 4:12, …).
    val starts = remember(songs, files) {
        val offsets = files.runningFold(0.0) { acc, f -> acc + (f.durationSeconds ?: 0.0) }
        songs.map { (offsets.getOrNull(it.fileIndex) ?: 0.0) + it.startSeconds }
    }
    // A held Up/Down moves at most ~9 rows a second, so the list never falls behind the remote.
    var lastStep by remember { mutableLongStateOf(0L) }

    Column(
        Modifier
            .fillMaxHeight()
            .width(420.dp)
            .padding(vertical = 16.dp, horizontal = 16.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(Color.Black.copy(alpha = 0.62f))
            .padding(vertical = 12.dp),
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
        LazyColumn(
            state = listState,
            modifier = Modifier.onPreviewKeyEvent { e ->
                val vertical = e.key == Key.DirectionDown || e.key == Key.DirectionUp
                if (!vertical || e.type != KeyEventType.KeyDown || e.nativeKeyEvent.repeatCount == 0) return@onPreviewKeyEvent false
                val now = android.os.SystemClock.uptimeMillis()
                if (now - lastStep < HELD_STEP_MS) true else { lastStep = now; false }
            },
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            itemsIndexed(songs, key = { _, s -> s.number }) { i, song ->
                val isCurrent = song.number == currentNumber
                val start = starts[i]
                var focused by remember { mutableStateOf(false) }
                Surface(
                    onClick = { onPick(song) },
                    onLongClick = onHold?.let { h -> { h(song) } },
                    modifier = (if (isCurrent || (currentNumber == null && song.number == 1)) Modifier.focusRequester(first) else Modifier)
                        .onFocusChanged { focused = it.isFocused },
                    shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
                    colors = ClickableSurfaceDefaults.colors(
                        // Focus is a slightly lighter row, not a white one; the playing song a fainter one.
                        containerColor = if (isCurrent) Color.White.copy(alpha = 0.07f) else Color.Transparent,
                        focusedContainerColor = Color.White.copy(alpha = 0.16f),
                        contentColor = Color.White,
                        focusedContentColor = Color.White,
                    ),
                ) {
                    // Medium-weight titles and dimmed fixed-width numbers read crisper on a TV than regular text.
                    val dim = LocalContentColor.current.copy(alpha = 0.55f)
                    val numbers = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum", fontSize = 11.sp)
                    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("${song.number}", style = numbers, color = dim, modifier = Modifier.width(18.dp))
                        // The row the remote is on slides a title too long to fit; the others end in "…".
                        Text(
                            song.title,
                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 11.5.sp),
                            maxLines = 1,
                            overflow = if (focused) TextOverflow.Clip else TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f).then(if (focused) Modifier.slowMarquee() else Modifier),
                        )
                        if (isCurrent) {
                            Text(
                                stringResource(R.string.player_current),
                                style = MaterialTheme.typography.labelSmall,
                                color = Color.White,
                                modifier = Modifier.background(Palette.Progress, RoundedCornerShape(6.dp)).padding(horizontal = 7.dp, vertical = 2.dp),
                            )
                        }
                        Text(clock(start), style = numbers, color = dim)
                    }
                }
            }
        }
    }
}

/** One playable audio track of the current file. */
data class AudioOption(val group: TrackGroup, val index: Int, val label: String, val signature: String, val selected: Boolean)

@OptIn(UnstableApi::class)
private fun audioOptionsOf(tracks: Tracks): List<AudioOption> {
    val out = mutableListOf<AudioOption>()
    for (g in tracks.groups) {
        if (g.type != C.TRACK_TYPE_AUDIO) continue
        for (i in 0 until g.length) {
            if (!g.isTrackSupported(i)) continue
            val f = g.getTrackFormat(i)
            out += AudioOption(g.mediaTrackGroup, i, AudioChoice.label(f).ifBlank { "Track ${out.size + 1}" }, AudioChoice.signature(f), g.isTrackSelected(i))
        }
    }
    // Two tracks that read the same get a number, so they can be told apart.
    val counts = out.groupingBy { it.label }.eachCount()
    val seen = HashMap<String, Int>()
    return out.map { o -> if ((counts[o.label] ?: 0) > 1) o.copy(label = "${o.label} (${seen.merge(o.label, 1, Int::plus)})") else o }
}

/** One subtitle track of the current file (spec 014). */
data class SubtitleOption(val label: String, val signature: String, val selected: Boolean)

@OptIn(UnstableApi::class)
private fun subtitleOptionsOf(tracks: Tracks): List<SubtitleOption> {
    val out = mutableListOf<SubtitleOption>()
    for (g in tracks.groups) {
        if (g.type != C.TRACK_TYPE_TEXT) continue
        for (i in 0 until g.length) {
            if (!g.isTrackSupported(i)) continue
            val f = g.getTrackFormat(i)
            out += SubtitleOption(SubtitleChoice.label(f, out.size + 1), SubtitleChoice.signature(f), g.isTrackSelected(i))
        }
    }
    return out
}

/** Subtitles: Off first, then each track of the file, the one on screen marked. */
@Composable
private fun SubtitlePanel(options: List<SubtitleOption>, shown: Boolean, onPick: (SubtitleOption?) -> Unit) {
    val first = remember { FocusRequester() }
    val showing = options.indexOfFirst { shown && it.selected }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = (showing - 3).coerceAtLeast(0))
    Column(
        Modifier
            .fillMaxHeight()
            .width(420.dp)
            .padding(vertical = 16.dp, horizontal = 16.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(Color.Black.copy(alpha = 0.62f))
            .padding(vertical = 12.dp, horizontal = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(stringResource(R.string.player_subtitles), style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
        AudioRow(stringResource(R.string.player_subtitles_off), null, marked = showing < 0, if (showing < 0) Modifier.focusRequester(first) else Modifier) { onPick(null) }
        // A Blu-ray can carry 30 languages: a list that scrolls.
        LazyColumn(state = listState, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            itemsIndexed(options, key = { i, o -> "$i|${o.signature}" }) { i, o ->
                AudioRow(o.label, null, marked = i == showing, if (i == showing) Modifier.focusRequester(first) else Modifier) { onPick(o) }
            }
        }
    }
}

/** Picture shape: Automatic (the file's own shape) first, then the shapes to stretch the picture to. */
@Composable
private fun ShapePanel(chosen: PictureShape, fileShape: String?, onPick: (PictureShape) -> Unit) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(
        Modifier
            .fillMaxHeight()
            .width(420.dp)
            .padding(vertical = 16.dp, horizontal = 16.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(Color.Black.copy(alpha = 0.62f))
            .padding(vertical = 12.dp, horizontal = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(stringResource(R.string.player_shape), style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
        for (s in PictureShape.entries) {
            val title = if (s == PictureShape.Auto) stringResource(R.string.player_shape_auto) else s.label
            val hint = if (s == PictureShape.Auto) fileShape?.let { stringResource(R.string.player_shape_auto_hint, it) } ?: stringResource(R.string.player_shape_auto_hint_unknown) else null
            AudioRow(title, hint, marked = s == chosen, if (s == chosen) Modifier.focusRequester(first) else Modifier) { onPick(s) }
        }
        Text(stringResource(R.string.player_shape_hint), style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.6f), modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp))
    }
}

/** The audio tracks: Automatic (Settings → Playback) first, then each track, the playing one marked. */
@Composable
private fun AudioPanel(options: List<AudioOption>, chosen: String?, onPick: (AudioOption?) -> Unit) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    Column(
        Modifier
            .fillMaxHeight()
            .width(420.dp)
            .padding(vertical = 16.dp, horizontal = 16.dp)
            .clip(RoundedCornerShape(20.dp))
            .background(Color.Black.copy(alpha = 0.62f))
            .padding(vertical = 12.dp, horizontal = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(stringResource(R.string.player_audio), style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
        AudioRow(stringResource(R.string.player_audio_auto), stringResource(R.string.player_audio_auto_hint), marked = chosen == null, Modifier.focusRequester(first)) { onPick(null) }
        for (o in options) {
            AudioRow(o.label, null, marked = chosen != null && o.selected, Modifier, current = o.selected) { onPick(o) }
        }
    }
}

@Composable
private fun AudioRow(title: String, hint: String?, marked: Boolean, modifier: Modifier, current: Boolean = false, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (marked) Color.White.copy(alpha = 0.07f) else Color.Transparent,
            focusedContainerColor = Color.White.copy(alpha = 0.16f),
            contentColor = Color.White,
            focusedContentColor = Color.White,
        ),
    ) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.labelLarge.copy(fontSize = 12.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                hint?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = 0.6f), maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
            if (current) {
                Text(
                    stringResource(R.string.player_audio_playing),
                    style = MaterialTheme.typography.labelSmall,
                    color = Color.White,
                    modifier = Modifier.background(Palette.Progress, RoundedCornerShape(6.dp)).padding(horizontal = 7.dp, vertical = 2.dp),
                )
            }
            if (marked) Icon(Icons.Check, contentDescription = null, modifier = Modifier.size(16.dp))
        }
    }
}
