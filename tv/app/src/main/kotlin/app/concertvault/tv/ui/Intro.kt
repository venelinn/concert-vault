package app.concertvault.tv.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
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
private val Ink = Color(0xFF0B0B0D)
private val Groove = Color(0xFF3F3F46)
private val Red = Color(0xFFE5484D)

private const val MIN_SHOW_MS = 1_800L

/**
 * Opening animation on black: the vinyl mark turns into place, its grooves draw, the red label
 * pops in with the play triangle, then the name fades up. It stays until [ready] (Home loaded, or
 * pairing shown) and at least [MIN_SHOW_MS], then fades out and calls [onDone].
 */
@Composable
fun Intro(ready: Boolean, onDone: () -> Unit) {
    val record = remember { Animatable(0f) }
    val grooves = remember { Animatable(0f) }
    val label = remember { Animatable(0f) }
    val play = remember { Animatable(0f) }
    val name = remember { Animatable(0f) }
    val fade = remember { Animatable(1f) }
    val start = remember { System.currentTimeMillis() }

    LaunchedEffect(Unit) {
        coroutineScope {
            launch { record.animateTo(1f, tween(700, easing = CubicBezierEasing(0.2f, 0f, 0f, 1f))) }
            launch { delay(250); grooves.animateTo(1f, tween(700, easing = FastOutSlowInEasing)) }
            launch { delay(550); label.animateTo(1f, spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessMediumLow)) }
            launch { delay(800); play.animateTo(1f, tween(300, easing = LinearEasing)) }
            launch { delay(950); name.animateTo(1f, tween(600, easing = FastOutSlowInEasing)) }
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
            Canvas(Modifier.size(132.dp)) {
                val r = record.value
                val unit = size.minDimension / 100f // the SVG's 100×100 grid
                val c = Offset(size.width / 2, size.height / 2)
                scale(0.7f + 0.3f * r, c) {
                    rotate(-120f * (1 - r), c) {
                        // Record: light rim and black disc.
                        drawCircle(Light.copy(alpha = r), radius = 47 * unit, center = c)
                        drawCircle(Ink, radius = 43 * unit, center = c)
                        // Grooves draw around.
                        val sweep = 360f * grooves.value
                        for (gr in listOf(36f, 29.5f)) {
                            drawArc(
                                Groove, startAngle = -90f, sweepAngle = sweep, useCenter = false,
                                topLeft = Offset(c.x - gr * unit, c.y - gr * unit), size = Size(2 * gr * unit, 2 * gr * unit),
                                style = Stroke(width = 1.6f * unit),
                            )
                        }
                        // Light reflection (the arc from 22,32 to 40,18 on r=34), once the grooves are in.
                        drawArc(
                            Light.copy(alpha = 0.5f * grooves.value), startAngle = 200f, sweepAngle = 52f * grooves.value, useCenter = false,
                            topLeft = Offset(c.x - 34 * unit, c.y - 34 * unit), size = Size(68 * unit, 68 * unit),
                            style = Stroke(width = 2.4f * unit, cap = StrokeCap.Round),
                        )
                    }
                }
                // Label and play triangle, upright.
                drawCircle(Red, radius = 18 * unit * label.value, center = c)
                if (play.value > 0f) {
                    val tri = Path().apply {
                        moveTo(c.x - 4.5f * unit, c.y - 8 * unit)
                        lineTo(c.x - 4.5f * unit, c.y + 8 * unit)
                        lineTo(c.x + 8.5f * unit, c.y)
                        close()
                    }
                    drawPath(tri, Ink.copy(alpha = play.value))
                }
            }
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
