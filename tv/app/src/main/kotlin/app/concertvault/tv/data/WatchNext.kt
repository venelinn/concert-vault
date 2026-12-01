package app.concertvault.tv.data

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.util.Log
import androidx.tvprovider.media.tv.TvContractCompat
import androidx.tvprovider.media.tv.WatchNextProgram

/**
 * Google TV's home "Continue watching" row (spec 003 research N12): the Watch Next API. Each concert
 * left part-way is one program (keyed by the concert id), opening `concertvault://concert/<id>`.
 * Google ends support for this API in the second half of 2027; failures are logged and ignored.
 * The builder's setters are marked library-restricted in tvprovider 1.1.0, but they are the documented
 * way to build a program (Google's Watch Next samples call them the same way).
 */
@SuppressLint("RestrictedApi")
object WatchNext {
    private const val TAG = "WatchNext"

    fun intentUri(concertId: String): Uri = Uri.parse("concertvault://concert/$concertId")

    /** Adds or updates the entry for [concertId]. Returns false if the system refused it. */
    fun publish(
        context: Context,
        concertId: String,
        title: String,
        description: String?,
        posterUri: Uri?,
        positionMs: Long,
        durationMs: Long,
    ): Boolean = runCatching {
        val builder = WatchNextProgram.Builder()
            .setType(TvContractCompat.WatchNextPrograms.TYPE_MOVIE)
            .setWatchNextType(TvContractCompat.WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE)
            .setLastEngagementTimeUtcMillis(System.currentTimeMillis())
            .setTitle(title)
            .setDescription(description)
            .setLastPlaybackPositionMillis(positionMs.toInt())
            .setDurationMillis(durationMs.toInt())
            .setIntentUri(intentUri(concertId))
            .setInternalProviderId(concertId)
        if (posterUri != null) builder.setPosterArtUri(posterUri).setPosterArtAspectRatio(TvContractCompat.PreviewPrograms.ASPECT_RATIO_16_9)
        val values = builder.build().toContentValues()
        val existing = find(context, concertId)
        if (existing != null) {
            context.contentResolver.update(TvContractCompat.buildWatchNextProgramUri(existing), values, null, null) > 0
        } else {
            context.contentResolver.insert(TvContractCompat.WatchNextPrograms.CONTENT_URI, values) != null
        }
    }.onFailure { Log.w(TAG, "publish failed: ${it.javaClass.name}: ${it.message}") }.getOrDefault(false)

    /** Removes the entry for [concertId] (watched, or "Start over"). */
    fun remove(context: Context, concertId: String) {
        runCatching { find(context, concertId)?.let { context.contentResolver.delete(TvContractCompat.buildWatchNextProgramUri(it), null, null) } }
            .onFailure { Log.w(TAG, "remove failed: ${it.message}") }
    }

    private fun find(context: Context, concertId: String): Long? =
        context.contentResolver.query(TvContractCompat.WatchNextPrograms.CONTENT_URI, arrayOf("_id", "internal_provider_id"), null, null, null)?.use { c ->
            while (c.moveToNext()) if (c.getString(1) == concertId) return c.getLong(0)
            null
        }
}
