package app.concertvault.tv.data.library

import app.concertvault.tv.data.library.scan.Candidate
import app.concertvault.tv.data.library.scan.Details
import app.concertvault.tv.data.library.scan.DirNode
import app.concertvault.tv.data.library.scan.FileEntry
import app.concertvault.tv.data.library.scan.FileKind
import app.concertvault.tv.data.library.scan.MediaTypes
import app.concertvault.tv.data.library.scan.Names
import app.concertvault.tv.data.library.scan.Nfo
import app.concertvault.tv.data.library.scan.Recognize
import app.concertvault.tv.data.library.scan.Setlist
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The shared scanner golden cases (spec 005 contracts/scan-golden.md), the same file the Mac's
 * tests/unit/scan-golden.test.ts runs. A scanner change on either side adds or edits a case first.
 */
class ScanGoldenTest {
    private data class CaseFile(val path: String, val size: Long, val text: String?)

    @Test
    fun sharedGoldenCases() {
        // Unit tests run in tv/app; the fixture lives at the repository root.
        val root = Json.parseToJsonElement(File("../../tests/fixtures/scan-golden/cases.json").readText()).jsonObject
        assertEquals(1, root["format"]!!.jsonPrimitive.content.toInt())
        var ran = 0
        for (item in root["cases"]!!.jsonArray.map { it.jsonObject }) {
            val name = item["name"]!!.jsonPrimitive.content
            if (item["tvSkip"] != null) continue
            val files = item["files"]!!.jsonArray.map { f ->
                val o = f.jsonObject
                CaseFile(o["path"]!!.jsonPrimitive.content, o["size"]?.jsonPrimitive?.longOrNull ?: 100L, o["text"]?.jsonPrimitive?.contentOrNull)
            }
            val actual = scan(files)
            val expect = item["expect"]!!.jsonArray
            assertEquals("concert count for \"$name\": ${actual.map { it["location"] }}", expect.size, actual.size)
            expect.forEachIndexed { i, want ->
                for ((key, value) in want.jsonObject) {
                    assertEquals("\"$name\" concert $i field $key", value, actual[i][key] ?: JsonNull)
                }
            }
            ran++
        }
        assert(ran > 0)
    }

    /** The tree the TV's folder listing builds: hidden, ignored and non-media entries left out. */
    private fun tree(files: List<CaseFile>): DirNode {
        data class MDir(val name: String, val relPath: String, val files: MutableList<FileEntry> = mutableListOf(), val dirs: MutableList<MDir> = mutableListOf())
        val root = MDir("", "")
        for (file in files) {
            val parts = file.path.split('/')
            if (parts.any { it.startsWith(".") }) continue
            if (parts.dropLast(1).any { MediaTypes.isIgnoredFolder(it) }) continue
            val fileName = parts.last()
            if (MediaTypes.classify(fileName) == FileKind.Other || MediaTypes.isIgnoredFile(fileName)) continue
            var node = root
            for (dirName in parts.dropLast(1)) {
                node = node.dirs.firstOrNull { it.name == dirName }
                    ?: MDir(dirName, if (node.relPath.isEmpty()) dirName else "${node.relPath}/$dirName").also { node.dirs += it }
            }
            node.files += FileEntry(fileName, file.path, file.size, 0)
        }
        fun freeze(d: MDir): DirNode = DirNode(
            d.name,
            d.relPath,
            d.files.sortedWith(compareBy(Recognize.nameOrder) { it.name }),
            d.dirs.sortedWith(compareBy(Recognize.nameOrder) { it.name }).map(::freeze),
        )
        return freeze(root)
    }

    private fun scan(files: List<CaseFile>): List<Map<String, JsonElement>> {
        val texts = files.filter { it.text != null }.associate { it.path to it.text!! }
        return Recognize.recognize(tree(files))
            .map { concertOf(it, texts) }
            .sortedWith(compareBy(Recognize.nameOrder) { (it["location"] as JsonPrimitive).content })
    }

    private fun inside(c: Candidate, relPath: String) =
        if (c.kind == "folder" && c.relPath.isNotEmpty()) relPath.substring(c.relPath.length + 1) else relPath.substringAfterLast('/')

    private fun concertOf(c: Candidate, texts: Map<String, String>): Map<String, JsonElement> {
        val nfo = c.nfoFiles
            .sortedByDescending { it.name.equals("movie.nfo", ignoreCase = true) }
            .firstNotNullOfOrNull { f -> texts[f.relPath]?.let(Nfo::parse) }
        val details = Details.resolve(c, Names.nameFor(c), nfo)
        val songs = c.mediaFiles.flatMap { f ->
            val text = if (MediaTypes.classify(f.name) == FileKind.Video) texts[f.relPath.replace(Regex("\\.[^./]+$"), "") + ".chapters.txt"] else null
            text?.let { Setlist.usableChapters(Setlist.parseOgmChapters(it)) }?.map { it.title } ?: emptyList()
        }
        fun str(v: String?) = v?.let { JsonPrimitive(it) } ?: JsonNull
        fun list(v: List<String?>) = JsonArray(v.map(::str))
        return mapOf(
            "location" to JsonPrimitive(c.relPath),
            "kind" to JsonPrimitive(c.kind),
            "mediaType" to JsonPrimitive(details.mediaType),
            "artist" to str(details.artist),
            "date" to str(details.date),
            "venue" to str(details.venue),
            "city" to str(details.city),
            "files" to list(c.mediaFiles.map { inside(c, it.relPath) }),
            "extras" to list(c.extraFiles.map { inside(c, it.relPath) }),
            "images" to list(c.imageFiles.map { inside(c, it.relPath) }),
            "songs" to list(songs),
        )
    }
}
