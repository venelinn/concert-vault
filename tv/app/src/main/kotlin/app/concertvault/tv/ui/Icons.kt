package app.concertvault.tv.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/** The few icons the app needs, drawn on a 24×24 grid (no icon library). Tinted by the caller. */
object Icons {
    private fun icon(name: String, filled: Boolean = true, stroke: Float = 2.2f, block: PathBuilder.() -> Unit): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
            if (filled) {
                path(fill = SolidColor(Color.White), pathBuilder = block)
            } else {
                path(stroke = SolidColor(Color.White), strokeLineWidth = stroke, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round, pathBuilder = block)
            }
        }.build()

    val Play = icon("play") { moveTo(7f, 4.5f); lineTo(19.5f, 12f); lineTo(7f, 19.5f); close() }
    val Pause = icon("pause") {
        moveTo(6.5f, 4.5f); lineTo(10f, 4.5f); lineTo(10f, 19.5f); lineTo(6.5f, 19.5f); close()
        moveTo(14f, 4.5f); lineTo(17.5f, 4.5f); lineTo(17.5f, 19.5f); lineTo(14f, 19.5f); close()
    }
    val Plus = icon("plus", filled = false) { moveTo(12f, 5f); lineTo(12f, 19f); moveTo(5f, 12f); lineTo(19f, 12f) }
    val Close = icon("close", filled = false) { moveTo(6.5f, 6.5f); lineTo(17.5f, 17.5f); moveTo(17.5f, 6.5f); lineTo(6.5f, 17.5f) }
    val Check = icon("check", filled = false) { moveTo(5f, 12.5f); lineTo(10f, 17.5f); lineTo(19f, 6.5f) }
    /** A heavier check for small badges (My list on cards). */
    /** A column chart (lucide "chart-column", ISC licence), for Stats. */
    val Stats = icon("chart-column", filled = false, stroke = 2f) {
        moveTo(3f, 3f); verticalLineTo(19f); curveTo(3f, 20.1f, 3.9f, 21f, 5f, 21f); horizontalLineTo(21f)
        moveTo(18f, 17f); verticalLineTo(9f)
        moveTo(13f, 17f); verticalLineTo(5f)
        moveTo(8f, 17f); verticalLineTo(14f)
    }

    /** Crossing arrows (lucide "shuffle", ISC licence), for Surprise me. */
    val Shuffle = icon("shuffle", filled = false, stroke = 2f) {
        moveTo(2f, 18f); horizontalLineTo(3.4f); curveTo(4.7f, 18f, 5.9f, 17.4f, 6.6f, 16.3f); lineTo(13.4f, 7.7f); curveTo(14.1f, 6.6f, 15.3f, 6f, 16.6f, 6f); horizontalLineTo(22f)
        moveTo(18f, 2f); lineTo(22f, 6f); lineTo(18f, 10f)
        moveTo(2f, 6f); horizontalLineTo(3.4f); curveTo(4.7f, 6f, 5.9f, 6.6f, 6.6f, 7.7f); lineTo(7.5f, 9f)
        moveTo(22f, 18f); horizontalLineTo(16.6f); curveTo(15.3f, 18f, 14.1f, 17.4f, 13.4f, 16.3f); lineTo(12.5f, 15f)
        moveTo(18f, 14f); lineTo(22f, 18f); lineTo(18f, 22f)
    }
    val CheckBold = icon("check-bold", filled = false, stroke = 3.4f) { moveTo(5.5f, 12.5f); lineTo(10f, 17f); lineTo(18.5f, 7f) }
    val Search = icon("search", filled = false) {
        moveTo(10.5f, 4f)
        arcTo(6.5f, 6.5f, 0f, true, true, 10.49f, 4f)
        moveTo(15.2f, 15.2f); lineTo(20f, 20f)
    }
    /** Three sliders ("tune"). */
    /** A gear, the same as the web's Settings (lucide "settings", ISC licence). */
    val Settings: ImageVector = ImageVector.Builder("settings", 24.dp, 24.dp, 24f, 24f).apply {
        val stroke = SolidColor(Color.White)
        addPath(
            addPathNodes(
                "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" +
                    "M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0z",
            ),
            stroke = stroke,
            strokeLineWidth = 2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
    }.build()
    /** A NAS: two stacked drive bays with status lights. */
    val Nas = icon("nas", filled = false) {
        moveTo(5f, 4.5f); lineTo(19f, 4.5f); lineTo(19f, 11f); lineTo(5f, 11f); close()
        moveTo(5f, 13f); lineTo(19f, 13f); lineTo(19f, 19.5f); lineTo(5f, 19.5f); close()
        moveTo(8.5f, 7.75f); lineTo(8.6f, 7.75f); moveTo(8.5f, 16.25f); lineTo(8.6f, 16.25f)
    }
    /** A folder. */
    val Folder = icon("folder", filled = false) {
        moveTo(3.5f, 6.5f); lineTo(9.5f, 6.5f); lineTo(11.5f, 8.5f); lineTo(20.5f, 8.5f); lineTo(20.5f, 18.5f); lineTo(3.5f, 18.5f); close()
    }
    /** A computer screen on a stand: the Mac. */
    val Computer = icon("computer", filled = false) {
        moveTo(3.5f, 5f); lineTo(20.5f, 5f); lineTo(20.5f, 15.5f); lineTo(3.5f, 15.5f); close()
        moveTo(12f, 15.5f); lineTo(12f, 19f); moveTo(8f, 19.5f); lineTo(16f, 19.5f)
    }
    /** Up and down arrows: sort order. */
    val Sort = icon("sort", filled = false) {
        moveTo(8f, 19f); lineTo(8f, 5f); moveTo(4.5f, 8.5f); lineTo(8f, 5f); lineTo(11.5f, 8.5f)
        moveTo(16f, 5f); lineTo(16f, 19f); moveTo(12.5f, 15.5f); lineTo(16f, 19f); lineTo(19.5f, 15.5f)
    }
    /** A funnel: the Filters panel. */
    val Filter = icon("filter", filled = false) {
        moveTo(4f, 5f); lineTo(20f, 5f); lineTo(14f, 12.5f); lineTo(14f, 18.5f); lineTo(10f, 20f); lineTo(10f, 12.5f); close()
    }
    /** Stacked cards: group by band. */
    val Stack = icon("stack", filled = false) {
        moveTo(5f, 9f); lineTo(19f, 9f); lineTo(19f, 19f); lineTo(5f, 19f); close()
        moveTo(7f, 6f); lineTo(17f, 6f); moveTo(9f, 3.5f); lineTo(15f, 3.5f)
    }
    /** A list with a note: the setlist. */
    val Setlist = icon("setlist", filled = false) {
        moveTo(4f, 6f); lineTo(14f, 6f); moveTo(4f, 11f); lineTo(14f, 11f); moveTo(4f, 16f); lineTo(10f, 16f)
        moveTo(18f, 5f); lineTo(18f, 16f)
        moveTo(18f, 16f); arcTo(2f, 2f, 0f, true, true, 17.99f, 16f)
    }
    val Next = icon("next") {
        moveTo(5.5f, 5f); lineTo(14.5f, 12f); lineTo(5.5f, 19f); close()
        moveTo(16f, 5f); lineTo(18.5f, 5f); lineTo(18.5f, 19f); lineTo(16f, 19f); close()
    }
    /** A circled "i": stream details (Stats). */
    val Info = icon("info", filled = false) {
        moveTo(12f, 3.5f)
        arcTo(8.5f, 8.5f, 0f, true, true, 11.99f, 3.5f)
        moveTo(12f, 11f); lineTo(12f, 16.5f); moveTo(12f, 7.6f); lineTo(12f, 7.7f)
    }
    /** An eye: watched / unwatched. */
    val Eye = icon("eye", filled = false) {
        moveTo(2.5f, 12f); curveTo(5f, 6.5f, 19f, 6.5f, 21.5f, 12f); curveTo(19f, 17.5f, 5f, 17.5f, 2.5f, 12f); close()
        moveTo(12f, 9f); arcTo(3f, 3f, 0f, true, true, 11.99f, 9f)
    }
    /** A flag on a pole: chapters flagged for a review (spec 010). */
    val Flag = icon("flag", filled = false) {
        moveTo(5f, 21f); lineTo(5f, 4f)
        curveTo(8f, 2.5f, 10.5f, 3f, 12.5f, 4f); curveTo(14.5f, 5f, 17f, 5.5f, 19.5f, 4.5f)
        lineTo(19.5f, 13f); curveTo(17f, 14f, 14.5f, 13.5f, 12.5f, 12.5f); curveTo(10.5f, 11.5f, 8f, 11f, 5f, 12.5f)
    }
    /** Rows with bullets: the list view. */
    val ListView = icon("list-view", filled = false) {
        moveTo(9f, 6f); lineTo(20f, 6f); moveTo(9f, 12f); lineTo(20f, 12f); moveTo(9f, 18f); lineTo(20f, 18f)
        moveTo(4.5f, 6f); lineTo(5f, 6f); moveTo(4.5f, 12f); lineTo(5f, 12f); moveTo(4.5f, 18f); lineTo(5f, 18f)
    }
    /** Stacked rows of cards: the rails view. */
    val Rails = icon("rails", filled = false) {
        moveTo(4f, 5f); lineTo(9f, 5f); lineTo(9f, 10f); lineTo(4f, 10f); close()
        moveTo(11f, 5f); lineTo(16f, 5f); lineTo(16f, 10f); lineTo(11f, 10f); close()
        moveTo(4f, 14f); lineTo(9f, 14f); lineTo(9f, 19f); lineTo(4f, 19f); close()
        moveTo(11f, 14f); lineTo(16f, 14f); lineTo(16f, 19f); lineTo(11f, 19f); close()
        moveTo(18.5f, 5f); lineTo(20f, 5f); moveTo(18.5f, 14f); lineTo(20f, 14f)
    }
    val ChevronRight = icon("chevron-right", filled = false) { moveTo(9.5f, 6f); lineTo(15.5f, 12f); lineTo(9.5f, 18f) }
    val Previous = icon("previous") {
        moveTo(18.5f, 5f); lineTo(9.5f, 12f); lineTo(18.5f, 19f); close()
        moveTo(5.5f, 5f); lineTo(8f, 5f); lineTo(8f, 19f); lineTo(5.5f, 19f); close()
    }
    /** A speaker with sound waves: the audio track. */
    val Audio = icon("audio", filled = false) {
        moveTo(4f, 9.5f); lineTo(7.5f, 9.5f); lineTo(12f, 5.5f); lineTo(12f, 18.5f); lineTo(7.5f, 14.5f); lineTo(4f, 14.5f); close()
        moveTo(15.5f, 9f); curveTo(17f, 10.5f, 17f, 13.5f, 15.5f, 15f)
        moveTo(18.5f, 6.5f); curveTo(21.5f, 9.5f, 21.5f, 14.5f, 18.5f, 17.5f)
    }
    /** A screen with two lines of text in its lower half: subtitles (spec 014). */
    val Subtitles = icon("subtitles", filled = false) {
        moveTo(5.5f, 5f); lineTo(18.5f, 5f); arcTo(2.5f, 2.5f, 0f, false, true, 21f, 7.5f); lineTo(21f, 16.5f)
        arcTo(2.5f, 2.5f, 0f, false, true, 18.5f, 19f); lineTo(5.5f, 19f); arcTo(2.5f, 2.5f, 0f, false, true, 3f, 16.5f)
        lineTo(3f, 7.5f); arcTo(2.5f, 2.5f, 0f, false, true, 5.5f, 5f); close()
        moveTo(6.5f, 12.5f); lineTo(11f, 12.5f); moveTo(13.5f, 12.5f); lineTo(17.5f, 12.5f)
        moveTo(6.5f, 15.5f); lineTo(14f, 15.5f)
    }
    /** A tall and a wide rectangle crossing (lucide "ratio", ISC licence): the picture shape. */
    val Ratio = icon("ratio", filled = false, stroke = 2f) {
        moveTo(8f, 2f); horizontalLineTo(16f); arcTo(2f, 2f, 0f, false, true, 18f, 4f); verticalLineTo(20f); arcTo(2f, 2f, 0f, false, true, 16f, 22f)
        horizontalLineTo(8f); arcTo(2f, 2f, 0f, false, true, 6f, 20f); verticalLineTo(4f); arcTo(2f, 2f, 0f, false, true, 8f, 2f); close()
        moveTo(4f, 6f); horizontalLineTo(20f); arcTo(2f, 2f, 0f, false, true, 22f, 8f); verticalLineTo(16f); arcTo(2f, 2f, 0f, false, true, 20f, 18f)
        horizontalLineTo(4f); arcTo(2f, 2f, 0f, false, true, 2f, 16f); verticalLineTo(8f); arcTo(2f, 2f, 0f, false, true, 4f, 6f); close()
    }
    val Mic = icon("mic", filled = false) {
        moveTo(9f, 6f); curveTo(9f, 3.5f, 15f, 3.5f, 15f, 6f); lineTo(15f, 12f); curveTo(15f, 14.5f, 9f, 14.5f, 9f, 12f); close()
        moveTo(6f, 11.5f); curveTo(6f, 18f, 18f, 18f, 18f, 11.5f)
        moveTo(12f, 16.8f); lineTo(12f, 20.5f); moveTo(9f, 20.5f); lineTo(15f, 20.5f)
    }
}
