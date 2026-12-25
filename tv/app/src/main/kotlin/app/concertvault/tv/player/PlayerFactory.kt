package app.concertvault.tv.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.httpClient
import app.concertvault.tv.data.smb.SchemeDataSource
import app.concertvault.tv.data.smb.SmbDataSource
import app.concertvault.tv.data.smb.SmbShares

/**
 * ExoPlayer for files streamed from the Mac (research T3, T5, T6).
 *
 * Audio: the FFmpeg decoder (org.jellyfin.media3:media3-ffmpeg-decoder) is picked up by
 * DefaultRenderersFactory by class name.
 * - [AudioMode.Auto]: the platform renderer goes first, so DTS/TrueHD/AC3 pass through to the
 *   receiver when the device and receiver support it; otherwise FFmpeg decodes to multichannel PCM.
 * - [AudioMode.DecodeOnTv]: FFmpeg goes first and always decodes (for devices that claim
 *   passthrough but play it badly).
 */
@OptIn(UnstableApi::class)
fun buildPlayer(
    context: Context,
    auth: (url: String) -> Map<String, String>,
    audioMode: AudioMode,
    smb: SmbShares? = null,
    /** Picks the audio track (Settings → Playback → Audio track); the default selector when null. */
    trackSelector: PreferringTrackSelector? = null,
): ExoPlayer {
    val renderers = object : DefaultRenderersFactory(context) {
        override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean): AudioSink? =
            super.buildAudioSink(context, enableFloatOutput, enableAudioTrackPlaybackParams)?.let(::PassthroughGuard)
    }
        .setExtensionRendererMode(
            when (audioMode) {
                AudioMode.Auto -> DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
                AudioMode.DecodeOnTv -> DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
            },
        )
        .setEnableDecoderFallback(true)

    // Each request carries the login of the host it goes to: a NAS copy plays files from the NAS and,
    // for drives on the Mac, from the Mac (spec 003).
    val client = httpClient.newBuilder()
        .addInterceptor { chain ->
            val request = chain.request()
            val builder = request.newBuilder()
            auth(request.url.toString()).forEach { (k, v) -> builder.header(k, v) }
            chain.proceed(builder.build())
        }
        .build()
    val http = OkHttpDataSource.Factory(client)
    // smb:// files straight from file shares (spec 003); everything else over HTTP.
    val sources = if (smb != null) SchemeDataSource.Factory(http, SmbDataSource.Factory(smb)) else http
    // MKVs whose header only points to a second seek table (mkvpropedit) stay seekable.
    val dataSource = MkvSeekFix.Factory(sources)

    // Buffer by size, not time: the default (up to 50 s) holds ~130 MB of a 36 Mbit/s Blu-ray remux in
    // the app's heap, on a 2 GB device that has far less to spare. 48 MB is ~10 s of the heaviest files
    // and minutes of ordinary ones; the files are on the home network, so refilling is quick.
    val loadControl = DefaultLoadControl.Builder()
        .setBufferDurationsMs(/* min = */ 15_000, /* max = */ 40_000, /* forPlayback = */ 2_000, /* afterRebuffer = */ 4_000)
        .setTargetBufferBytes(BUFFER_BYTES)
        .setPrioritizeTimeOverSizeThresholds(false)
        .build()

    return ExoPlayer.Builder(context, renderers)
        .apply { trackSelector?.let { setTrackSelector(it) } }
        .setMediaSourceFactory(DefaultMediaSourceFactory(dataSource))
        .setLoadControl(loadControl)
        .build()
        .apply {
            // No subtitles: the player has no subtitle view, and Media3 1.9.0 crashes (NPE in
            // SampleQueue.commitSample) when an unselected track of an MKV is selected again after its
            // queue was reset; Blu-ray remuxes carry ~20 PGS tracks (spec 003 phase0-results.md).
            // Fixed upstream in 1.11, which our FFmpeg decoder doesn't support yet.
            trackSelectionParameters = trackSelectionParameters.buildUpon()
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .build()
        }
}

/** Most media the player keeps in memory ahead of the playhead. */
private const val BUFFER_BYTES = 48 * 1024 * 1024
