package app.concertvault.tv.data.library.scan

// Port of src/lib/scan/names.ts (spec 005 research S2): naming a recognized concert from its own name,
// its single media file, a parent folder named after the artist, an "Artist - Collection" ancestor, and
// enclosing folders, nearest first. Episodes (spec 013) aren't scanned on the TV.

object Names {
    private val DASH = Regex("\\s[-–—]\\s")

    /** Finder writes a "/" typed in a name ("AC/DC") as ":" on disk. */
    private fun finderName(text: String?) = text?.replace(':', '/')

    fun nameFor(candidate: Candidate, home: Boolean = false): ParsedName {
        var r = namesFrom(candidate)
        // Spec 018: a home video nothing could be read from is named after its file.
        if (home && r.artist == null && r.venue == null) r = r.copy(artist = Setlist.trackTitle(candidate.name).ifEmpty { null })
        return r.copy(artist = finderName(r.artist), venue = finderName(r.venue), city = finderName(r.city))
    }

    private fun namesFrom(candidate: Candidate): ParsedName {
        var result = ParseName.parse(candidate.name, candidate.kind == "file")
        fun fill(p: ParsedName) {
            result = result.copy(
                artist = result.artist ?: p.artist,
                date = result.date ?: p.date,
                venue = result.venue ?: p.venue,
                city = result.city ?: p.city,
            )
        }
        if (candidate.kind == "folder" && candidate.mediaFiles.size == 1) fill(ParseName.parse(candidate.mediaFiles[0].name, true))

        val ancestors = candidate.relPath.split('/').dropLast(1).reversed()
        val parent = ancestors.firstOrNull()
        if (parent != null && !DASH.containsMatchIn(parent)) {
            val own = ParseName.stripDiscMarker(if (candidate.kind == "file") candidate.name.replace(Regex("\\.[^.]+$"), "") else candidate.name)
            val p = ParseName.normalizeText(parent)
            val n = ParseName.normalizeText(own)
            if (p.length >= 3 && n.startsWith("$p ") && (result.artist == null || ParseName.normalizeText(result.artist!!).startsWith(p))) {
                val rest = own.substring(parent.trim().length).replace(Regex("^[\\s:._-]+"), "").trim()
                val venue = if (rest.isNotEmpty() && (result.venue == null || ParseName.normalizeText(result.venue!!).startsWith(p))) rest else result.venue
                result = result.copy(artist = parent.trim(), venue = venue)
            }
        }

        if (candidate.kind == "file" && result.artist != null) {
            val owner = ancestors.filter { DASH.containsMatchIn(it) }.map { ParseName.parse(it) }.firstOrNull { it.artist != null }
            if (owner?.artist != null && !ParseName.normalizeText(result.artist!!).contains(ParseName.normalizeText(owner.artist))) {
                result = result.copy(venue = result.venue ?: result.artist, artist = owner.artist)
            }
        }

        for (folder in ancestors) {
            if (result.artist != null && result.date != null) break
            fill(ParseName.parse(folder))
        }
        if (result.artist == null && candidate.kind == "folder" && candidate.mediaFiles.size >= 2) {
            result = result.copy(artist = candidate.name.trim().ifEmpty { null })
        }
        return result
    }
}
