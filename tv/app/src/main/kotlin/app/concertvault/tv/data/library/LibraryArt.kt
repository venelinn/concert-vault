package app.concertvault.tv.data.library

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File

/**
 * Library artwork at the size the TV shows it (spec 005 T027, research S5): a `fanart.jpg` straight from a
 * NAS can be 4000 px wide, which costs memory on a 2 GB Chromecast every time it's drawn. Each copied image
 * is decoded at a reduced sample size, scaled to fit, and saved as WebP. Never touches the share.
 */
object LibraryArt {
    enum class Kind(val maxWidth: Int, val maxHeight: Int) {
        Poster(600, 900),
        Backdrop(1920, 1080),
        Logo(800, 400),
        /** A band member's round photo. */
        Portrait(500, 500),
    }

    /** Shrinks [source] into [target] (WebP); false when the image can't be read. [source] is left as it is. */
    fun shrink(source: File, target: File, kind: Kind): Boolean = runCatching {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(source.path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return false
        // The largest power-of-two step that still leaves the image at least as big as needed.
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= kind.maxWidth && bounds.outHeight / (sample * 2) >= kind.maxHeight) sample *= 2
        val decoded = BitmapFactory.decodeFile(source.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return false
        val scale = minOf(1f, kind.maxWidth.toFloat() / decoded.width, kind.maxHeight.toFloat() / decoded.height)
        val fitted = if (scale < 1f) Bitmap.createScaledBitmap(decoded, (decoded.width * scale).toInt().coerceAtLeast(1), (decoded.height * scale).toInt().coerceAtLeast(1), true) else decoded
        target.parentFile?.mkdirs()
        val tmp = File(target.path + ".part")
        tmp.outputStream().use { out ->
            // Lossless keeps a logo's transparent edges clean; photos are fine lossy. WEBP_LOSSY/LOSSLESS exist
            // only from Android 11: older TVs (a Mi Box 3 on Android 9) failed every image with them. There
            // the old WEBP format does the same: quality 100 is lossless.
            val format = when {
                android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R ->
                    if (kind == Kind.Logo) Bitmap.CompressFormat.WEBP_LOSSLESS else Bitmap.CompressFormat.WEBP_LOSSY
                else -> @Suppress("DEPRECATION") Bitmap.CompressFormat.WEBP
            }
            fitted.compress(format, if (kind == Kind.Logo) 100 else 85, out)
        }
        if (fitted !== decoded) fitted.recycle()
        decoded.recycle()
        tmp.renameTo(target)
    }.getOrElse {
        android.util.Log.w("LibraryArt", "shrink ${source.name}: ${it.message}")
        false
    }
}
