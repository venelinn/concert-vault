package app.concertvault.tv.ui.theme

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.darkColorScheme

// Colours follow the web app's dark theme and brand mark (src/styles/tokens.scss, design/brand).
object Palette {
    val Background = Color(0xFF0B0B0D)
    val Surface = Color(0xFF18181B)
    val SurfaceRaised = Color(0xFF27272A)
    val Text = Color(0xFFF5F5F7)
    val TextMuted = Color(0xFFA1A1AA)
    val Accent = Color(0xFFE5484D)
    val Error = Color(0xFFFF8A80)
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

@Composable
fun ConcertVaultTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = scheme, content = content)
}
