package app.concertvault.tv.data.library.scan

// Port of src/lib/scan/details.ts for the TV (spec 005 research S2, S5): an .nfo ranks above the name.
// The TV reads no tags and never opens videos, so durations and codecs are unknown here; resolution
// comes from the .nfo or the names (4K / Full HD / HD / SD).

data class ScannedDetails(
    val artist: String?,
    val date: String?,
    /** The show name (the Mac's `scanned_venue`): an .nfo <title>, else the venue from the name. */
    val venue: String?,
    val city: String?,
    val mediaType: String, // "video" | "audio"
    val plot: String?,
    val resolution: String?,
    /** Where each value came from: "nfo" or "name" (or null when unknown). */
    val sourceArtist: String?,
    val sourceDate: String?,
    val sourceVenue: String?,
)

object Details {
    private val R4K = Regex("(?<![a-z0-9])(?:2160p|4k|uhd)(?![a-z0-9])", RegexOption.IGNORE_CASE)
    private val R1080 = Regex("(?<![a-z0-9])1080[pi](?![a-z0-9])", RegexOption.IGNORE_CASE)
    private val R720 = Regex("(?<![a-z0-9])720p(?![a-z0-9])", RegexOption.IGNORE_CASE)
    private val RSD = Regex("(?<![a-z0-9])(?:480p|576p|dvd(?:rip|9|5)?|ntsc|pal)(?![a-z0-9])", RegexOption.IGNORE_CASE)

    fun resolve(candidate: Candidate, parsed: ParsedName, nfo: NfoInfo?, names: List<String> = emptyList()): ScannedDetails {
        val bytesByFormat = linkedMapOf<String, Long>()
        for (f in candidate.mediaFiles) {
            val format = MediaTypes.extensionOf(f.name).uppercase()
            bytesByFormat[format] = (bytesByFormat[format] ?: 0) + f.size
        }
        val format = bytesByFormat.entries.sortedByDescending { it.value }.firstOrNull()?.key
        val main = candidate.mediaFiles.firstOrNull { MediaTypes.extensionOf(it.name).uppercase() == format }
        val mediaType = if (main != null && MediaTypes.classify(main.name) == FileKind.Video) "video" else "audio"
        return ScannedDetails(
            artist = nfo?.artist ?: parsed.artist,
            date = nfo?.date ?: parsed.date,
            venue = nfo?.title ?: parsed.venue,
            city = parsed.city,
            mediaType = mediaType,
            plot = nfo?.plot,
            resolution = if (mediaType == "video") resolution(nfo, listOf(candidate.relPath) + candidate.mediaFiles.map { it.relPath } + names) else null,
            sourceArtist = if (nfo?.artist != null) "nfo" else parsed.artist?.let { "name" },
            sourceDate = if (nfo?.date != null) "nfo" else parsed.date?.let { "name" },
            sourceVenue = if (nfo?.title != null) "nfo" else parsed.venue?.let { "name" },
        )
    }

    /** From the .nfo's video width, else from tokens in the names ("2160p", "1080p", "720p", "DVD"). */
    fun resolution(nfo: NfoInfo?, names: List<String>): String? {
        nfo?.width?.let { w ->
            return when {
                w >= 3000 -> "4K"
                w >= 1900 -> "Full HD"
                w >= 1200 -> "HD"
                w > 0 -> "SD"
                else -> null
            }
        }
        val text = names.joinToString(" ")
        return when {
            R4K.containsMatchIn(text) -> "4K"
            R1080.containsMatchIn(text) -> "Full HD"
            R720.containsMatchIn(text) -> "HD"
            RSD.containsMatchIn(text) -> "SD"
            else -> null
        }
    }
}
