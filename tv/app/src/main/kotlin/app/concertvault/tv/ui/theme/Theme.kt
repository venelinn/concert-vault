package app.concertvault.tv.ui.theme

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Typography
import androidx.tv.material3.darkColorScheme
import app.concertvault.tv.R

// Colours follow the web app's dark theme and brand mark (src/styles/tokens.scss, design/brand).
object Palette {
    val Background = Color(0xFF0B0B0D)
    val Surface = Color(0xFF18181B)
    val SurfaceRaised = Color(0xFF27272A)
    val Text = Color(0xFFF5F5F7)
    val TextMuted = Color(0xFFA1A1AA)
    val Accent = Color(0xFFE5484D)
    /** Progress bars: a full, YouTube-like red (the accent reads pale as a thin line). */
    val Progress = Color(0xFFFF0000)
    val Error = Color(0xFFFF8A80)
    /** Picture tiers, as on the web and its Stats chart (src/lib/resolution-tone.ts): 4K blue, HD green, SD amber. */
    val Uhd = Color(0xFF3987E5)
    val Hd = Color(0xFF199E70)
    val Sd = Color(0xFFC98500)
}

private val scheme = darkColorScheme(
    primary = Palette.Accent,
    onPrimary = Palette.Text,
    background = Palette.Background,
    onBackground = Palette.Text,
    surface = Palette.Surface,
    onSurface = Palette.Text,
    surfaceVariant = Palette.SurfaceRaised,
    onSurfaceVariant = Palette.TextMuted,
    error = Palette.Error,
)

/** Figtree (SIL Open Font License, bundled in res/font; licence in tv/licenses/), one variable file. */
@OptIn(ExperimentalTextApi::class)
private val Figtree = FontFamily(
    listOf(300, 400, 500, 600, 700, 800, 900).map { w ->
        Font(R.font.figtree, weight = FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
    },
)

private fun style(size: Float, weight: Int, tracking: Float = 0f, lineHeight: Float = size * 1.3f) =
    TextStyle(fontFamily = Figtree, fontSize = size.sp, fontWeight = FontWeight(weight), letterSpacing = tracking.em, lineHeight = lineHeight.sp)

/**
 * A quieter scale than Compose for TV's defaults (which are built for reading from far away):
 * semibold titles, regular body text, medium labels.
 */
private val type = Typography(
    displayLarge = style(40f, 700, -0.02f),
    displayMedium = style(34f, 700, -0.02f),
    displaySmall = style(28f, 700, -0.015f),
    headlineLarge = style(25f, 600, -0.01f),
    headlineMedium = style(21f, 600, -0.01f),
    headlineSmall = style(18f, 600, -0.005f),
    titleLarge = style(16f, 600),
    titleMedium = style(14f, 600),
    titleSmall = style(12.5f, 600, 0.005f),
    bodyLarge = style(13.5f, 400, lineHeight = 19f),
    bodyMedium = style(12f, 400, lineHeight = 17f),
    bodySmall = style(11f, 400, lineHeight = 15.5f),
    labelLarge = style(12f, 500, 0.01f),
    labelMedium = style(10.5f, 500, 0.02f),
    labelSmall = style(9.5f, 500, 0.03f),
)

@Composable
fun ConcertVaultTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = scheme, typography = type, content = content)
}
