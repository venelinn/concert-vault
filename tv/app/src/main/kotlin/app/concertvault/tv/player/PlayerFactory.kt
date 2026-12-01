package app.concertvault.tv.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.httpClient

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
fun buildPlayer(context: Context, authHeader: Map<String, String>, audioMode: AudioMode): ExoPlayer {
    val renderers = DefaultRenderersFactory(context)
        .setExtensionRendererMode(
            when (audioMode) {
                AudioMode.Auto -> DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
                AudioMode.DecodeOnTv -> DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
            },
        )
        .setEnableDecoderFallback(true)

    val dataSource = OkHttpDataSource.Factory(httpClient).setDefaultRequestProperties(authHeader)

    return ExoPlayer.Builder(context, renderers)
        .setMediaSourceFactory(DefaultMediaSourceFactory(dataSource))
        .build()
}
