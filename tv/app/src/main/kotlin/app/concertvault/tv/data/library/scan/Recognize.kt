package app.concertvault.tv.data.library.scan

import java.text.Collator
import java.util.Locale

// Port of src/lib/scan/recognize.ts (spec 005 research S2): rules 1, 2, 3 and 3a over a folder tree.
// Not ported: rule 2b (TV-show episodes) and Home-videos mode, which stay Mac features.

data class FileEntry(val name: String, val relPath: String, val size: Long, val mtimeMs: Long)

data class DirNode(
    val name: String,
    /** "" for the library folder itself; otherwise "/"-separated inside it. */
    val relPath: String,
    val files: List<FileEntry>,
    val dirs: List<DirNode>,
)

data class Candidate(
    val relPath: String,
    val kind: String, // "folder" | "file"
    /** The name the details parser reads (folder name, or file name for single-file concerts). */
    val name: String,
    val mediaFiles: List<FileEntry>,
    val imageFiles: List<FileEntry>,
    val nfoFiles: List<FileEntry>,
    /** Rule 3a: media in the concert's Extras / Bonus / Trailers folders, and a trailer beside the show. */
    val extraFiles: List<FileEntry> = emptyList(),
)

object Recognize {
    /** Node's `localeCompare` order, as the Mac's folder walk sorts names. */
    val nameOrder: Comparator<String> = Collator.getInstance(Locale.ROOT).let { c -> Comparator { a, b -> c.compare(a, b) } }

    private val EXTRAS_FOLDER = Regex(
        "^(extras?|bonus(es)?( (tracks?|features?|material|videos?|content))?|featurettes?|special features?|behind the scenes|trailers?)$",
        RegexOption.IGNORE_CASE,
    )

    fun isExtrasFolder(name: String) = EXTRAS_FOLDER.matches(name.trim())

    private fun media(files: List<FileEntry>) = files.filter { MediaTypes.isMedia(it.name) }
    private fun images(files: List<FileEntry>) = files.filter { MediaTypes.classify(it.name) == FileKind.Image }
    private fun nfos(files: List<FileEntry>) = files.filter { MediaTypes.classify(it.name) == FileKind.Nfo }
    private fun stem(name: String) = name.replace(Regex("\\.[^.]+$"), "")

    /** A loose media file plus its same-name sidecars. */
    private fun fileCandidate(file: FileEntry, siblings: List<FileEntry>): Candidate {
        val base = stem(file.name).lowercase()
        val own = siblings.filter {
            val sb = stem(it.name).lowercase()
            sb == base || sb == "$base-poster" || sb == "$base-fanart" || sb == "$base-backdrop"
        }
        return Candidate(file.relPath, "file", file.name, listOf(file), images(own), nfos(own))
    }

    /** Rule 2: two or more media files directly in the folder carry different dates in their names. */
    private fun isFolderOfShows(direct: List<FileEntry>): Boolean {
        if (direct.size < 2) return false
        return direct.mapNotNull { ParseName.dateInFileName(it.name) }.toSet().size >= 2
    }

    private fun collectAll(dir: DirNode, pick: (List<FileEntry>) -> List<FileEntry>): List<FileEntry> =
        pick(dir.files) + dir.dirs.flatMap { collectAll(it, pick) }

    private fun visit(dir: DirNode, out: MutableList<Candidate>, eachFile: Boolean = false) {
        val direct = media(dir.files)
        // Spec 018 (Home videos): every video is its own item; disc and extras folders aren't special.
        if (eachFile) {
            for (f in direct) out += fileCandidate(f, dir.files)
            for (d in dir.dirs) visit(d, out, eachFile = true)
            return
        }
        val discDirs = dir.dirs.filter { MediaTypes.isDiscFolder(it.name) }
        val otherDirs = dir.dirs.filter { !MediaTypes.isDiscFolder(it.name) }

        if (isFolderOfShows(direct)) {
            for (f in direct) out += fileCandidate(f, dir.files)
            for (d in dir.dirs) visit(d, out)
            return
        }

        val discMedia = discDirs.flatMap { collectAll(it, ::media) }
        if (direct.size + discMedia.size > 0) {
            val extrasDirs = otherDirs.filter { isExtrasFolder(it.name) }
            val trailers = direct.filter { MediaTypes.isTrailerFile(it.name) }
            val show = direct.filter { !MediaTypes.isTrailerFile(it.name) }
            val looseTrailers = if (show.size + discMedia.size > 0) trailers else emptyList()
            out += Candidate(
                relPath = dir.relPath,
                kind = "folder",
                name = dir.name,
                mediaFiles = (if (looseTrailers.isNotEmpty()) show else direct) + discMedia,
                imageFiles = images(dir.files) + discDirs.flatMap { collectAll(it, ::images) },
                nfoFiles = nfos(dir.files),
                extraFiles = looseTrailers + extrasDirs.flatMap { collectAll(it, ::media) },
            )
            for (d in otherDirs) if (d !in extrasDirs) visit(d, out)
            return
        }
        for (d in discDirs) visit(d, out)
        for (d in otherDirs) visit(d, out)
    }

    /** Applies rules 1–3a to a library folder's tree. */
    fun recognize(root: DirNode, eachFile: Boolean = false): List<Candidate> {
        val out = mutableListOf<Candidate>()
        for (f in media(root.files)) out += fileCandidate(f, root.files)
        for (d in root.dirs) visit(d, out, eachFile)
        return out
    }
}
