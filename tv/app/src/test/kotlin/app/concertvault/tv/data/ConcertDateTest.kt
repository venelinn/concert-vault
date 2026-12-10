package app.concertvault.tv.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Locale

class ConcertDateTest {
    @Test
    fun fullDatesFollowTheLanguage() {
        assertEquals("Apr 11, 2006", ConcertDate.pretty("2006-04-11", Locale.US))
        assertEquals("11 Apr 2006", ConcertDate.pretty("2006-04-11", Locale.UK))
    }

    @Test
    fun monthsAndYears() {
        assertEquals("Apr 2006", ConcertDate.pretty("2006-04", Locale.US))
        assertEquals("2006", ConcertDate.pretty("2006", Locale.US))
    }

    @Test
    fun otherTextStaysAndEmptyIsNull() {
        assertEquals("2006-02-30", ConcertDate.pretty("2006-02-30", Locale.US))
        assertEquals("spring 1994", ConcertDate.pretty("spring 1994", Locale.US))
        assertNull(ConcertDate.pretty(null))
        assertNull(ConcertDate.pretty(""))
    }
}
