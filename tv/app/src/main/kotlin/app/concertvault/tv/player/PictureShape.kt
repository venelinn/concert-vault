package app.concertvault.tv.player

/**
 * The shape the picture is shown in. Some DVD rips are 16:9 pictures squeezed into a 4:3 frame whose
 * pixel-shape flag was lost; the file then says 4:3 and the band looks thin. Choosing 16:9 stretches the
 * picture back (like VLC's Video → Aspect ratio). Remembered per concert on the TV.
 */
enum class PictureShape(val label: String, val ratio: Float?) {
    Auto("", null),
    Wide("16:9", 16f / 9f),
    Classic("4:3", 4f / 3f),
    Computer("16:10", 16f / 10f),
    Cinema("2.35:1", 2.35f),
    ;

    companion object {
        fun of(name: String?): PictureShape = entries.firstOrNull { it.name == name } ?: Auto

        /** The file's own shape as a ratio label ("4:3", "16:9", or "1.30:1" when it is neither). */
        fun describe(ratio: Float): String {
            val known = entries.filter { it.ratio != null }.minByOrNull { kotlin.math.abs(it.ratio!! - ratio) }
            return if (known != null && kotlin.math.abs(known.ratio!! - ratio) < 0.04f) known.label else "%.2f:1".format(java.util.Locale.ROOT, ratio)
        }
    }
}
