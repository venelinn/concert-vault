package app.concertvault.tv.data.library

import app.concertvault.tv.data.library.lookup.Members
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Band members on a standalone TV: the Mac's parse.ts / lineup.ts rules (spec 017 M1–M7). */
class MembersTest {
    private fun obj(s: String) = Json.parseToJsonElement(s) as JsonObject

    private val band = obj(
        """{"id":"b","type":"Group","relations":[
          {"type":"member of band","direction":"backward","begin":"1980","end":null,"ended":false,"attributes":["original","lead vocals"],"artist":{"id":"11111111-1111-1111-1111-111111111111","name":"Dave Gahan","type":"Person"}},
          {"type":"member of band","direction":"backward","begin":"1980","end":"1995","ended":true,"attributes":["keyboard"],"artist":{"id":"22222222-2222-2222-2222-222222222222","name":"Alan Wilder","type":"Person"}},
          {"type":"member of band","direction":"backward","begin":"1980","end":"1981","ended":true,"attributes":["original","membranophone"],"artist":{"id":"33333333-3333-3333-3333-333333333333","name":"Vince Clarke","type":"Person"}},
          {"type":"member of band","direction":"backward","artist":{"id":"44444444-4444-4444-4444-444444444444","name":"Some Group","type":"Group"}},
          {"type":"member of band","direction":"forward","artist":{"id":"55555555-5555-5555-5555-555555555555","name":"Other Band","type":"Group"}}
        ]}""",
    )

    @Test
    fun readsPeopleRolesFoundersAndSpans() {
        val members = Members.parse(band)!!
        assertEquals(listOf("Dave Gahan", "Alan Wilder", "Vince Clarke"), members.map { it.name })
        assertEquals(listOf("lead vocals"), members[0].roles)
        assertEquals(listOf("drums"), members[2].roles)
        assertEquals(true, members[2].founder)
        assertNull(Members.parse(obj("""{"type":"Person"}""")))
    }

    @Test
    fun lineupFollowsTheConcertDate() {
        val members = Members.parse(band)!!
        val y1990 = Members.lineupFor(members, "1990-06-01")!!
        assertEquals("lineup", y1990.kind)
        assertEquals(listOf("Dave Gahan", "Alan Wilder"), y1990.members.map { it.name })
        val y2009 = Members.lineupFor(members, "2009")!!
        assertEquals(listOf("Dave Gahan"), y2009.members.map { it.name })
        // Founders first.
        assertEquals("Dave Gahan", Members.lineupFor(members, "1981")!!.members.first().name)
        // No date: the current members.
        assertEquals("current", Members.lineupFor(members, null)!!.kind)
    }

    @Test
    fun portraitsAndInitials() {
        val p = Members.parsePortraits(obj("""{"results":{"bindings":[
            {"mb":{"value":"11111111-1111-1111-1111-111111111111"},"item":{"value":"http://www.wikidata.org/entity/Q1"},"img":{"value":"http://commons.wikimedia.org/wiki/Special:FilePath/Dave%20Gahan%202009.jpg"}}]}}"""))
        assertEquals("Dave Gahan 2009.jpg", p["11111111-1111-1111-1111-111111111111"])
        assertEquals("https://commons.wikimedia.org/wiki/Special:FilePath/Dave%20Gahan%202009.jpg?width=500", Members.commonsThumbUrl("Dave Gahan 2009.jpg"))
        assertEquals("DG", Members.initialsOf("Dave Gahan"))
        assertEquals("MG", Members.initialsOf("Martin L. Gore"))
        assertEquals("S", Members.initialsOf("Slash"))
    }
}
