package app.concertvault.tv.player

import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.layout.widthIn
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
import app.concertvault.tv.data.smb.SmbShares
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.DEFAULT_SONG_NAME_SECONDS
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.ProgressReport
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.StartAt
import app.concertvault.tv.data.playedAcross
import app.concertvault.tv.data.totalSeconds
import app.concertvault.tv.data.clock
import app.concertvault.tv.data.songAt
import app.concertvault.tv.data.songsOf
import app.concertvault.tv.ui.BandTitle
import app.concertvault.tv.ui.Chip
import app.concertvault.tv.ui.durationLabel
import app.concertvault.tv.data.PlayableFile
import app.concertvault.tv.ui.Icons
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.delay
import android.os.SystemClock
import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.history.SessionTracker

private const val HIDE_AFTER_MS = 5_000L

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
    /** Settings → Playback: seconds the song name shows when a new song starts; 0 = off. */
    songNameSeconds: Int = DEFAULT_SONG_NAME_SECONDS,
    /** Paused by the viewer (not buffering): the position in seconds, so the screensaver can start over it (spec 008 FR-010); null while playing. */
    onPaused: (Double?) -> Unit = {},
    /** Set when the screensaver over this paused concert closes: show the controls with Play focused, or play on. */
    wake: PlayerWake? = null,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val songs = remember(concert.id) { songsOf(concert.playlist) }
    var error by remember { mutableStateOf<String?>(null) }
    var audioFormat by remember { mutableStateOf<String?>(null) }
    var audioPath by remember { mutableStateOf<String?>(null) }
    var videoFormat by remember { mutableStateOf<String?>(null) }
    var droppedFrames by remember { mutableStateOf(0) }
    val passthrough = stringResource(R.string.player_audio_passthrough)
    val decoded = stringResource(R.string.player_audio_decoded)

    val selector = remember {
        PreferringTrackSelector(context, audioTrack, AudioOutput.info(context).surround).also { it.remembered = rememberedAudio }
    }
    var audioOptions by remember { mutableStateOf<List<AudioOption>>(emptyList()) }
    var audioChosen by remember { mutableStateOf(rememberedAudio) }
    val player = remember {
        buildPlayer(context, headers, audioMode, smb, selector).apply {
            setMediaItems(concert.playlist.map { MediaItem.Builder().setMediaId(it.id).setUri(api.resolve(it.url)).build() })
            if (startAt != null) seekTo(startAt.fileIndex, (startAt.seconds * 1000).toLong())
            prepare()
            playWhenReady = true
        }
    }

    var playing by remember { mutableStateOf(true) }
    var position by remember { mutableLongStateOf(0L) }
    var duration by remember { mutableLongStateOf(0L) }
    var fileIndex by remember { mutableStateOf(startAt?.fileIndex ?: 0) }
    var controls by remember { mutableStateOf(false) }
    var setlistOpen by remember { mutableStateOf(false) }
    var audioOpen by remember { mutableStateOf(false) }
    var stats by remember { mutableStateOf(false) }
    var lastInput by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var toast by remember { mutableStateOf<Song?>(null) }
    var controlsFocused by remember { mutableStateOf(false) }
    // Seeking: Left/Right move a target; playback jumps there once the presses stop.
    var scrubTarget by remember { mutableStateOf<Long?>(null) }
    // A Left/Right press waiting for its release: -1/1, or 0 (spec 007 US6).
    var tapPending by remember { mutableIntStateOf(0) }
    var scrubTick by remember { mutableLongStateOf(0L) }
    val scope = rememberCoroutineScope()

    // Progress for resume and Continue watching (FR-020): every 15 s while playing, on pause, at the end, on leaving.
    val total = remember(concert.id) { concert.totalSeconds() }
    // The viewing for the watch history (spec 007 research R1), fed by the clock below.
    val tracker = remember(concert.id) { SessionTracker(concert.id, songs, concert.playlist.map { it.durationSeconds }, total) }
    fun report() {
        val index = player.currentMediaItemIndex
        val file = concert.playlist.getOrNull(index) ?: return
        val position = player.currentPosition / 1000.0
        onProgress(ProgressReport(file.id, position, playedAcross(concert.playlist, index, position), total))
    }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlayerError(e: PlaybackException) {
                // The TV was removed on the Mac: back to pairing rather than a raw error.
                val http = generateSequence(e.cause) { it.cause }.filterIsInstance<androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException>().firstOrNull()
                if (http?.responseCode == 401) return onUnpaired()
                error = listOfNotNull(e.errorCodeName, e.cause?.message).joinToString(" — ")
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                playing = isPlaying
                // Paused (by any key, the remote's or the on-screen one): show the controls with the concert's details.
                if (!isPlaying && player.playbackState == Player.STATE_READY && !player.playWhenReady) controls = true
                if (!isPlaying && player.playbackState == Player.STATE_READY) report()
            }

            override fun onTracksChanged(tracks: Tracks) {
                audioOptions = audioOptionsOf(tracks)
            }

            override fun onPlaybackStateChanged(state: Int) {
                // The end of the concert: save it (now watched) and go back to its page.
                if (state == Player.STATE_ENDED) {
                    report()
                    onBack()
                }
            }
        }
        val analytics = object : AnalyticsListener {
            override fun onAudioInputFormatChanged(eventTime: AnalyticsListener.EventTime, format: Format, decoderReuseEvaluation: DecoderReuseEvaluation?) {
                audioFormat = listOfNotNull(format.sampleMimeType?.substringAfter('/'), format.codecs, "${format.channelCount} ch").joinToString(" · ")
            }

            override fun onVideoInputFormatChanged(eventTime: AnalyticsListener.EventTime, format: Format, decoderReuseEvaluation: DecoderReuseEvaluation?) {
                val fps = if (format.frameRate > 0) "%.3f fps".format(format.frameRate) else null
                videoFormat = listOfNotNull(format.sampleMimeType?.substringAfter('/'), format.codecs, "${format.width}×${format.height}", fps).joinToString(" · ")
            }

            override fun onVideoDecoderInitialized(eventTime: AnalyticsListener.EventTime, decoderName: String, initializedTimestampMs: Long, initializationDurationMs: Long) {
                videoFormat = listOfNotNull(videoFormat, decoderName).joinToString(" — ")
            }

            override fun onDroppedVideoFrames(eventTime: AnalyticsListener.EventTime, count: Int, elapsedMs: Long) {
                droppedFrames += count
            }

            override fun onAudioDecoderInitialized(eventTime: AnalyticsListener.EventTime, decoderName: String, initializedTimestampMs: Long, initializationDurationMs: Long) {
                audioPath = "$decoded ($decoderName)"
            }

            override fun onAudioTrackInitialized(eventTime: AnalyticsListener.EventTime, audioTrackConfig: AudioSink.AudioTrackConfig) {
                if (!Util.isEncodingLinearPcm(audioTrackConfig.encoding)) audioPath = passthrough
            }
        }
        player.addListener(listener)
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
            duration = player.duration.takeIf { it > 0 } ?: ((concert.playlist.getOrNull(player.currentMediaItemIndex)?.durationSeconds ?: 0.0) * 1000).toLong()
            fileIndex = player.currentMediaItemIndex
            tracker.tick(fileIndex, position / 1000.0, player.isPlaying, SystemClock.elapsedRealtime())
            if (controls && playing && System.currentTimeMillis() - lastInput > HIDE_AFTER_MS && !(setlistOpen || audioOpen)) controls = false
            delay(250)
        }
    }

    val current = songAt(songs, fileIndex, position / 1000.0)
    // One callback for the setlist's whole life: a new lambda each clock tick (250 ms) would rebuild
    // every row of the open panel, previews included.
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
        if (songNameSeconds > 0 && current != null && !controls && !(setlistOpen || audioOpen) && position > 1500) {
            toast = current
            delay(songNameSeconds * 1000L)
            toast = null
        }
    }

    fun seekBy(ms: Long) {
        player.seekTo((player.currentPosition + ms).coerceIn(0L, (player.duration.takeIf { it > 0 } ?: Long.MAX_VALUE)))
        position = player.currentPosition
    }
    fun jumpTo(song: Song) {
        player.seekTo(song.fileIndex, (song.startSeconds * 1000).toLong())
        player.play()
    }
    fun step(delta: Int) {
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
        val tick = System.nanoTime()
        scrubTick = tick
        scope.launch {
            delay(700)
            if (scrubTick == tick) commitScrub()
        }
    }
    /** Back undoes the last thing opened: a seek, the setlist, the Info panel, the controls; then leaves. */
    fun back() {
        when {
            scrubTarget != null -> scrubTarget = null
            setlistOpen -> setlistOpen = false
            audioOpen -> audioOpen = false
            stats -> stats = false
            controls -> controls = false
            else -> onBack()
        }
    }

    val root = remember { FocusRequester() }
    val bar = remember { FocusRequester() }
    val playPause = remember { FocusRequester() }
    LaunchedEffect(controls, setlistOpen, audioOpen) {
        if (!controls && !(setlistOpen || audioOpen)) runCatching { root.requestFocus() }
        if (controls && !(setlistOpen || audioOpen)) runCatching { bar.requestFocus() }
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
            if (!(setlistOpen || audioOpen)) runCatching { playPause.requestFocus() }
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
                // Clean picture, concert with songs (spec 007 US6, research R8): a short press of Left/Right
                // jumps a song when released; holding it scrubs as before.
                val sideways = e.key == Key.DirectionLeft || e.key == Key.DirectionRight
                if (sideways && songs.isNotEmpty() && (tapPending != 0 || (!controls && !(setlistOpen || audioOpen)))) {
                    val direction = if (e.key == Key.DirectionRight) 1 else -1
                    when {
                        e.type == KeyEventType.KeyDown && e.nativeKeyEvent.repeatCount == 0 && tapPending == 0 -> tapPending = direction
                        e.type == KeyEventType.KeyDown && tapPending == direction -> {
                            // Held: scrub from the first repeat on.
                            controls = true
                            scrub(direction, e.nativeKeyEvent.repeatCount)
                        }
                        e.type == KeyEventType.KeyUp && tapPending == direction -> {
                            if (!controls) step(direction)
                            tapPending = 0
                        }
                        e.type == KeyEventType.KeyUp -> tapPending = 0
                        else -> {}
                    }
                    lastInput = System.currentTimeMillis()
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
                    else -> if (controls && !(setlistOpen || audioOpen) && !controlsFocused) {
                        runCatching { bar.requestFocus() }
                        true
                    } else if (controls || (setlistOpen || audioOpen)) false else when (e.key) {
                        Key.DirectionCenter, Key.Enter -> { togglePlay(); controls = true; true }
                        Key.DirectionLeft -> { controls = true; scrub(-1, e.nativeKeyEvent.repeatCount); true }
                        Key.DirectionRight -> { controls = true; scrub(1, e.nativeKeyEvent.repeatCount); true }
                        Key.DirectionUp -> { controls = true; true }
                        Key.DirectionDown -> { if (songs.isNotEmpty()) setlistOpen = true else controls = true; true }
                        else -> false
                    }
                }
            },
    ) {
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
                modifier = Modifier.fillMaxSize(),
            )
        }

        // Controls: title at the top left, transport and progress at the bottom.
        AnimatedVisibility(controls || (setlistOpen || audioOpen), enter = fadeIn(), exit = fadeOut()) {
            Box(Modifier.fillMaxSize()) {
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.7f), 0.35f to Color.Transparent, 0.6f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.85f))))
                // Paused: dim the picture from the left so the details read.
                AnimatedVisibility(!playing, enter = fadeIn(), exit = fadeOut()) {
                    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Color.Black.copy(alpha = 0.75f), 0.55f to Color.Black.copy(alpha = 0.25f), 1f to Color.Transparent)))
                }
                Column(Modifier.align(Alignment.TopStart).padding(start = 40.dp, top = 28.dp).width(520.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BandTitle(concert.artist, concert.logo, maxWidth = 300.dp, maxHeight = 90.dp)
                    concert.show?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    current?.let {
                        Text(
                            stringResource(R.string.player_now_playing, it.title, it.number, songs.size),
                            style = MaterialTheme.typography.bodyMedium.copy(shadow = androidx.compose.ui.graphics.Shadow(Color.Black, blurRadius = 8f)),
                            color = Color.White.copy(alpha = 0.85f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    // Paused: when and where, the picture and sound, and the plot.
                    AnimatedVisibility(!playing && !(setlistOpen || audioOpen), enter = fadeIn(), exit = fadeOut()) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
                            if (concert.metaLine.isNotBlank()) Text(concert.metaLine, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.8f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                concert.quality?.let { Chip(it, strong = true) }
                                durationLabel(concert.durationSeconds)?.let { Chip(it) }
                                if (concert.formatLabel.isNotBlank()) Text(concert.formatLabel, style = MaterialTheme.typography.labelMedium, color = Color.White.copy(alpha = 0.8f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            concert.plot?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.85f), maxLines = 4, overflow = TextOverflow.Ellipsis) }
                        }
                    }
                }
                if (!(setlistOpen || audioOpen)) {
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
                            modifier = Modifier.focusRequester(bar).focusProperties { down = playPause },
                            onScrub = { dir, repeat -> scrub(dir, repeat); lastInput = System.currentTimeMillis() },
                            onSelect = { if (scrubTarget != null) commitScrub() else togglePlay() },
                        )
                        // Under the bar, YouTube-style glass pills: play on its own, the time, the current song;
                        // on the right one pill holding the song and view buttons.
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            GlassPill {
                                IconControl(
                                    if (playing) Icons.Pause else Icons.Play,
                                    stringResource(if (playing) R.string.player_pause else R.string.play),
                                    Modifier.focusRequester(playPause).focusProperties { up = bar },
                                ) { togglePlay() }
                            }
                            GlassPill {
                                Text(
                                    clock(shown / 1000.0) + " / " + clock(duration / 1000.0),
                                    style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
                                    color = Color.White,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp),
                                )
                            }
                            val playingSong = songAt(songs, fileIndex, shown / 1000.0)
                            if (playingSong != null) SongPill(playingSong.title) { setlistOpen = true }
                            Box(Modifier.weight(1f))
                            GlassPill {
                                if (songs.isNotEmpty()) {
                                    IconControl(Icons.Previous, stringResource(R.string.player_previous_song)) { step(-1) }
                                    IconControl(Icons.Next, stringResource(R.string.player_next_song)) { step(1) }
                                    IconControl(Icons.Setlist, stringResource(R.string.setlist)) { setlistOpen = true }
                                }
                                if (audioOptions.size > 1) IconControl(Icons.Audio, stringResource(R.string.player_audio)) { audioOpen = true }
                                IconControl(Icons.Info, stringResource(R.string.player_stats), selected = stats) { stats = !stats }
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
            SetlistPanel(songs = songs, files = concert.playlist, currentNumber = current?.number, onPick = pickSong)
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

        // The song that just started, while the controls are hidden.
        AnimatedVisibility(toast != null && !controls && !(setlistOpen || audioOpen), modifier = Modifier.align(Alignment.BottomStart), enter = fadeIn(), exit = fadeOut()) {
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

        // Stats: what the receiver is getting (Phase 0 checks), off by default.
        if (stats || error != null) {
            Column(
                Modifier.align(Alignment.TopEnd).padding(24.dp).background(Color.Black.copy(alpha = 0.7f), RoundedCornerShape(8.dp)).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                if (stats) {
                    val small = MaterialTheme.typography.labelMedium
                    Text(stringResource(R.string.player_source, sourceLabel(api.resolve(concert.playlist.getOrNull(fileIndex)?.url ?: ""), serverName)), style = small, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 520.dp))
                    Text(concert.formatLabel, style = small, color = Color.White)
                    videoFormat?.let { Text(stringResource(R.string.player_video_track, it), style = small, color = Color.White) }
                    audioFormat?.let { Text(stringResource(R.string.player_audio_track, listOfNotNull(it, audioPath).joinToString(" — ")), style = MaterialTheme.typography.labelMedium, color = Color.White) }
                }
                if (stats) {
                    // Re-read with each position tick (every 250 ms).
                    val buffered = position.let { player.totalBufferedDuration / 1000 }
                    Text(stringResource(R.string.player_frames, droppedFrames, buffered), style = MaterialTheme.typography.labelMedium, color = Color.White)
                }
                error?.let { Text(stringResource(R.string.player_error, it), style = MaterialTheme.typography.labelMedium, color = Palette.Error) }
            }
        }
    }
}

