package app.concertvault.tv.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.geometry.CornerRadius
import kotlin.math.abs
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Brand mark colours (design/brand/mark.svg).
private val Light = Color(0xFFF5F5F7)
private val Red = Color(0xFFE5484D)

/** The waveform's bars on the SVG's 100×100 grid: left edge and height (all 8.5 wide, centred at y 50). */
private val Bars = listOf(6f to 22f, 19.5f to 42f, 33f to 64f, 45.75f to 92f, 58.5f to 64f, 72f to 42f, 85.5f to 22f)
private const val PEAK = 3

/**
 * Draws the waveform mark to fill this canvas; [level] (0…1, may overshoot) scales each bar's
 * height, or [levels] one per bar.
 */
fun DrawScope.drawWaveform(level: Float, levels: List<Float>? = null) {
    val unit = size.minDimension / 100f
    val ox = (size.width - 100 * unit) / 2
    val oy = (size.height - 100 * unit) / 2
    Bars.forEachIndexed { i, (x, h) ->
        val bh = h * unit * (levels?.get(i) ?: level)
        if (bh <= 0f) return@forEachIndexed
        val w = 8.5f * unit
        drawRoundRect(
            if (i == PEAK) Red else Light,
            topLeft = Offset(ox + x * unit, oy + 50 * unit - bh / 2),
            size = Size(w, bh),
            cornerRadius = CornerRadius(w / 2, w / 2),
        )
    }
}

private const val MIN_SHOW_MS = 1_800L

/**
 * Opening animation on black: the waveform's bars spring up from the centre outward, the red peak
 * first, then the name fades up. It stays until [ready] (Home loaded, or pairing shown) and at least
 * [MIN_SHOW_MS], then fades out and calls [onDone].
 */
@Composable
fun Intro(ready: Boolean, onDone: () -> Unit) {
    val bars = remember { List(Bars.size) { Animatable(0f) } }
    val name = remember { Animatable(0f) }
    val fade = remember { Animatable(1f) }
    val start = remember { System.currentTimeMillis() }

    LaunchedEffect(Unit) {
        coroutineScope {
            bars.forEachIndexed { i, bar ->
                launch {
                    delay(120L + abs(i - PEAK) * 90L)
                    bar.animateTo(1f, spring(dampingRatio = 0.5f, stiffness = Spring.StiffnessMediumLow))
                }
            }
            launch { delay(750); name.animateTo(1f, tween(600, easing = FastOutSlowInEasing)) }
        }
    }
    LaunchedEffect(ready) {
        if (!ready) return@LaunchedEffect
        delay((MIN_SHOW_MS - (System.currentTimeMillis() - start)).coerceAtLeast(0))
        fade.animateTo(0f, tween(450, easing = FastOutSlowInEasing))
        onDone()
    }

    Box(Modifier.fillMaxSize().graphicsLayer { alpha = fade.value }.background(Color.Black), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(22.dp)) {
            Canvas(Modifier.size(132.dp)) { drawWaveform(1f, bars.map { it.value }) }
            Text(
                stringResource(R.string.app_name),
                style = MaterialTheme.typography.headlineMedium.copy(letterSpacing = 0.04.em),
                color = Light,
                modifier = Modifier.graphicsLayer {
                    alpha = name.value
                    translationY = (1 - name.value) * 14.dp.toPx()
                },
            )
        }
    }
}
