package app.concertvault.tv.player

import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.util.Util
import androidx.media3.exoplayer.DecoderReuseEvaluation
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.ui.PlayerView
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.Api
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.ConcertDetail

/**
 * Full-screen playback of a concert's playlist (FR-015, FR-017). The remote's D-pad shows the
 * controls; Back leaves. For the Phase 0 test, a line at the top shows which audio format is
 * playing and whether it is passed through to the receiver or decoded on the TV.
 */
@OptIn(UnstableApi::class)
@Composable
fun PlayerScreen(api: Api, concert: ConcertDetail, audioMode: AudioMode, onBack: () -> Unit) {
    val context = LocalContext.current
    var error by remember { mutableStateOf<String?>(null) }
    var audioFormat by remember { mutableStateOf<String?>(null) }
    var audioPath by remember { mutableStateOf<String?>(null) }
    val passthrough = stringResource(R.string.player_audio_passthrough)
    val decoded = stringResource(R.string.player_audio_decoded)

    val player = remember {
        buildPlayer(context, api.authHeader, audioMode).apply {
            setMediaItems(concert.playlist.map { MediaItem.Builder().setMediaId(it.id).setUri(api.resolve(it.url)).build() })
            prepare()
            playWhenReady = true
        }
    }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlayerError(e: PlaybackException) {
                error = listOfNotNull(e.errorCodeName, e.cause?.message).joinToString(" — ")
            }
        }
        val analytics = object : AnalyticsListener {
            override fun onAudioInputFormatChanged(eventTime: AnalyticsListener.EventTime, format: Format, decoderReuseEvaluation: DecoderReuseEvaluation?) {
                audioFormat = listOfNotNull(format.sampleMimeType, format.codecs, "${format.channelCount} ch").joinToString(" · ")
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
            player.removeListener(listener)
            player.removeAnalyticsListener(analytics)
            player.release()
        }
    }

    BackHandler(onBack = onBack)

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (concert.playlist.isEmpty()) {
            Text(stringResource(R.string.player_nothing), Modifier.align(Alignment.Center), style = MaterialTheme.typography.headlineSmall)
        } else {
            AndroidView(
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        this.player = player
                        keepScreenOn = true
                        isFocusable = true
                        post { requestFocus() }
                    }
                },
                modifier = Modifier.fillMaxSize(),
            )
        }
        Column(Modifier.align(Alignment.TopStart).padding(24.dp).background(Color.Black.copy(alpha = 0.6f)).padding(12.dp)) {
            Text(concert.heading, style = MaterialTheme.typography.titleMedium, color = Color.White)
            Text(concert.formatLabel, style = MaterialTheme.typography.bodyMedium, color = Color.White)
            audioFormat?.let {
                Text(stringResource(R.string.player_audio_track, listOfNotNull(it, audioPath).joinToString(" — ")), style = MaterialTheme.typography.bodyMedium, color = Color.White)
            }
            error?.let {
                Text(stringResource(R.string.player_error, it), style = MaterialTheme.typography.bodyMedium, color = Color(0xFFFF8A80))
            }
        }
    }
}