private val Glass = Color.Black.copy(alpha = 0.42f)

/** A dark translucent pill grouping controls, as under YouTube's progress bar. */
@Composable
private fun GlassPill(content: @Composable () -> Unit) {
    Row(
        Modifier.height(44.dp).background(Glass, RoundedCornerShape(50)).padding(horizontal = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) { content() }
}

/** A bare icon inside a [GlassPill]; focus fills it white. [selected] keeps a faint fill (Stats on). */
@Composable
private fun IconControl(icon: ImageVector, label: String, modifier: Modifier = Modifier, selected: Boolean = false, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = modifier.size(40.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Color.White.copy(alpha = 0.2f) else Color.Transparent,
            focusedContainerColor = Color.White,
            contentColor = Color.White,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = label, modifier = Modifier.size(20.dp))
        }
    }
}

/**
 * Progress split into one segment per song (YouTube-style chapters). Focused: taller, the current
 * segment taller still, with a thumb; Left/Right move the seek target ([preview] shows its time and
 * song above the thumb); OK plays/pauses or confirms the seek.
 */
@Composable
private fun SeekBar(
    position: Long,
    duration: Long,
    starts: List<Long>,
    preview: String?,
    modifier: Modifier = Modifier,
    onScrub: (direction: Int, repeat: Int) -> Unit,
    onSelect: () -> Unit,
) {
    var focused by remember { mutableStateOf(false) }
    val fraction = if (duration > 0) (position.toFloat() / duration).coerceIn(0f, 1f) else 0f
    // Segment edges in ms: [0, s1), [s1, s2) … [sn, duration].
    val edges = remember(starts, duration) { (listOf(0L) + starts.filter { it in 1 until duration } + listOf(duration)).distinct().sorted() }

    BoxWithConstraints(modifier.fillMaxWidth().height(if (preview != null) 56.dp else 18.dp)) {
        val width = maxWidth
        if (preview != null) {
            // Bubble above the thumb, kept on screen.
            val bubbleWidth = 220.dp
            val x = (width * fraction - bubbleWidth / 2).coerceIn(0.dp, width - bubbleWidth)
            Box(Modifier.offset(x = x).width(bubbleWidth), contentAlignment = Alignment.Center) {
                Text(
                    preview,
                    style = MaterialTheme.typography.labelLarge,
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.background(Color.Black.copy(alpha = 0.75f), RoundedCornerShape(8.dp)).padding(horizontal = 10.dp, vertical = 5.dp),
                )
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
            val base = if (focused) 3.dp.toPx() else 2.dp.toPx()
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
            if (focused) drawCircle(Palette.Progress, radius = 6.dp.toPx(), center = Offset(playedX, size.height / 2))
        }
    }
}

/** The current song as a pill under the bar ("Animal ›"); OK opens the setlist. */
@Composable
private fun SongPill(title: String, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = Modifier.height(44.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Glass,
            focusedContainerColor = Color.White,
            contentColor = Color.White,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Row(Modifier.fillMaxHeight().padding(start = 16.dp, end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 300.dp))
            Icon(Icons.ChevronRight, contentDescription = null, modifier = Modifier.padding(start = 4.dp).size(16.dp))
        }
    }
}

