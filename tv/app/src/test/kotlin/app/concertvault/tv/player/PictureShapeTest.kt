package app.concertvault.tv.player

import org.junit.Assert.assertEquals
import org.junit.Test

class PictureShapeTest {
    @Test
    fun `the file's shape reads as the nearest known shape, else as a ratio`() {
        // A 698×574 DVD rip with a 16:15 pixel shape: 1.297, near 4:3 (the squeezed Iron Maiden case).
        assertEquals("4:3", PictureShape.describe(698 * 16f / 15f / 574))
        assertEquals("16:9", PictureShape.describe(1920f / 1080f))
        assertEquals("2.35:1", PictureShape.describe(2.36f))
        assertEquals("1.85:1", PictureShape.describe(1.85f))
    }

    @Test
    fun `a remembered name comes back, anything else is Automatic`() {
        assertEquals(PictureShape.Wide, PictureShape.of("Wide"))
        assertEquals(PictureShape.Auto, PictureShape.of(null))
        assertEquals(PictureShape.Auto, PictureShape.of("gone"))
    }
}