/** The songs, with the current one marked; OK on a song plays from there. */
/** Fastest a held Up/Down steps through the setlist. */
private const val HELD_STEP_MS = 110L

@Composable
private fun SetlistPanel(songs: List<Song>, files: List<PlayableFile>, currentNumber: Int?, onPick: (Song) -> Unit) {
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = ((currentNumber ?: 1) - 3).coerceAtLeast(0))
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
    // Start times across the whole concert, worked out once (so a one-file-per-song folder still reads
    // 0:00, 4:12, …). No preview pictures here: text rows scroll instantly beside the playing video;
    // the concert page shows the previews.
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
        Text(stringResource(R.string.setlist), style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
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
                Surface(
                    onClick = { onPick(song) },
                    modifier = if (isCurrent || (currentNumber == null && song.number == 1)) Modifier.focusRequester(first) else Modifier,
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
                        Text(song.title, style = MaterialTheme.typography.labelLarge.copy(fontSize = 11.5.sp), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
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

/**
 * Where a file plays from: "NAS · disk/Music Video/…/Part 1.mkv" for a file server (its saved
 * name, or its address), "Mac" for the paired Mac.
 */
@Composable
private fun sourceLabel(url: String, serverName: (String) -> String?): String {
    val uri = android.net.Uri.parse(url)
    return when (uri.scheme?.lowercase()) {
        "smb" -> {
            val host = uri.host.orEmpty()
            listOf(serverName(host) ?: host, uri.path.orEmpty().trimStart('/')).joinToString(" · ")
        }
        "file" -> stringResource(R.string.player_source_local)
        else -> stringResource(R.string.player_source_mac)
    }
}
